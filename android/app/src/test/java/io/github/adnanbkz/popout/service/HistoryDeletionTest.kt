package io.github.adnanbkz.popout.service

import android.Manifest
import android.app.Application
import android.app.NotificationManager
import android.content.Context
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.R
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.SessionSummary
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File
import java.time.LocalDate

/** Diary → "Delete my diary", and a deleted profile, checked on the real files in the app's storage. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class HistoryDeletionTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val nm = context.getSystemService(NotificationManager::class.java)

    @Before
    fun freshProcess() = AppRuntime.resetForTest()

    @After
    fun cleanUp() = AppRuntime.resetForTest()

    private fun seedHistory(withRunningSession: Boolean = false) {
        val today = LocalDate.now().toString()
        val running = if (withRunningSession) {
            FocusEngine.startSession("Essay", "code", durationMin = 25, now = AppRuntime.now(), tracking = false)
        } else {
            null
        }
        LocalStore(context).save(
            StateCodec.defaultState().copy(
                stats = mapOf(today to DailyStat(today, focusedSec = 1500, distractions = mapOf("YouTube" to 3))),
                lastSessionSummary = SessionSummary("Essay", "code", 1500, 1500, 3, 0, System.currentTimeMillis(), reachedGoal = true),
                runningSession = running
            )
        )
    }

    /** Asks for the deletion and waits (briefly) for the answer the Diary screen gets. */
    private fun deleteAndWait(): Boolean {
        var result: Boolean? = null
        AppRuntime.deleteHistory { result = it }
        val deadline = System.currentTimeMillis() + 5_000
        while (result == null) {
            check(System.currentTimeMillis() < deadline) { "no answer from the deletion" }
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        return result!!
    }

    @Test
    fun theHistoryIsOffTheDiskBeforeTheScreenSaysItIsDeleted() {
        seedHistory()
        AppRuntime.ensureInit(context)

        assertTrue(deleteAndWait())

        val onDisk = LocalStore(context).load()
        assertTrue(onDisk.stats.isEmpty())
        assertNull(onDisk.lastSessionSummary)
    }

    @Test
    fun aDeletionTheDiskRefusesIsReportedAndCanBeTriedAgain() {
        // The review's case: storage full, the old file keeps the history, yet the screen said
        // "Focus history deleted" and the history came back on the next start.
        seedHistory()
        AppRuntime.ensureInit(context)
        val blocker = File(context.filesDir, "popout_state_v1.json.tmp").apply { mkdirs() }
        File(blocker, "x").writeText("x")

        assertFalse(deleteAndWait())
        assertEquals("still on disk, so it must not be called deleted", 1, LocalStore(context).load().stats.size)

        blocker.deleteRecursively()
        assertTrue(deleteAndWait())
        assertTrue(LocalStore(context).load().stats.isEmpty())
    }

    @Test
    fun theEndOfSessionNoticeAndTheFinishedSessionCardGoToo() {
        // The end-of-session notice can read "You put in 25m on Essay", a copy of the last summary.
        shadowOf(context as Application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        seedHistory(withRunningSession = true)
        AppRuntime.ensureInit(context)
        AppRuntime.stopFocusSession(context)
        val deadline = System.currentTimeMillis() + 5_000
        while (AppRuntime.session.value.active) {
            check(System.currentTimeMillis() < deadline) { "the session didn't end" }
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        assertNotNull(AppRuntime.session.value.completedSummary)
        val notice = NotificationCompat.Builder(context, FocusSessionService.CHANNEL_SESSION)
            .setSmallIcon(R.drawable.ic_stat_pet)
            .setContentTitle("You put in 25m on Essay")
            .build()
        nm.notify(FocusSessionService.NOTIF_ID_DONE, notice)

        assertTrue(deleteAndWait())

        assertNull(AppRuntime.session.value.completedSummary)
        assertFalse(FocusSessionService.NOTIF_ID_DONE in nm.activeNotifications.map { it.id })
    }

    @Test
    fun aRunningSessionKeepsGoing() {
        seedHistory(withRunningSession = true)
        AppRuntime.ensureInit(context)

        assertTrue(deleteAndWait())

        assertTrue(AppRuntime.session.value.active)
        val onDisk = LocalStore(context).load()
        assertTrue(onDisk.stats.isEmpty())
        assertEquals("Essay", onDisk.runningSession?.task)
    }

    private fun await(what: String, done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 5_000
        while (!done() && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(what, done())
    }

    @Test
    fun theProfileOfASessionStaysUntilItEndsAndThenLeavesNoName() {
        AppRuntime.ensureInit(context)
        val secret = AppRuntime.createPreset("Secret client")
        fun isThere() = secret in AppRuntime.state.value.presets
        AppRuntime.startFocusSession(context, "Essay", 25)
        AppRuntime.deletePreset(secret.id)
        assertTrue("the session is using it", isThere())
        AppRuntime.stopFocusSession(context)
        // Its end is on its way, and is written with the profile still there. On a slow computer it can have
        // come already, and then the profile may go.
        AppRuntime.deletePreset(secret.id)
        assertTrue(isThere() || !AppRuntime.session.value.active)
        await("ended") { !AppRuntime.session.value.active }

        AppRuntime.deletePreset(secret.id)
        assertFalse(isThere())
        // Before the first save there is no file, and what is read then has no such profile either: wait for the
        // summary too, which only a save after the end can have.
        await("saved") {
            LocalStore(context).load().let { disk -> disk.lastSessionSummary != null && disk.presets.none { it.id == secret.id } }
        }
        val onDisk = LocalStore(context).load()
        assertEquals("the task and the summary are still there", listOf("Essay", "Essay"), listOf(onDisk.tasks.single().text, onDisk.lastSessionSummary?.task))
        assertFalse("Secret" in File(context.filesDir, "popout_state_v1.json").readText())

        // "A bit more" of that session goes on with a profile there is.
        AppRuntime.carryOnFor(context, 10)
        assertTrue(AppRuntime.session.value.presetId in AppRuntime.state.value.presets.map { it.id })
    }
}
