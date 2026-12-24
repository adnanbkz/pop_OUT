package io.github.adnanbkz.popout.service

import android.Manifest
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Looper
import android.os.PowerManager
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.Confirmations
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.FinishAnswer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ServiceController
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowSettings
import java.time.Duration

/**
 * The last seconds of the goal are counted by something that is not one of the service's checks: the
 * screen going off, or a button outside pop_OUT. The end has to be told all the same.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class GoalNoticeTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val nm = context.getSystemService(NotificationManager::class.java)
    private val screen = shadowOf(context.getSystemService(PowerManager::class.java))
    private var clock = TimePoint(wallMs = 1_800_000_000_000L, elapsedMs = 50_000_000L)
    private lateinit var service: ServiceController<FocusSessionService>

    @Before
    fun tenSecondsFromTheGoal() {
        AppRuntime.resetForTest()
        AppRuntime.clock = { clock }
        shadowOf(context as Application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        // Off, so that the service has no check of its own on its way while the test sets things up.
        screen.setIsInteractive(false)
        val running = FocusEngine.startSession("Essay", "code", durationMin = 25, now = clock, tracking = false).copy(focusedSec = 1_490)
        LocalStore(context).save(StateCodec.defaultState().copy(runningSession = running))
        AppRuntime.ensureInit(context)
        service = Robolectric.buildService(FocusSessionService::class.java, order(FocusSessionService.ACTION_START)).create().startCommand(0, 1)
        shadowOf(Looper.getMainLooper()).idle()
        // The app knows somebody is there, and ten seconds of work go by.
        screen.setIsInteractive(true)
        AppRuntime.onServiceBegins(context)
        screen.setIsInteractive(false)
        clock = TimePoint(clock.wallMs + 10_000, clock.elapsedMs + 10_000)
    }

    @After
    fun cleanUp() {
        service.destroy()
        AppRuntime.resetForTest()
    }

    private fun order(action: String) = Intent(context, FocusSessionService::class.java).setAction(action)

    private fun send(action: String) {
        service.withIntent(order(action)).startCommand(0, 2)
    }

    private fun awaitEnd() {
        val deadline = System.currentTimeMillis() + 5_000
        while (AppRuntime.session.value.active && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertFalse(AppRuntime.session.value.active)
        shadowOf(Looper.getMainLooper()).idle()
        assertTrue(AppRuntime.session.value.completedSummary!!.reachedGoal)
    }

    private fun notice(): Notification? = shadowOf(nm).getNotification(FocusSessionService.NOTIF_ID_DONE)

    private fun title(): String? = notice()?.extras?.getString(Notification.EXTRA_TITLE)

    /** It waits in the shade: no sound, and nothing comes down over the app. */
    private fun isQuiet() = notice()!!.groupAlertBehavior == Notification.GROUP_ALERT_SUMMARY

    @Test
    fun whenTheScreenGoesOff() {
        ShadowSettings.setCanDrawOverlays(true)
        context.sendBroadcast(Intent(Intent.ACTION_SCREEN_OFF))
        awaitEnd()
        assertEquals("Time is up", title())
        assertFalse(isQuiet())
    }

    @Test
    fun whenABreakIsAskedFor() {
        screen.setIsInteractive(true)
        send(FocusSessionService.ACTION_BREAK)
        awaitEnd()
        assertEquals("Time is up", title())
        assertFalse("there is no pet to say it", isQuiet())
    }

    @Test
    fun whileThePetSaysItTheNoticeOnlyWaitsInTheShade() {
        // Found in the review: the pet and a notification at the top of the screen said the same words at once.
        ShadowSettings.setCanDrawOverlays(true)
        screen.setIsInteractive(true)
        send(FocusSessionService.ACTION_BREAK)
        awaitEnd()
        assertEquals("Time is up", title())
        assertTrue(isQuiet())
    }

    @Test
    fun whenTheEndIsTapped() {
        send(FocusSessionService.ACTION_END_TAP)
        // Too soon after the first, the second tap would be a slip.
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(Confirmations.NOTIFICATION_END_LEAST_MS))
        screen.setIsInteractive(true)
        send(FocusSessionService.ACTION_STOP)
        awaitEnd()
        assertEquals("Time is up", title())
        // They reached it: the question waits for them in the app.
        assertEquals(FinishAnswer.PENDING, AppRuntime.session.value.completedSummary!!.answer)
    }

    @Test
    fun butNotWithPopOutOnTheScreen() {
        // It is asking them right there.
        screen.setIsInteractive(true)
        AppRuntime.onAppVisible(true)
        AppRuntime.takeBreak(5)
        awaitEnd()
        assertNull(title())
    }
}
