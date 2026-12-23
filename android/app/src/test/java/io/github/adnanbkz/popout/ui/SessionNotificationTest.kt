package io.github.adnanbkz.popout.ui

import android.app.Notification
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.core.voice.PetEvent
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.PetMessage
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
    private val start = TimePoint(wallMs = 0L, elapsedMs = 0L)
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
        val n = SessionNotification.build(context, running, Lang.EN, vpnActive = false, now = start)
        assertEquals(FocusSessionService.ACTION_END_TAP, actionIntents(n)[1])
        val armed = SessionNotification.build(context, running, Lang.EN, false, start, endArmed = true)
        assertEquals(listOf("5 min break", "Tap again to stop"), actionTitles(armed))
        assertEquals(listOf(FocusSessionService.ACTION_BREAK, FocusSessionService.ACTION_STOP), actionIntents(armed))
        val armedFr = SessionNotification.build(context, running, Lang.FR, false, start, endArmed = true)
        assertEquals(I18n.t(Lang.FR, "tapAgainToStop"), actionTitles(armedFr)[1])
    }

    @Test
    fun focusHasAProgressBarAndBreakAndEndButtons() {
        val n = SessionNotification.build(context, running, Lang.EN, vpnActive = false, now = start)
        assertEquals("Essay", n.extras.getString(Notification.EXTRA_TITLE))
        assertEquals("15 min left", n.extras.getString(Notification.EXTRA_TEXT))
        assertEquals(1500, n.extras.getInt(Notification.EXTRA_PROGRESS_MAX))
        assertEquals(600, n.extras.getInt(Notification.EXTRA_PROGRESS))
        assertEquals(listOf("5 min break", "I’m stopping"), actionTitles(n))
        assertFalse(n.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
    }

    @Test
    fun aBreakCountsDownAndOffersResumeInTheAppLanguage() {
        val onBreak = running.copy(breakUntilElapsedMs = 300_000L)
        val n = SessionNotification.build(context, onBreak, Lang.FR, vpnActive = false, now = TimePoint(wallMs = 1_000L, elapsedMs = 0L))
        assertEquals(listOf("resume", "stop").map { I18n.t(Lang.FR, it) }, actionTitles(n))
        assertTrue(n.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
        assertTrue(n.extras.getBoolean(Notification.EXTRA_CHRONOMETER_COUNT_DOWN))
        assertEquals(301_000L, n.`when`)
        assertTrue(n.extras.getString(Notification.EXTRA_TEXT)!!.endsWith(I18n.t(Lang.FR, "onBreak")))
    }

    @Test
    fun itSaysWhenTheClockIsStoppedAndWhenThereIsNoCountdown() {
        // Found on the emulator: in an app outside the profile the time stood still without a word.
        val stopped = SessionNotification.build(context, running, Lang.EN, vpnActive = false, now = start, clockStopped = true)
        assertEquals("15 min left · The clock is stopped", stopped.extras.getString(Notification.EXTRA_TEXT))
        val paused = running.copy(breakUntilElapsedMs = FocusSession.OPEN_PAUSE)
        val n = SessionNotification.build(context, paused, Lang.EN, vpnActive = false, now = start)
        assertEquals("15 min left · Paused", n.extras.getString(Notification.EXTRA_TEXT))
        assertFalse(n.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
    }

    private fun reminder(message: PetMessage, effect: TickEffect) = SessionNotification.reminder(
        context, effect, message, session = running.copy(startedAtMs = 77L), lang = Lang.EN, profile = "Code", wayBack = Intent("back to work")
    )

    @Test
    fun aReminderCarriesTheAnswersOfThePet() {
        val event = PetEvent.Astray("YouTube", "com.google.android.youtube", asks = false, reminders = 0, visits = 1, focusedMin = 5, awaySec = 9)
        val question = PetMessage(
            text = "Shall we go back?", clip = "tap", about = "YouTube, 9 s off task", pkg = event.pkg,
            answers = setOf(PetAnswer.TAKE_ME_BACK, PetAnswer.FIVE_MINUTES, PetAnswer.FOR_THE_TASK, PetAnswer.ALWAYS_ALLOW)
        )
        val n = reminder(question, TickEffect.Say(event))
        assertEquals("YouTube, 9 s off task", n.extras.getString(Notification.EXTRA_TITLE))
        // Android shows three buttons.
        assertEquals(listOf("Take me back", "Give me 5 min", "It’s for the task"), actionTitles(n))
        // Only a button that opens an activity may leave the background: that is the one that goes back.
        val back = shadowOf(NotificationCompat.getAction(n, 0)!!.actionIntent)
        assertTrue(back.isActivityIntent)
        assertEquals("back to work", back.savedIntent.action)
        val five = shadowOf(NotificationCompat.getAction(n, 1)!!.actionIntent)
        assertTrue(five.isServiceIntent)
        assertEquals(PetAnswer.FIVE_MINUTES.name, five.savedIntent.getStringExtra(FocusSessionService.EXTRA_ANSWER))
        // It says what it was about: by the time it is tapped, that may be over.
        assertEquals("com.google.android.youtube", five.savedIntent.getStringExtra(FocusSessionService.EXTRA_PKG))
        assertEquals(77L, five.savedIntent.getLongExtra(FocusSessionService.EXTRA_SESSION, 0L))
    }

    @Test
    fun stoppingIsNeverOneTapAwayOnAReminder() {
        val pause = PetMessage(
            text = "Still there?", clip = "peek",
            answers = setOf(PetAnswer.CARRY_ON, PetAnswer.STAY_PAUSED, PetAnswer.STOP)
        )
        assertEquals(listOf("Carry on", "A bit longer"), actionTitles(reminder(pause, TickEffect.Say(PetEvent.PauseReminder(15)))))
    }
}
