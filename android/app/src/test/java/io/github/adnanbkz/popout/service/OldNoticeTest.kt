package io.github.adnanbkz.popout.service

import android.Manifest
import android.app.AppOpsManager
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.os.Looper
import android.os.PowerManager
import android.os.Process
import androidx.core.app.NotificationCompat
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.ShieldValidator
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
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

/** With the pet turned off its questions are notifications, and those stay after what they asked about. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class OldNoticeTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val nm = context.getSystemService(NotificationManager::class.java)
    private val usage = shadowOf(context.getSystemService(UsageStatsManager::class.java))
    private val youtube = "com.google.android.youtube"
    private val reddit = "com.reddit.frontpage"
    private val github = "com.github.android"

    private var clock = TimePoint(wallMs = 1_800_000_000_000L, elapsedMs = 50_000_000L)
    private lateinit var service: ServiceController<FocusSessionService>

    @Before
    fun aSessionWithThePetTurnedOff() {
        AppRuntime.resetForTest()
        AppRuntime.clock = { clock }
        shadowOf(context as Application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        shadowOf(context.getSystemService(PowerManager::class.java)).setIsInteractive(true)
        shadowOf(context.getSystemService(AppOpsManager::class.java)).setMode(
            AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName, AppOpsManager.MODE_ALLOWED
        )
        open(ShieldValidator.SELF_PACKAGE)
        advance(1_000)
        val running = FocusEngine.startSession("Essay", "code", durationMin = 25, now = clock)
        val state = StateCodec.defaultState()
        LocalStore(context).save(state.copy(settings = state.settings.copy(floatingPetEnabled = false), runningSession = running))
        AppRuntime.ensureInit(context)
        val start = order(FocusSessionService.ACTION_START)
        service = Robolectric.buildService(FocusSessionService::class.java, start).create().startCommand(0, 1)
        settle()
    }

    @After
    fun cleanUp() {
        service.destroy()
        AppRuntime.resetForTest()
    }

    private fun order(action: String) = Intent(context, FocusSessionService::class.java).setAction(action)

    private fun advance(ms: Long) {
        clock = TimePoint(clock.wallMs + ms, clock.elapsedMs + ms)
    }

    private fun open(pkg: String) {
        @Suppress("DEPRECATION")
        usage.addEvent(pkg, clock.wallMs, UsageEvents.Event.MOVE_TO_FOREGROUND)
    }

    private fun send(intent: Intent) {
        service.withIntent(intent).startCommand(0, 2)
    }

    /** Lets what is on its way (a read in the background, then the main thread) arrive. */
    private fun settle() = repeat(20) {
        shadowOf(Looper.getMainLooper()).idle()
        Thread.sleep(5)
    }

    private fun await(what: String, done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 5_000
        while (!done() && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(what, done())
    }

    /** The person is in [pkg], and the session looks after [ms]. */
    private fun goTo(pkg: String, ms: Long) {
        open(pkg)
        advance(ms)
        send(order(FocusSessionService.ACTION_WAKE))
        await("in $pkg") { AppRuntime.session.value.currentPkg == pkg && AppRuntime.session.value.lastTickElapsedMs == clock.elapsedMs }
        settle()
    }

    private fun notice(): Notification? = shadowOf(nm).getNotification(FocusSessionService.NOTIF_ID_NUDGE)

    /** A button of [notice]. What it sends is only known when it is pressed: Android can have changed it since. */
    private fun button(notice: Notification?, title: String): PendingIntent {
        assertNotNull("there is a notification", notice)
        val action = (0 until NotificationCompat.getActionCount(notice!!)).map { NotificationCompat.getAction(notice, it)!! }
            .first { it.title.toString() == title }
        return action.actionIntent!!
    }

    private fun press(button: PendingIntent) = send(Intent(shadowOf(button).savedIntent))

    private fun askedAboutYoutube(): Notification? {
        goTo(youtube, 9_000)
        return notice()
    }

    @Test
    fun aQuestionAboutAnAppGoesAwayInTheNextApp() {
        assertNotNull(askedAboutYoutube())
        goTo(reddit, 5_000)
        assertNull(notice())
    }

    @Test
    fun itsButtonNeverAllowsTheNextApp() {
        // Review P2: "It's for the task" on YouTube's notification allowed the app opened after it.
        val old = button(askedAboutYoutube(), "It’s for the task")
        goTo(reddit, 5_000)
        press(old)
        settle()
        assertEquals(emptySet<String>(), AppRuntime.session.value.sessionAllowed)
        assertEquals(1, AppRuntime.state.value.stats.values.single().distractions["YouTube"])
    }

    @Test
    fun whileTheyAreStillInTheAppItsButtonAllowsThatApp() {
        press(button(askedAboutYoutube(), "It’s for the task"))
        await("allowed") { AppRuntime.session.value.sessionAllowed == setOf(youtube) }
        assertNull(notice())
        assertEquals(emptyMap<String, Int>(), AppRuntime.state.value.stats.values.single().distractions)
    }

    @Test
    fun aBreakLeavesNothingToAskAboutTheApp() {
        assertNotNull(askedAboutYoutube())
        AppRuntime.takeBreak(5)
        await("on a break") { AppRuntime.session.value.breakUntilElapsedMs > 0L }
        settle()
        assertNull(notice())
    }

    @Test
    fun aQuestionDoesNotTakeTheNumberOfNewsThatGoesByItself() {
        // Found on Android 9: it keeps the time of a notice that was replaced, and "The break is over"
        // took the question about YouTube away with its buttons, seconds after it was asked.
        goTo(github, 5_000)
        AppRuntime.takeBreak(5)
        await("on a break") { AppRuntime.session.value.breakUntilElapsedMs > 0L }
        advance(300_000)
        send(order(FocusSessionService.ACTION_WAKE))
        await("told") { nm.activeNotifications.any { it.notification.timeoutAfter > 0L } }
        val news = nm.activeNotifications.single { it.notification.timeoutAfter > 0L }.id

        goTo(youtube, 9_000)
        val asked = nm.activeNotifications.single { it.notification.channelId == FocusSessionService.CHANNEL_NUDGE }
        assertTrue("it asks", NotificationCompat.getActionCount(asked.notification) > 0)
        assertNotEquals(news, asked.id)
    }

    @Test
    fun aButtonOfAnotherSessionDoesNothingInThisOne() {
        val old = button(askedAboutYoutube(), "Give me 5 min")
        AppRuntime.stopFocusSession(context)
        await("ended") { !AppRuntime.session.value.active }
        advance(60_000)
        AppRuntime.startFocusSession(context, "Maths", 25)
        press(old)
        settle()
        assertTrue(AppRuntime.session.value.active)
        assertEquals("no break", 0L, AppRuntime.session.value.breakUntilElapsedMs)
    }

    @Test
    fun norWhenTheNewSessionHasTheSameButton() {
        // Codex's review: Android gives the new session's order to the old button too.
        val old = button(askedAboutYoutube(), "Give me 5 min")
        AppRuntime.stopFocusSession(context)
        await("ended") { !AppRuntime.session.value.active }
        advance(60_000)
        AppRuntime.startFocusSession(context, "Maths", 25)
        settle()
        assertNotNull(button(askedAboutYoutube(), "Give me 5 min"))
        press(old)
        settle()
        assertEquals("no break", 0L, AppRuntime.session.value.breakUntilElapsedMs)
    }

    @Test
    fun theQuestionAboutAForgottenPauseGoesWithThePause() {
        goTo(github, 5_000)
        AppRuntime.takeBreak(null)
        await("paused") { AppRuntime.session.value.isPaused }
        advance(16 * 60_000L)
        send(order(FocusSessionService.ACTION_WAKE))
        await("asked") { notice() != null }
        val old = button(notice(), "Carry on")
        AppRuntime.endBreak()
        await("back") { AppRuntime.session.value.breakUntilElapsedMs == 0L }
        settle()
        assertNull(notice())

        // Tapped late, it must not cut the next break short.
        AppRuntime.takeBreak(5)
        await("on a break") { AppRuntime.session.value.breakUntilElapsedMs > 0L }
        press(old)
        settle()
        assertTrue("still on the break", AppRuntime.session.value.breakUntilElapsedMs > 0L)
    }
}
