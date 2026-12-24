package io.github.adnanbkz.popout.service

import android.Manifest
import android.app.AlarmManager
import android.app.Application
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.FocusHistory
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ServiceController
import org.robolectric.annotation.Config

/**
 * Found on the emulator: 23 seconds of looking at the lock screen counted as work, because the screen
 * was on and the last app was a good one. Nobody can work until the phone is unlocked.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class LockScreenTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val screen = shadowOf(context.getSystemService(PowerManager::class.java))
    private val lock = shadowOf(context.getSystemService(KeyguardManager::class.java))
    private var clock = TimePoint(wallMs = 1_800_000_000_000L, elapsedMs = 50_000_000L)
    private lateinit var service: ServiceController<FocusSessionService>

    @Before
    fun fiveMinutesDoneAndTheScreenOff() {
        AppRuntime.resetForTest()
        AppRuntime.clock = { clock }
        shadowOf(context as Application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        screen.setIsInteractive(false)
        val today = FocusHistory.dateKeyFor(clock.wallMs)
        val running = FocusEngine.startSession("Essay", "code", durationMin = 25, now = clock, tracking = false)
            .copy(focusedSec = 300, focusedByDay = mapOf(today to 300))
        LocalStore(context).save(StateCodec.defaultState().copy(runningSession = running))
        AppRuntime.ensureInit(context)
        service = Robolectric.buildService(FocusSessionService::class.java, order(FocusSessionService.ACTION_START)).create().startCommand(0, 1)
        shadowOf(Looper.getMainLooper()).idle()
        pass(30_000)
    }

    @After
    fun cleanUp() {
        service.destroy()
        AppRuntime.resetForTest()
    }

    private fun order(action: String) = Intent(context, FocusSessionService::class.java).setAction(action)

    private fun pass(ms: Long) {
        clock = TimePoint(clock.wallMs + ms, clock.elapsedMs + ms)
    }

    private fun await(done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 5_000
        while (!done() && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(done())
    }

    private fun tell(action: String) {
        context.sendBroadcast(Intent(action))
        await { AppRuntime.session.value.lastTickElapsedMs == clock.elapsedMs }
    }

    private fun screenOnAtTheLock() {
        lock.setKeyguardLocked(true)
        screen.setIsInteractive(true)
        tell(Intent.ACTION_SCREEN_ON)
        settle()
    }

    /** The service looks at once when the screen comes on: that is over before anything else happens. */
    private fun settle() = repeat(20) {
        shadowOf(Looper.getMainLooper()).idle()
        Thread.sleep(5)
    }

    private fun screenOff() {
        // The phone locks as it goes to sleep, before anybody is told.
        lock.setKeyguardLocked(true)
        screen.setIsInteractive(false)
        tell(Intent.ACTION_SCREEN_OFF)
    }

    private val done get() = AppRuntime.session.value.focusedSec

    /** In how many milliseconds the service looks again by itself; null when it waits for the person. */
    private fun nextLook(): Long? {
        val looper = shadowOf(Looper.getMainLooper())
        // The check is over once its session is there, but its wait begins a moment later.
        settle()
        val at = looper.nextScheduledTaskTime
        return if (at.isZero) null else at.toMillis() - SystemClock.uptimeMillis()
    }

    @Test
    fun aForgottenPauseIsNotLookedAtEverySecondThere() {
        // Found in the review: the question about it waits for the unlock, and until then it was "due in a second".
        AppRuntime.takeBreak(null)
        await { AppRuntime.session.value.isPaused }
        pass(16 * 60_000L)
        screenOnAtTheLock()
        val next = nextLook()
        assertTrue("$next", next == null || next >= 20_000L)
        // The question is still asked, once they are back.
        lock.setKeyguardLocked(false)
        tell(Intent.ACTION_USER_PRESENT)
        await { AppRuntime.session.value.pauseReminded }
    }

    @Test
    fun lookingAtTheLockScreenIsNotWork() {
        screenOnAtTheLock()
        pass(20_000)
        screenOff()
        assertEquals(300, done)
    }

    @Test
    fun fromTheUnlockItCountsAgain() {
        screenOnAtTheLock()
        pass(20_000)
        lock.setKeyguardLocked(false)
        tell(Intent.ACTION_USER_PRESENT)
        pass(10_000)
        // The seconds up to here were worked, although the phone is locked by the time this arrives.
        screenOff()
        assertEquals(310, done)
    }

    @Test
    fun aPhoneThatDoesNotSayItWasUnlockedDoesNotStopTheClockForGood() {
        screenOnAtTheLock()
        lock.setKeyguardLocked(false)
        kotlinx.coroutines.runBlocking { AppRuntime.runTick(context) }
        pass(10_000)
        screenOff()
        assertEquals(310, done)
    }

    private fun look() = kotlinx.coroutines.runBlocking { AppRuntime.runTick(context) }

    @Test
    fun aPhoneThatLocksWithItsScreenOnStopsTheClock() {
        lock.setKeyguardLocked(false)
        screen.setIsInteractive(true)
        tell(Intent.ACTION_SCREEN_ON)
        lock.setKeyguardLocked(true)
        repeat(3) {
            pass(20_000)
            look()
        }
        assertEquals(300, done)
    }

    @Test
    fun startedAgainByAndroidAtTheLockScreenItDoesNotCount() {
        screenOnAtTheLock()
        service.destroy()
        AppRuntime.resetForTest()
        AppRuntime.clock = { clock }
        AppRuntime.ensureInit(context)
        // Android starts it again by itself, with no order.
        service = Robolectric.buildService(FocusSessionService::class.java).create()
        service.get().onStartCommand(null, 0, 1)
        shadowOf(Looper.getMainLooper()).idle()
        pass(20_000)
        look()
        assertEquals(300, done)
    }

    @Test
    fun toldLateThatItWasUnlockedTheSecondsBeforeStillCount() {
        lock.setKeyguardLocked(false)
        screen.setIsInteractive(true)
        tell(Intent.ACTION_SCREEN_ON)
        pass(10_000)
        context.sendBroadcast(Intent(Intent.ACTION_USER_PRESENT))
        await { done == 310 }
    }

    @Test
    fun andToldInTheOtherOrderToo() {
        lock.setKeyguardLocked(false)
        screen.setIsInteractive(true)
        tell(Intent.ACTION_USER_PRESENT)
        assertEquals(300, done)
        pass(10_000)
        context.sendBroadcast(Intent(Intent.ACTION_SCREEN_ON))
        await { done == 310 }
    }

    @Test
    fun killedWithTheScreenOffTheDarkTimeIsNotWork() {
        lock.setKeyguardLocked(false)
        screen.setIsInteractive(true)
        tell(Intent.ACTION_SCREEN_ON)
        pass(10_000)
        screenOff()
        assertEquals(310, done)
        val saved = LocalStore(context)
        await { saved.load().runningSession?.away == true }
        AppRuntime.resetForTest()
        pass(90_000)
        AppRuntime.clock = { clock }
        lock.setKeyguardLocked(false)
        screen.setIsInteractive(true)
        AppRuntime.ensureInit(context)
        look()
        assertEquals(310, done)
    }

    @Test
    fun norWhenAndroidEndsItAgainInTheDark() {
        // Found in the review: the start in the dark (see above) forgot that nobody was there.
        val saved = LocalStore(context)
        await { saved.load().runningSession?.away == true }
        AppRuntime.resetForTest()
        pass(60_000)
        AppRuntime.clock = { clock }
        screen.setIsInteractive(true)
        AppRuntime.ensureInit(context)
        look()
        assertEquals(300, done)
    }

    @Test
    fun aBreakAskedForThereDoesNotCountTheTimeBeforeIt() {
        screenOnAtTheLock()
        pass(20_000)
        service.withIntent(order(FocusSessionService.ACTION_BREAK)).startCommand(0, 2)
        await { AppRuntime.session.value.breakUntilElapsedMs > 0L }
        assertEquals(300, done)
    }

    @Test
    fun neitherDoesStoppingThere() {
        screenOnAtTheLock()
        pass(20_000)
        service.withIntent(order(FocusSessionService.ACTION_STOP)).startCommand(0, 2)
        await { !AppRuntime.session.value.active }
        assertEquals(300, AppRuntime.session.value.completedSummary!!.focusedSec)
    }

    @Test
    fun theEndOfABreakIsToldThereToo() {
        service.withIntent(order(FocusSessionService.ACTION_BREAK)).startCommand(0, 2)
        await { AppRuntime.session.value.breakUntilElapsedMs > 0L }
        val alarm = shadowOf(context.getSystemService(AlarmManager::class.java)).scheduledAlarms.single()
        pass(290_000)
        screenOnAtTheLock()
        pass(10_000)
        alarm.onAlarmListener!!.onAlarm()
        await { AppRuntime.session.value.breakUntilElapsedMs == 0L }
        val notice = shadowOf(context.getSystemService(NotificationManager::class.java)).getNotification(FocusSessionService.NOTIF_ID_NEWS)
        assertEquals("The break is over", notice.extras.getString(Notification.EXTRA_TITLE))
    }
}
