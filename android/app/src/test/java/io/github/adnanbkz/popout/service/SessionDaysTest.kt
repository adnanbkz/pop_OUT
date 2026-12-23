package io.github.adnanbkz.popout.service

import android.app.AppOpsManager
import android.content.Context
import android.os.Looper
import android.os.Process
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.DayTask
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Which day the minutes of a session go to, and what is left of them after deleting the diary. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SessionDaysTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val monday = LocalDate.of(2027, 1, 18)
    private val tuesday = monday.plusDays(1)
    private var clock = TimePoint(0L, 0L)

    @Before
    fun justTheClock() {
        AppRuntime.resetForTest()
        shadowOf(context.getSystemService(AppOpsManager::class.java)).setMode(
            AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName, AppOpsManager.MODE_IGNORED
        )
    }

    @After
    fun cleanUp() = AppRuntime.resetForTest()

    /** A session as a plain clock, [beforeMidnightMs] before Monday ends. */
    private fun startBeforeMidnight(beforeMidnightMs: Long) {
        val midnight = tuesday.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        clock = TimePoint(midnight - beforeMidnightMs, 50_000_000L)
        val session = FocusEngine.startSession("Essay", "code", durationMin = 90, now = clock, tracking = false, taskId = "t1")
        val tasks = listOf(DayTask("t1", "Essay", monday.toString()))
        LocalStore(context).save(StateCodec.defaultState().copy(tasks = tasks, runningSession = session))
        open()
    }

    private fun open() {
        AppRuntime.today = { monday }
        AppRuntime.clock = { clock }
        AppRuntime.ensureInit(context)
        assertTrue(AppRuntime.session.value.active)
    }

    private fun pass(ms: Long) {
        clock = TimePoint(clock.wallMs + ms, clock.elapsedMs + ms)
        runBlocking { AppRuntime.runTick(context) }
    }

    private fun work(minutes: Int) = repeat(minutes) { pass(60_000) }

    private fun await(what: String, done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 5_000
        while (!done() && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(what, done())
    }

    private fun stop() {
        AppRuntime.stopFocusSession(context)
        await("ended") { !AppRuntime.session.value.active }
    }

    private fun deleteDiary() {
        var answer: Boolean? = null
        AppRuntime.deleteHistory { answer = it }
        await("deleted") { answer == true }
    }

    private fun focusOf(day: LocalDate) = AppRuntime.state.value.stats[day.toString()]?.focusedSec ?: 0

    private fun task() = AppRuntime.state.value.tasks.single()

    @Test
    fun aStretchAcrossMidnightIsSharedBetweenItsTwoDays() {
        startBeforeMidnight(20_000)
        pass(50_000)
        assertEquals(20, focusOf(monday))
        assertEquals(30, focusOf(tuesday))
    }

    @Test
    fun theTaskOfTodayHasOnlyWhatWasWorkedToday() {
        // Review P2: 30 minutes on Monday, 5 on Tuesday and a long break were 35 of Tuesday.
        startBeforeMidnight(30 * 60_000)
        work(35)
        AppRuntime.takeBreak(null)
        await("paused") { AppRuntime.session.value.isPaused }
        clock = TimePoint(clock.wallMs + 40 * 60_000L, clock.elapsedMs + 40 * 60_000L)
        stop()
        assertEquals(tuesday.toString(), task().workedOn)
        assertEquals(5 * 60_000L, task().workedMs)
        assertEquals(35 * 60_000L, task().focusedMs)
        assertEquals(listOf(30 * 60, 5 * 60), listOf(focusOf(monday), focusOf(tuesday)))
    }

    @Test
    fun deletingTheDiaryForgetsWhatTheSessionHadSoFar() {
        // Review P2: 20 minutes, the diary deleted, one more minute: the task got 21.
        startBeforeMidnight(12 * 3_600_000L)
        work(19)
        clock = TimePoint(clock.wallMs + 60_000, clock.elapsedMs + 60_000)
        deleteDiary()
        assertTrue("the minute since the last check too", AppRuntime.state.value.stats.isEmpty())
        assertTrue("the session goes on", AppRuntime.session.value.active)
        assertEquals("and so does its clock", 70 * 60, AppRuntime.session.value.leftSec)

        // Android closes the app in between: it is forgotten all the same.
        AppRuntime.resetForTest()
        open()
        work(1)
        stop()
        val summary = AppRuntime.state.value.lastSessionSummary!!
        assertEquals(60, summary.focusedSec)
        assertEquals(60, summary.untrackedSec)
        assertEquals(60_000L, summary.timeline.sumOf { it.ms })
        assertEquals(60, focusOf(monday))
        assertEquals(60_000L, task().focusedMs)
        assertEquals(60_000L, task().workedMs)
        assertFalse(summary.reachedGoal)
    }
}
