package io.github.adnanbkz.popout.service

import android.content.Context
import android.os.Looper
import android.os.SystemClock
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.MainActivity
import io.github.adnanbkz.popout.core.FocusHistory
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.DayTask
import io.github.adnanbkz.popout.model.FinishAnswer
import io.github.adnanbkz.popout.model.PersistedState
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
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File
import java.time.LocalDate

/** Focus history older than 90 days goes when pop_OUT opens, checked on the real state file. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class HistoryRetentionTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val now = LocalDate.now()

    @Before
    fun freshProcess() = AppRuntime.resetForTest()

    @After
    fun cleanUp() = AppRuntime.resetForTest()

    private fun day(date: LocalDate) = date.toString().let { it to DailyStat(it, focusedSec = 600, distractions = mapOf("YouTube" to 1)) }

    /** The state file as it is, read directly (loading would prune by itself). */
    private fun onDisk(): PersistedState = StateCodec.decode(File(context.filesDir, "popout_state_v1.json").readText())

    @Test
    fun oldDaysGoWhenPopOutOpensEvenIfItsProcessStayedAlive() {
        // The process started today and Android kept it cached for months: loading at start-up
        // pruned nothing, and opening the app again didn't load anything.
        LocalStore(context).save(StateCodec.defaultState().copy(stats = mapOf(day(now.minusDays(10)), day(now))))
        AppRuntime.ensureInit(context)
        assertEquals(2, AppRuntime.state.value.stats.size)

        // 85 days later the older day is past 90 days, the newer one isn't.
        AppRuntime.today = { now.plusDays(85) }
        val activity = Robolectric.buildActivity(MainActivity::class.java).setup()

        assertEquals(setOf(now.toString()), AppRuntime.state.value.stats.keys)
        val deadline = System.currentTimeMillis() + 5_000
        while (onDisk().stats.size != 1) {
            check(System.currentTimeMillis() < deadline) { "the pruned history wasn't saved" }
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        assertEquals(setOf(now.toString()), onDisk().stats.keys)
        activity.pause().stop().destroy()
    }

    private val finished = DayTask("a", "Letter to Marta", now.toString(), doneAtMs = System.currentTimeMillis())
    private val summary = SessionSummary("Essay", "code", 1500, 1500, 3, 0, System.currentTimeMillis(), true, answer = FinishAnswer.PENDING)

    private fun raw() = File(context.filesDir, "popout_state_v1.json").readText()

    /** pop_OUT is opened, or comes back, [days] days from now. */
    private fun later(days: Long) {
        val then = System.currentTimeMillis() + days * 86_400_000L
        AppRuntime.today = { now.plusDays(days) }
        AppRuntime.clock = { TimePoint(then, SystemClock.elapsedRealtime()) }
    }

    @Test
    fun whatExpiresIsGoneFromTheFileOnceTheAppHasOpened() {
        // Review P2: the finished task was only left out of the screen, and the summary never went.
        LocalStore(context).save(StateCodec.defaultState().copy(tasks = listOf(finished), lastSessionSummary = summary))
        later(8)
        AppRuntime.ensureInit(context)
        assertFalse(raw().contains("Marta"))
        assertTrue("the diary is kept for longer", raw().contains("Essay"))

        AppRuntime.resetForTest()
        later(90)
        AppRuntime.ensureInit(context)
        assertFalse(raw().contains("Essay"))
    }

    @Test
    fun itAlsoGoesWhenTheAppComesBackToTheFront() {
        val open = DayTask("b", "Read", now.toString())
        LocalStore(context).save(StateCodec.defaultState().copy(tasks = listOf(finished, open), lastSessionSummary = summary))
        AppRuntime.ensureInit(context)
        assertEquals(2, AppRuntime.state.value.tasks.size)
        assertNotNull("it still asks if it was finished", AppRuntime.session.value.completedSummary)

        later(90)
        AppRuntime.pruneHistory()
        assertEquals(listOf(open), AppRuntime.state.value.tasks)
        assertNull(AppRuntime.state.value.lastSessionSummary)
        assertNull("nor on the screen", AppRuntime.session.value.completedSummary)
        val deadline = System.currentTimeMillis() + 5_000
        while (raw().let { "Marta" in it || "Essay" in it }) {
            check(System.currentTimeMillis() < deadline) { "still in the file" }
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
    }

    @Test
    fun theKeptDaysMatchTheNinetyDayPromise() {
        val today = now.plusDays(200)
        val oldest = today.minusDays((FocusHistory.HISTORY_DAYS - 1).toLong())
        LocalStore(context).save(StateCodec.defaultState().copy(stats = mapOf(day(oldest), day(oldest.minusDays(1)))))
        AppRuntime.today = { today }
        AppRuntime.ensureInit(context)
        assertEquals(setOf(oldest.toString()), AppRuntime.state.value.stats.keys)
    }
}
