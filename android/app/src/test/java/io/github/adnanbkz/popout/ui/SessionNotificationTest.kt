package io.github.adnanbkz.popout.ui

import android.app.Notification
import android.content.Context
import androidx.core.app.NotificationCompat
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.service.FocusSessionService
import io.github.adnanbkz.popout.service.SessionNotification
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** The ongoing notification as Android receives it. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SessionNotificationTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val running = FocusSession(active = true, task = "Essay", durationSec = 1500, focusedSec = 600, tracking = true)

    private fun actionTitles(n: Notification) = (0 until NotificationCompat.getActionCount(n)).map {
        NotificationCompat.getAction(n, it)!!.title.toString()
    }

    /** The service action each button sends. */
    private fun actionIntents(n: Notification) = (0 until NotificationCompat.getActionCount(n)).map {
        shadowOf(NotificationCompat.getAction(n, it)!!.actionIntent).savedIntent.action
    }

    @Test
    fun oneTapOnEndOnlyArmsItAndTheSecondButtonEnds() {
        // The review's repro: one tap on the notification's End ended the session at once.
        val n = SessionNotification.build(context, running, Lang.EN, vpnActive = false, nowElapsedMs = 0L, nowWallMs = 0L)
        assertEquals(FocusSessionService.ACTION_END_TAP, actionIntents(n)[1])
        val armed = SessionNotification.build(context, running, Lang.EN, false, 0L, 0L, endArmed = true)
        assertEquals(listOf("5m Break", "Tap again to end"), actionTitles(armed))
        assertEquals(listOf(FocusSessionService.ACTION_BREAK, FocusSessionService.ACTION_STOP), actionIntents(armed))
        val armedFr = SessionNotification.build(context, running, Lang.FR, false, 0L, 0L, endArmed = true)
        assertEquals("Touchez encore pour terminer", actionTitles(armedFr)[1])
    }

    @Test
    fun focusHasAProgressBarAndBreakAndEndButtons() {
        val n = SessionNotification.build(context, running, Lang.EN, vpnActive = false, nowElapsedMs = 0L, nowWallMs = 0L)
        assertEquals("Essay · 15 min", n.extras.getString(Notification.EXTRA_TITLE))
        assertEquals(1500, n.extras.getInt(Notification.EXTRA_PROGRESS_MAX))
        assertEquals(600, n.extras.getInt(Notification.EXTRA_PROGRESS))
        assertEquals(listOf("5m Break", "End Session"), actionTitles(n))
        assertFalse(n.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
    }

    @Test
    fun aBreakCountsDownAndOffersResumeInTheAppLanguage() {
        val onBreak = running.copy(breakUntilElapsedMs = 300_000L)
        val n = SessionNotification.build(context, onBreak, Lang.FR, vpnActive = false, nowElapsedMs = 0L, nowWallMs = 1_000L)
        assertEquals(listOf("Reprendre", "Terminer"), actionTitles(n))
        assertTrue(n.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
        assertTrue(n.extras.getBoolean(Notification.EXTRA_CHRONOMETER_COUNT_DOWN))
        assertEquals(301_000L, n.`when`)
        assertEquals("En pause. Le minuteur de focus est arrêté.", n.extras.getString(Notification.EXTRA_TEXT))
    }
}
