package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.FocusHistory
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.data.LatestOnlyWriter
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.CustomPet
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.Detour
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.SessionSummary
import io.github.adnanbkz.popout.model.Settings
import io.github.adnanbkz.popout.model.Stretch
import io.github.adnanbkz.popout.model.StretchKind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files
import java.time.LocalDate
import java.util.ArrayDeque
import java.util.concurrent.Executor

class StorageTest {

    /** Runs queued tasks only when the test says so, like a busy disk thread. */
    private class ManualExecutor : Executor {
        val queue = ArrayDeque<Runnable>()
        override fun execute(command: Runnable) {
            queue.add(command)
        }
        fun runAll() {
            while (queue.isNotEmpty()) queue.poll()!!.run()
        }
    }

    @Test
    fun quickSavesWriteOnlyTheNewestValueAndNeverAnOlderOneLast() {
        val executor = ManualExecutor()
        val written = mutableListOf<Int>()
        val writer = LatestOnlyWriter<Int>(executor) { written += it; true }

        // A dragged slider: many saves before the disk thread gets a turn.
        for (v in 1..30) writer.submit(v)
        assertEquals(1, executor.queue.size)
        executor.runAll()
        assertEquals(listOf(30), written)

        // Later saves are still written, in order.
        writer.submit(31)
        writer.submit(32)
        executor.runAll()
        assertEquals(listOf(30, 32), written)
    }

