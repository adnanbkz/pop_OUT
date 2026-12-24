package io.github.adnanbkz.popout.service

import android.Manifest
import android.app.AlarmManager
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.MainActivity
import io.github.adnanbkz.popout.R
import io.github.adnanbkz.popout.core.Confirmations
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.core.voice.PetEvent
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.SessionSummary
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
        assertEquals(listOf("5 min break", "Tap again to stop"), sessionButtons())

        // No second tap: the button goes back to "I’m stopping" by itself.
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(Confirmations.NOTIFICATION_END_WINDOW_MS))
        assertEquals(listOf("5 min break", "I’m stopping"), sessionButtons())
        assertTrue(AppRuntime.session.value.active)
        service.destroy()
    }

    /** Long enough to read what the button says now. */
    private fun readTheButton() =
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(Confirmations.NOTIFICATION_END_LEAST_MS))

    @Test
    fun aDoubleTapOnTheNotificationsEndDoesNotEndTheSession() {
        // Found on Android 16: the second tap of a quick double one was already the "again".
        val service = send(null, FocusSessionService.ACTION_END_TAP)
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(300))
        send(service, FocusSessionService.ACTION_STOP)
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(100))
        Thread.sleep(200)
        shadowOf(Looper.getMainLooper()).idle()
        assertTrue(AppRuntime.session.value.active)
        assertEquals("it still asks", listOf("5 min break", "Tap again to stop"), sessionButtons())
        readTheButton()
        send(service, FocusSessionService.ACTION_STOP)
        awaitSessionEnd()
    }

    @Test
    fun tapAgainEndsTheSession() {
        val service = send(null, FocusSessionService.ACTION_END_TAP)
        readTheButton()
        send(service, FocusSessionService.ACTION_STOP)
        awaitSessionEnd()
        assertTrue(shadowOf(service.get()).isStoppedBySelf)
    }

    @Test
    fun theShieldNoticeIsClearedWhenTheSessionEndsButTheEndOfSessionNoticeStays() {
        // The review's repro: "Blocked YouTube so you stay locked on Shield" stayed in the shade
        // after the session ended and the service stopped.
        val service = send(null, FocusSessionService.ACTION_END_TAP)
        postNotice(FocusSessionService.NOTIF_ID_NUDGE)
        postNotice(FocusSessionService.NOTIF_ID_DONE)
        readTheButton()
        send(service, FocusSessionService.ACTION_STOP)
        awaitSessionEnd()
        val ids = nm.activeNotifications.map { it.id }
        assertFalse(FocusSessionService.NOTIF_ID_NUDGE in ids)
        assertTrue(FocusSessionService.NOTIF_ID_DONE in ids)
    }

    @Test
    fun theEndOfABreakIsAnnouncedWithTheScreenOffByOneAlarm() {
        // Nothing runs while the screen is off, so nobody told the user that the break was over.
        val alarms = shadowOf(context.getSystemService(AlarmManager::class.java))
        var clock = AppRuntime.now()
        AppRuntime.clock = { clock }
        val service = send(null, FocusSessionService.ACTION_BREAK)
        await { AppRuntime.session.value.breakUntilElapsedMs > 0L }
        val alarm = alarms.scheduledAlarms.single()
        assertEquals(AppRuntime.session.value.breakUntilElapsedMs, alarm.triggerAtMs)
        assertEquals(AlarmManager.ELAPSED_REALTIME_WAKEUP, alarm.type)

        clock = TimePoint(clock.wallMs + 300_000L, alarm.triggerAtMs)
        alarm.onAlarmListener!!.onAlarm()
        val notice = shadowOf(nm).getNotification(FocusSessionService.NOTIF_ID_NEWS)
        assertEquals("The break is over", notice.extras.getString(Notification.EXTRA_TITLE))
        assertEquals(0L, AppRuntime.session.value.breakUntilElapsedMs)
        assertEquals(listOf("5 min break", "I’m stopping"), sessionButtons())
        service.destroy()
    }

    @Test
    fun resumingOrEndingCancelsTheBreaksAlarm() {
        val alarms = shadowOf(context.getSystemService(AlarmManager::class.java))
        val service = send(null, FocusSessionService.ACTION_BREAK)
        await { alarms.scheduledAlarms.size == 1 }
        send(service, FocusSessionService.ACTION_RESUME)
        await { alarms.scheduledAlarms.isEmpty() }

        send(service, FocusSessionService.ACTION_BREAK)
        await { alarms.scheduledAlarms.size == 1 }
        service.destroy()
        assertTrue(alarms.scheduledAlarms.isEmpty())
    }

    @Test
    fun aPauseWithoutAnEndSetsNoAlarm() {
        // Review P0: an open pause is saved as "until Long.MAX_VALUE", which is no moment to wake a phone.
        val alarms = shadowOf(context.getSystemService(AlarmManager::class.java))
        val service = send(null, FocusSessionService.ACTION_BREAK)
        await { alarms.scheduledAlarms.size == 1 }
        AppRuntime.takeBreak(null)
        await { AppRuntime.session.value.isPaused }
        await { alarms.scheduledAlarms.isEmpty() }
        // The kind with a listener, the one that needs no permission on Android 12 and later.
        send(service, FocusSessionService.ACTION_BREAK)
        await { alarms.scheduledAlarms.size == 1 }
        assertNull(alarms.scheduledAlarms.single().operation)
        service.destroy()
    }

    @Test
    fun anAnswerOnAReminderDoesWhatItSays() {
        val answer = Intent(context, FocusSessionService::class.java).setAction(FocusSessionService.ACTION_ANSWER)
            .putExtra(FocusSessionService.EXTRA_ANSWER, PetAnswer.FIVE_MINUTES.name)
        val aboutAnApp = Intent(answer).putExtra(FocusSessionService.EXTRA_PKG, "com.google.android.youtube")
        val service = Robolectric.buildService(FocusSessionService::class.java, aboutAnApp).create().startCommand(0, 1)
        await { AppRuntime.session.value.breakUntilElapsedMs > 0L }
        AppRuntime.takeBreak(null)
        await { AppRuntime.session.value.isPaused }
        val back = Intent(answer).putExtra(FocusSessionService.EXTRA_ANSWER, PetAnswer.CARRY_ON.name)
        service.withIntent(back).startCommand(0, 2)
        await { AppRuntime.session.value.breakUntilElapsedMs == 0L }
        // Something that isn't an answer changes nothing.
        service.withIntent(Intent(answer).putExtra(FocusSessionService.EXTRA_ANSWER, "SELL_EVERYTHING")).startCommand(0, 3)
        assertTrue(AppRuntime.session.value.active)
        service.destroy()
    }

    @Test
    fun justThisOnceLetsThemInAndTakesThemThere() {
        val game = "com.example.game"
        val door = android.content.ComponentName(game, "$game.Main")
        shadowOf(context.packageManager).apply {
            installPackage(android.content.pm.PackageInfo().apply { packageName = game })
            addActivityIfNotPresent(door)
            addIntentFilterForActivity(door, android.content.IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_LAUNCHER) })
        }
        AppRuntime.petSays(PetEvent.Blocked("Game", game))
        AppRuntime.answer(PetAnswer.JUST_ONCE)
        await { AppRuntime.session.value.allowOncePkg == game }
        assertEquals(door, shadowOf(context as Application).nextStartedActivity.component)
    }

    private fun await(done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 5_000
        while (!done() && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(done())
    }

    @Test
    fun theShieldNoticeIsClearedWhenTheServiceGoesAway() {
        val service = send(null, FocusSessionService.ACTION_END_TAP)
        postNotice(FocusSessionService.NOTIF_ID_NUDGE)
        service.destroy()
        assertFalse(FocusSessionService.NOTIF_ID_NUDGE in nm.activeNotifications.map { it.id })
    }

    @Test
    fun theShieldNoticeIsClearedWhenTheUserIsBackInPopOut() {
        // The real screen, not the helper: dropping the call from MainActivity.onStart must fail here.
        val activity = Robolectric.buildActivity(MainActivity::class.java).setup()
        // The user leaves pop_OUT, App Shield posts its notice, and the user comes back.
        activity.pause().stop()
        postNotice(FocusSessionService.NOTIF_ID_NUDGE)
        postNotice(FocusSessionService.NOTIF_ID_DONE)
        assertTrue(FocusSessionService.NOTIF_ID_NUDGE in nm.activeNotifications.map { it.id })
        activity.restart().resume()
        val ids = nm.activeNotifications.map { it.id }
        assertFalse(FocusSessionService.NOTIF_ID_NUDGE in ids)
        // The end-of-session notice is a result, not a "go back" hint: it stays.
        assertTrue(FocusSessionService.NOTIF_ID_DONE in ids)
        activity.pause().stop().destroy()
    }

    @Test
    fun theEndOfASessionHasItsOwnNoticeSoClearingNudgesKeepsIt() {
        val summary = SessionSummary("Essay", "code", 1500, 1500, 0, 0, 0L, reachedGoal = true)
        val done = TickEffect.SessionCompleted(summary)
        val blocked = TickEffect.EnforceAppShield("com.google.android.youtube", "YouTube", PetEvent.Blocked("YouTube", "com.google.android.youtube"))
        val back = TickEffect.Say(PetEvent.Back(leftMin = 10))
        assertEquals(FocusSessionService.NOTIF_ID_DONE, FocusSessionService.noticeIdFor(done, AppRuntime.messageFor(done)!!))
        assertEquals(FocusSessionService.NOTIF_ID_NUDGE, FocusSessionService.noticeIdFor(blocked, AppRuntime.messageFor(blocked)!!))
        assertEquals(FocusSessionService.NOTIF_ID_NEWS, FocusSessionService.noticeIdFor(back, AppRuntime.messageFor(back)!!))
    }

    private fun postNotice(id: Int) {
        val n = NotificationCompat.Builder(context, FocusSessionService.CHANNEL_SESSION)
            .setSmallIcon(R.drawable.ic_stat_pet)
            .setContentTitle("notice $id")
            .build()
        nm.notify(id, n)
    }

    /** Ending banks the last seconds on a background thread first; wait (briefly) for it. */
    private fun awaitSessionEnd() {
        val deadline = System.currentTimeMillis() + 5_000
        while (AppRuntime.session.value.active && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        assertFalse(AppRuntime.session.value.active)
        shadowOf(Looper.getMainLooper()).idle()
    }
}
