package io.github.adnanbkz.popout.service

import android.content.Context
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.MainActivity
import io.github.adnanbkz.popout.core.FocusHistory
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.PersistedState
import org.junit.After
import org.junit.Assert.assertEquals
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
