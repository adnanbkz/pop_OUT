package io.github.adnanbkz.popout.service

import android.Manifest
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.Confirmations
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ServiceController
import org.robolectric.annotation.Config
import java.time.Duration

/** The session service, driven the way the notification's buttons drive it. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SessionServiceTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val nm = context.getSystemService(NotificationManager::class.java)

    @Before
    fun runningSession() {
        AppRuntime.resetForTest()
        shadowOf(context as Application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        // Screen off: no scheduled checks run in the background of the test.
        shadowOf(context.getSystemService(PowerManager::class.java)).setIsInteractive(false)
        val running = FocusEngine.startSession("Essay", "code", durationMin = 25, now = AppRuntime.now(), tracking = false)
        LocalStore(context).save(StateCodec.defaultState().copy(runningSession = running))
        AppRuntime.ensureInit(context)
        assertTrue(AppRuntime.session.value.active)
    }

    @After
    fun cleanUp() = AppRuntime.resetForTest()

    private fun send(controller: ServiceController<FocusSessionService>?, action: String): ServiceController<FocusSessionService> {
        val intent = Intent(context, FocusSessionService::class.java).setAction(action)
        val c = controller ?: Robolectric.buildService(FocusSessionService::class.java, intent).create()
        return c.withIntent(intent).startCommand(0, 1)
    }

    private fun sessionButtons(): List<String> {
        val n: Notification = shadowOf(nm).allNotifications.first { it.channelId == FocusSessionService.CHANNEL_SESSION }
        return (0 until NotificationCompat.getActionCount(n)).map { NotificationCompat.getAction(n, it)!!.title.toString() }
    }

    @Test
    fun oneTapOnTheNotificationsEndDoesNotEndTheSession() {
        val service = send(null, FocusSessionService.ACTION_END_TAP)
        shadowOf(Looper.getMainLooper()).idle()
        assertTrue(AppRuntime.session.value.active)
        assertEquals(listOf("5m Break", "Tap again to end"), sessionButtons())

        // No second tap: the button goes back to "End Session" by itself.
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(Confirmations.NOTIFICATION_END_WINDOW_MS))
        assertEquals(listOf("5m Break", "End Session"), sessionButtons())
        assertTrue(AppRuntime.session.value.active)
        service.destroy()
    }

    @Test
    fun tapAgainEndsTheSession() {
        val service = send(null, FocusSessionService.ACTION_END_TAP)
        send(service, FocusSessionService.ACTION_STOP)
        val deadline = System.currentTimeMillis() + 5_000
        while (AppRuntime.session.value.active && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        assertFalse(AppRuntime.session.value.active)
        shadowOf(Looper.getMainLooper()).idle()
        assertTrue(shadowOf(service.get()).isStoppedBySelf)
    }
}