    @Test
    fun twoQuickSavesLeaveTheNewerStateOnDisk() {
        val dir = Files.createTempDirectory("popout-store").toFile()
        try {
            val store = LocalStore(dir)
            val executor = ManualExecutor()
            val writer = LatestOnlyWriter<PersistedState>(executor) { store.save(it) }
            val base = store.load()

            writer.submit(base.copy(settings = Settings(graceSec = 10)))
            writer.submit(base.copy(settings = Settings(graceSec = 20)))
            executor.runAll()

            assertEquals(20, LocalStore(dir).load().settings.graceSec)
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun aRunningSessionSurvivesSaveAndLoad() {
        val running = FocusEngine.startSession("Write tests", "study", durationMin = 45, now = TimePoint(1_000_000L, 42_000L))
            .copy(
                focusedSec = 600,
                focusCarryMs = 250,
                // Less than in all: the diary was deleted on the way.
                focusedByDay = mapOf("2026-12-22" to 90, "2026-12-23" to 30),
                bootCount = 12,
                tracking = false,
                untrackedSec = 30,
                distractCount = 2,
                blockedCount = 1,
                lastMilestone = 0,
                breakUntilElapsedMs = 99_000L,
                pausedSinceElapsedMs = 41_500L,
                networkOff = true,
                taskId = "t1",
                timeline = listOf(Stretch(StretchKind.FOCUS, 600_000L), Stretch(StretchKind.OFF, 9_000L)),
                // Review P2: "it's for the task" was forgotten when Android restarted the app.
                sessionAllowed = setOf("com.android.chrome", "org.wikipedia"),
                allowOncePkg = "com.google.android.youtube",
                currentPkg = "com.google.android.youtube",
                currentAppLabel = "YouTube",
                currentCategory = AppCategory.ALLOW,
                offTaskSinceElapsedMs = 40_000L,
                detour = Detour(
                    driftMs = 9_000L,
                    workMs = 4_000L,
                    listed = true,
                    nudges = 2,
                    lastNudgeElapsedMs = 41_000L,
                    pkg = "com.google.android.youtube",
                    counted = true,
                    asked = true,
                    welcomeDue = true,
                    shieldTries = 1,
                    lastShieldElapsedMs = 39_000L
                )
            )
        val state = StateCodec.defaultState().copy(runningSession = running)
        assertEquals(running, StateCodec.decode(StateCodec.encode(state)).runningSession)

        // The privacy policy says only the app in front is saved, so a distraction the user already
        // left isn't named in the file. Its nudges still count.
        val left = running.copy(
            currentPkg = "com.android.launcher3", currentAppLabel = "Launcher", allowOncePkg = null,
            visits = mapOf("com.google.android.youtube" to 3)
        )
        val raw = StateCodec.encode(state.copy(runningSession = left, presets = emptyList()))
        assertFalse(raw.contains("com.google.android.youtube"))
        val restored = StateCodec.decode(raw).runningSession!!.detour
        assertEquals(running.detour.copy(pkg = null, counted = false, asked = false), restored)

        // A pause without an end is still one after a restart.
        val paused = running.copy(breakUntilElapsedMs = FocusSession.OPEN_PAUSE, pauseReminded = true)
        assertEquals(paused, StateCodec.decode(StateCodec.encode(state.copy(runningSession = paused))).runningSession)

        // Finished sessions are never written as "running".
        val finished = state.copy(runningSession = running.copy(active = false))
        assertNull(StateCodec.decode(StateCodec.encode(finished)).runningSession)

        val dir = Files.createTempDirectory("popout-session").toFile()
        try {
            LocalStore(dir).save(state)
            assertEquals(running, LocalStore(dir).load().runningSession)
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun afterWritesWaitsForTheNewestWriteAndReportsIt() {
        val executor = ManualExecutor()
        val events = mutableListOf<String>()
        var diskOk = true
        val writer = LatestOnlyWriter<Int>(executor) { events += "write $it"; diskOk }

        writer.submit(1)
        writer.afterWrites { ok -> events += "done $ok" }
        executor.runAll()
        assertEquals(listOf("write 1", "done true"), events)

        // A write already queued picks up the newer value; the report still comes after it.
        events.clear()
        diskOk = false
        writer.submit(2)
        writer.submit(3)
        writer.afterWrites { ok -> events += "done $ok" }
        executor.runAll()
        assertEquals(listOf("write 3", "done false"), events)
    }

    @Test
    fun afterWritesWaitsForASaveSubmittedWhileAWriteIsRunning() {
        val executor = ManualExecutor()
        val events = mutableListOf<String>()
        lateinit var writer: LatestOnlyWriter<Int>
        writer = LatestOnlyWriter(executor) { v ->
            events += "write $v"
            // A new save (and a request for its result) arrives in the middle of this write.
            if (v == 1) {
                writer.submit(2)
                writer.afterWrites { ok -> events += "done $ok" }
            }
            true
        }
        writer.submit(1)
        executor.runAll()
        assertEquals(listOf("write 1", "write 2", "done true"), events)
    }

    private fun stateWithHistory(): PersistedState {
        val today = LocalDate.now().toString()
        return StateCodec.defaultState().copy(
            stats = mapOf(today to DailyStat(today, focusedSec = 1500, distractions = mapOf("YouTube" to 3))),
            lastSessionSummary = SessionSummary("Essay", "code", 1500, 1500, 3, 0, System.currentTimeMillis(), reachedGoal = true)
        )
    }

    @Test
    fun aSaveTheDiskRefusesSaysSoAndKeepsTheOldFileWhole() {
        // Storage full: the review's case where "Focus history deleted" was shown anyway.
        val dir = Files.createTempDirectory("popout-full").toFile()
        try {
            val store = LocalStore(dir)
            assertTrue(store.save(stateWithHistory()))

            // The temporary file can't be created (here because a folder is in the way).
            val blocker = File(dir, "popout_state_v1.json.tmp").apply { mkdirs() }
            File(blocker, "x").writeText("x")
            assertFalse(store.save(FocusHistory.withoutHistory(stateWithHistory())))
            assertEquals("the old file is untouched", 1, LocalStore(dir).load().stats.size)

            blocker.deleteRecursively()
            assertTrue(store.save(FocusHistory.withoutHistory(stateWithHistory())))
            val reloaded = LocalStore(dir).load()
            assertTrue(reloaded.stats.isEmpty())
            assertNull(reloaded.lastSessionSummary)
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun aFailedSaveLeavesNoHalfWrittenCopyBehind() {
        val dir = Files.createTempDirectory("popout-tmp").toFile()
        try {
            // The state file's place is taken by a folder, so both the rename and the direct write fail
            // after the temporary copy was written.
            val stateFile = File(dir, "popout_state_v1.json").apply { mkdirs() }
            File(stateFile, "x").writeText("x")
            assertFalse(LocalStore(dir).save(stateWithHistory()))
            assertFalse(File(dir, "popout_state_v1.json.tmp").exists())
        } finally {
            dir.deleteRecursively()
        }
    }

    private fun petPicture(dir: File, name: String) =
        File(dir, "custom_pets/$name").apply { parentFile!!.mkdirs(); writeBytes(ByteArray(16)) }

    @Test
    fun picturesNoPetPointsToAreDeletedOnLoad() {
        // A picture written just before the app was closed, its pet never recorded: nothing else
        // would ever remove it, and it can be a personal photo.
        val dir = Files.createTempDirectory("popout-pets").toFile()
        try {
            val kept = petPicture(dir, "custom_aaaa1111.png")
            val orphan = petPicture(dir, "custom_bbbb2222.png")
            val pet = CustomPet("custom_aaaa1111", "Mochi", "custom_aaaa1111.png")
            assertTrue(LocalStore(dir).save(StateCodec.defaultState().copy(customPets = listOf(pet))))

            val loaded = LocalStore(dir).load()

            assertEquals(listOf(pet), loaded.customPets)
            assertTrue(kept.exists())
            assertFalse(orphan.exists())
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun withNothingSavedYetEveryPictureIsUnused() {
        val dir = Files.createTempDirectory("popout-pets-new").toFile()
        try {
            val orphan = petPicture(dir, "custom_cccc3333.png")
            LocalStore(dir).load()
            assertFalse(orphan.exists())
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun aDamagedStateFileLeavesThePicturesAlone() {
        // Unreadable state: don't guess which pictures are in use.
        val dir = Files.createTempDirectory("popout-pets-damaged").toFile()
        try {
            val picture = petPicture(dir, "custom_dddd4444.png")
            File(dir, "popout_state_v1.json").writeText("{ not json")
            LocalStore(dir).load()
            assertTrue(picture.exists())
        } finally {
            dir.deleteRecursively()
        }
    }

    private fun damagedCopies(dir: File) =
        dir.listFiles()!!.filter { it.name.startsWith("popout_state_v1.corrupt-") }.sortedBy { it.name }

    @Test
    fun aDamagedStateFileIsKeptAsideAndNotOverwritten() {
        // It used to be the next save, right at that start on a phone that isn't in English, that
        // wrote over the only copy of the tasks, the diary and the profiles.
        val dir = Files.createTempDirectory("popout-damaged").toFile()
        try {
            val picture = petPicture(dir, "custom_eeee5555.png")
            val damaged = StateCodec.encode(stateWithHistory()).dropLast(20)
            File(dir, "popout_state_v1.json").writeText(damaged)

            val store = LocalStore(dir)
            assertTrue(store.load().stats.isEmpty())
            assertTrue(store.save(StateCodec.defaultState()))
            LocalStore(dir).load()

            assertEquals(listOf(damaged), damagedCopies(dir).map { it.readText() })
            assertTrue("its pets still have their pictures", picture.exists())

            assertTrue(store.removeDamagedCopies())
            assertTrue(damagedCopies(dir).isEmpty())
            LocalStore(dir).load()
            assertFalse("nothing points to it any more", picture.exists())
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun onlyAFewDamagedCopiesAreKeptAndNoLongerThanTheDiary() {
        val dir = Files.createTempDirectory("popout-damaged-old").toFile()
        try {
            val now = System.currentTimeMillis()
            for (i in 0 until 5) {
                File(dir, "popout_state_v1.json").writeText("broken $i")
                LocalStore(dir).load(nowMs = now + i)
            }
            assertEquals(listOf("broken 2", "broken 3", "broken 4"), damagedCopies(dir).map { it.readText() })

            val day = 24 * 60 * 60_000L
            LocalStore(dir).load(nowMs = now + (FocusHistory.HISTORY_DAYS - 1) * day)
            assertEquals(3, damagedCopies(dir).size)
            LocalStore(dir).load(nowMs = now + (FocusHistory.HISTORY_DAYS + 1) * day)
            assertTrue(damagedCopies(dir).isEmpty())
        } finally {
            dir.deleteRecursively()
        }
    }
}
