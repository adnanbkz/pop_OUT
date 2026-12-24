package io.github.adnanbkz.popout.service

import android.Manifest
import android.app.AppOpsManager
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.app.KeyguardManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Looper
import android.os.Process
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.PresetRules
import io.github.adnanbkz.popout.core.ShieldValidator
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.core.TickResult
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.PetAnswer
import kotlinx.coroutines.runBlocking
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
import org.robolectric.annotation.Config

/**
 * A running session played through the real checks: Android's usage events (through Robolectric's
 * usage service), the window AppRuntime reads, and the engine. The test moves both clocks, so
 * minutes pass in an instant.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AppSwitchTrackingTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val usage = shadowOf(context.getSystemService(UsageStatsManager::class.java))

    private val self = ShieldValidator.SELF_PACKAGE
    // In the default "Code" profile YouTube is a distraction and TikTok is blocked (App Shield).
    private val youtube = "com.google.android.youtube"
    private val tiktok = "com.zhiliaoapp.musically"
    // And nothing is said about this one: the clock stops there and the pet asks.
    private val notes = "com.example.notes"

    private var clock = TimePoint(wallMs = 1_800_000_000_000L, elapsedMs = 50_000_000L)

    /** How far from the phone's clock Android writes down the app switches. */
    private var recordsOffMs = 0L

    @Before
    fun setUp() {
        AppRuntime.resetForTest()
        AppRuntime.clock = { clock }
        // Usage Access granted, so the session watches apps.
        shadowOf(context.getSystemService(AppOpsManager::class.java)).setMode(
            AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName, AppOpsManager.MODE_ALLOWED
        )
    }

    @After
    fun cleanUp() = AppRuntime.resetForTest()

    private fun advance(ms: Long) {
        clock = TimePoint(clock.wallMs + ms, clock.elapsedMs + ms)
    }

    /** The user brings [pkg] to the front now. */
    private fun open(pkg: String) {
        @Suppress("DEPRECATION")
        usage.addEvent(pkg, clock.wallMs + recordsOffMs, UsageEvents.Event.MOVE_TO_FOREGROUND)
    }

    /** pop_OUT starts (or is brought back after being killed) with [session] running. */
    private fun launchWith(session: FocusSession) {
        LocalStore(context).save(StateCodec.defaultState().copy(runningSession = session))
        AppRuntime.ensureInit(context)
        assertTrue(AppRuntime.session.value.active)
    }

    private fun tick(): TickResult = runBlocking { AppRuntime.runTick(context)!! }

    /** How long the session service would sleep now. */
    private fun nextWake(): Long = FocusEngine.nextWakeDelayMs(
        AppRuntime.session.value, AppRuntime.sessionPreset(), AppRuntime.state.value.settings, clock.elapsedMs
    )

    /** Runs the service's checks, each after the sleep it asks for, until [ms] have passed. */
    private fun checksFor(ms: Long): List<TickResult> {
        val results = mutableListOf<TickResult>()
        val end = clock.elapsedMs + ms
        while (clock.elapsedMs < end) {
            advance(nextWake())
            results += tick()
        }
        return results
    }

    private fun session() = AppRuntime.session.value

    private fun startedOnPopOut(): FocusSession {
        open(self)
        advance(1_000)
        return FocusEngine.startSession("Essay", "code", durationMin = 25, now = clock)
    }

    // --- Codex P1 on PR #21: a switch early in a break fell outside the events read at its end ---

    @Test
    fun aDistractionOpenedEarlyInABreakIsSeenWhenTheBreakEnds() {
        launchWith(FocusEngine.startBreak(startedOnPopOut(), clock))
        // The service sleeps through the whole 5-minute break, longer than the usual read-back.
        assertEquals(300_000L, nextWake())

        advance(10_000)
        open(youtube)
        advance(290_000)
        tick()
        assertEquals(youtube, session().currentPkg)
        assertEquals(AppCategory.DISTRACT, session().currentCategory)

        // The user stays on YouTube: no focus time, and the pet speaks up.
        val later = checksFor(60_000)
        assertEquals(0, session().focusedSec)
        assertTrue(later.any { r -> r.effects.any { it is TickEffect.Say } })
        assertEquals(1, session().distractCount)
    }

    @Test
    fun aBlockedAppOpenedEarlyInABreakIsShieldedWhenTheBreakEnds() {
        launchWith(FocusEngine.startBreak(startedOnPopOut(), clock))
        advance(10_000)
        open(tiktok)
        advance(290_000)
        val atEnd = tick()
        assertEquals(AppCategory.BLOCKED, session().currentCategory)
        assertTrue(atEnd.effects.any { it is TickEffect.EnforceAppShield })
        assertEquals(0, session().focusedSec)
    }

    // --- Review P1: ending a break by hand forgot what was opened during it ---

    private fun endBreakByHand() {
        AppRuntime.endBreak()
        val deadline = System.currentTimeMillis() + 5_000
        while (session().breakUntilElapsedMs != 0L && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertEquals(0L, session().breakUntilElapsedMs)
    }

    @Test
    fun aLockedAppOpenedInABreakIsSeenWhenTheBreakIsEndedByHand() {
        launchWith(FocusEngine.startBreak(startedOnPopOut(), clock))
        advance(10_000)
        open(tiktok)
        advance(50_000)
        endBreakByHand()
        assertEquals("the break is never focus time", 0, session().focusedSec)
        advance(5_000)
        assertTrue(tick().effects.any { it is TickEffect.EnforceAppShield })
        assertEquals(0, session().focusedSec)
        assertEquals(1, session().blockedCount)
    }

    @Test
    fun goingBackToWorkDuringABreakCountsFromTheMomentItIsEndedByHand() {
        // The other way round: a break taken in the locked app, and back at work before ending it.
        launchWith(FocusEngine.startBreak(startedOnPopOut().copy(currentPkg = tiktok, currentCategory = AppCategory.BLOCKED), clock))
        advance(10_000)
        open("com.github.android")
        advance(50_000)
        endBreakByHand()
        assertEquals(0, session().focusedSec)
        advance(5_000)
        assertFalse(tick().effects.any { it is TickEffect.EnforceAppShield })
        assertEquals(AppCategory.ALLOW, session().currentCategory)
        assertEquals(5, session().focusedSec)
    }

    @Test
    fun withoutUsageAccessItIsJustAClockFromTheNextCheckOn() {
        // Taken away in the middle of the session, Android gives no error: it says nobody opened anything.
        launchWith(startedOnPopOut())
        advance(10_000)
        assertTrue(tick().session.tracking)
        shadowOf(context.getSystemService(AppOpsManager::class.java)).setMode(
            AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName, AppOpsManager.MODE_IGNORED
        )
        advance(10_000)
        assertFalse(tick().session.tracking)
        assertEquals("what nobody saw is not told as seen", 10, session().untrackedSec)
        assertEquals(20, session().focusedSec)
    }

    // --- An app opened from the lock screen, a moment before Android says that the phone is unlocked ---

    /** The screen goes off now, and what it had so far is counted. */
    private fun screenOff() {
        AppRuntime.bankBeforeScreenOff(context)
        val deadline = System.currentTimeMillis() + 5_000
        while (session().lastTickElapsedMs != clock.elapsedMs && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertEquals(clock.elapsedMs, session().lastTickElapsedMs)
    }

    /** What the service does when Android says that the screen is on, at the lock, and again when it is unlocked. */
    private fun screenOn(locked: Boolean = false): TickResult {
        shadowOf(context.getSystemService(KeyguardManager::class.java)).setKeyguardLocked(locked)
        AppRuntime.resumeAfterScreenOn(locked)
        return tick()
    }

    @Test
    fun aLockedAppOpenedFromTheLockScreenIsSeen() {
        launchWith(startedOnPopOut())
        advance(10_000)
        screenOff()
        advance(30_000)
        assertFalse(screenOn(locked = true).effects.any { it is TickEffect.EnforceAppShield })
        // They tap a notification of TikTok: it opens as the phone unlocks, and only then Android says so.
        advance(3_000)
        open(tiktok)
        advance(400)
        assertTrue(screenOn().effects.any { it is TickEffect.EnforceAppShield })
        assertEquals(AppCategory.BLOCKED, session().currentCategory)
        checksFor(60_000)
        assertEquals("only the time before the screen went off", 10, session().focusedSec)
        assertEquals(1, session().blockedCount)
    }

    @Test
    fun anAppThatTurnsTheScreenOnByItselfIsSeen() {
        launchWith(startedOnPopOut())
        advance(10_000)
        screenOff()
        advance(30_000)
        open(youtube)
        advance(400)
        screenOn()
        assertEquals(AppCategory.DISTRACT, session().currentCategory)
        checksFor(60_000)
        assertEquals(10, session().focusedSec)
        assertEquals(1, session().distractCount)
    }

    @Test
    fun goingToWorkFromTheLockScreenCountsFromTheUnlock() {
        // The other way round: the phone was left in the locked app.
        launchWith(startedOnPopOut())
        open(tiktok)
        advance(10_000)
        screenOff()
        advance(30_000)
        screenOn(locked = true)
        advance(3_000)
        open("com.github.android")
        advance(400)
        assertFalse(screenOn().effects.any { it is TickEffect.EnforceAppShield })
        assertEquals(AppCategory.ALLOW, session().currentCategory)
        advance(5_000)
        tick()
        assertEquals(5, session().focusedSec)
    }

    @Test
    fun anotherLockedAppFromTheLockScreenIsAVisitOfItsOwn() {
        // Three tries at TikTok are enough for TikTok, not for the next locked app.
        val netflix = "com.netflix.mediaclient"
        launchWith(startedOnPopOut())
        AppRuntime.updatePreset("code") { it.copy(blockApps = listOf(tiktok, netflix)) }
        advance(1_000)
        open(tiktok)
        checksFor(30_000)
        assertFalse(tick().effects.any { it is TickEffect.EnforceAppShield })
        screenOff()
        advance(10_000)
        screenOn(locked = true)
        open(netflix)
        advance(400)
        assertTrue(screenOn().effects.any { it is TickEffect.EnforceAppShield })
        assertEquals(2, session().blockedCount)
    }

    @Test
    fun anAppOpenedLongBeforeAGapIsStillTheOneInFront() {
        // pop_OUT was killed a minute after the user opened YouTube, and comes back 20 minutes later.
        launchWith(startedOnPopOut().copy(focusedSec = 300))
        advance(60_000)
        open(youtube)
        advance(20 * 60_000L)
        tick()
        assertEquals(youtube, session().currentPkg)
        assertEquals(AppCategory.DISTRACT, session().currentCategory)
        checksFor(60_000)
        assertEquals(300, session().focusedSec)
    }

    // --- Found on Android 9: the clock of the app switches can be almost two seconds off, on any version ---

    @Test
    fun aSwitchWrittenDownBeforeTheLastCheckIsSeen() {
        recordsOffMs = -1_800
        launchWith(startedOnPopOut())
        advance(10_000)
        tick()
        advance(1_000)
        open(youtube)
        advance(5_000)
        tick()
        assertEquals(AppCategory.DISTRACT, session().currentCategory)
        advance(5_000)
        tick()
        assertEquals("only the time before YouTube", 10, session().focusedSec)

        // And the way back, or the clock would stay stopped with the person at work.
        advance(1_000)
        open(self)
        advance(100)
        tick()
        assertEquals(AppCategory.SELF, session().currentCategory)
        advance(10_000)
        tick()
        assertEquals(21, session().focusedSec)
    }

    @Test
    fun aSwitchWrittenDownWithATimeStillToComeIsSeenAtOnce() {
        recordsOffMs = 1_800
        launchWith(startedOnPopOut())
        advance(10_000)
        open(youtube)
        advance(5_000)
        tick()
        assertEquals(AppCategory.DISTRACT, session().currentCategory)
        advance(5_000)
        open(self)
        advance(100)
        tick()
        assertEquals(AppCategory.SELF, session().currentCategory)
    }

    @Test
    fun aSwitchIsCountedOnce() {
        // Read again, the switch before it would look like leaving the app that was allowed once.
        launchWith(startedOnPopOut())
        allowOnce(tiktok)
        advance(5_000)
        tick()
        open(self)
        advance(1_000)
        open(tiktok)
        advance(100)
        tick()
        assertEquals(AppCategory.ALLOW, session().currentCategory)
        advance(1_000)
        assertFalse(tick().effects.any { it is TickEffect.EnforceAppShield })
        assertEquals(AppCategory.ALLOW, session().currentCategory)
    }

    @Test
    fun norAfterAndroidKilledPopOut() {
        launchWith(startedOnPopOut())
        allowOnce(tiktok)
        advance(5_000)
        tick()
        open(self)
        advance(1_000)
        open(tiktok)
        advance(100)
        tick()
        val saved = session()
        AppRuntime.resetForTest()
        AppRuntime.clock = { clock }
        launchWith(saved)
        advance(1_000)
        assertFalse(tick().effects.any { it is TickEffect.EnforceAppShield })
        assertEquals(AppCategory.ALLOW, session().currentCategory)
    }

    @Test
    fun theClockOfThePhonePutBackHidesNoSwitch() {
        launchWith(startedOnPopOut())
        advance(5_000)
        open("com.github.android")
        advance(5_000)
        tick()
        clock = clock.copy(wallMs = clock.wallMs - 3_600_000)
        advance(5_000)
        open(youtube)
        advance(5_000)
        tick()
        assertEquals(AppCategory.DISTRACT, session().currentCategory)
    }

    // --- Found on Android 16: after "Always goes with…" the diary still had the visit as a distraction ---

    /** An app with an icon of its own: one that nobody can open is only a helper of the others. */
    private fun install(pkg: String) {
        val door = ComponentName(pkg, "$pkg.Main")
        shadowOf(context.packageManager).apply {
            addActivityIfNotPresent(door)
            addIntentFilterForActivity(door, IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_LAUNCHER) })
        }
    }

    /** The visit that made the pet ask, and the person's answer a moment later. */
    private fun askedAbout(pkg: String, answer: PetAnswer) {
        install(pkg)
        launchWith(startedOnPopOut())
        advance(1_000)
        open(pkg)
        assertTrue(checksFor(60_000).any { r -> r.effects.any { it is TickEffect.Say } })
        assertEquals(1, session().distractCount)
        assertEquals(1, visitsInDiary())
        advance(2_000)
        AppRuntime.answerNotice(answer, pkg)
        await { pkg in session().sessionAllowed }
    }

    private fun visitsInDiary() = AppRuntime.state.value.stats.values.sumOf { it.distractions.values.sum() }

    private fun await(done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 5_000
        while (!done() && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(done())
        shadowOf(Looper.getMainLooper()).idle()
    }

    @Test
    fun whatIsForTheTaskWasNoDistraction() {
        askedAbout(notes, PetAnswer.FOR_THE_TASK)
        assertEquals(0, session().distractCount)
        assertEquals(0, visitsInDiary())
        assertFalse("only this time", PresetRules.isGood(AppRuntime.sessionPreset(), notes))
    }

    @Test
    fun whatAlwaysGoesWithTheTaskWasNoneEither() {
        askedAbout(notes, PetAnswer.ALWAYS_ALLOW)
        assertEquals(0, session().distractCount)
        assertEquals(0, visitsInDiary())
        assertTrue("from now on", PresetRules.isGood(AppRuntime.sessionPreset(), notes))
    }

    @Test
    fun theNotificationSaysAtOnceThatTheClockGoesOn() {
        // It said "The clock is stopped" up to five seconds more, until the next check.
        val nm = context.getSystemService(NotificationManager::class.java)
        fun said() = shadowOf(nm).allNotifications.first { it.channelId == FocusSessionService.CHANNEL_SESSION }
            .extras.getString(Notification.EXTRA_SUB_TEXT)
        shadowOf(context as Application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        install(notes)
        launchWith(startedOnPopOut())
        val start = Intent(context, FocusSessionService::class.java).setAction(FocusSessionService.ACTION_START)
        val service = Robolectric.buildService(FocusSessionService::class.java, start).create().startCommand(0, 1)
        shadowOf(Looper.getMainLooper()).idle()
        assertEquals("25 min left", said())
        advance(1_000)
        open(notes)
        advance(5_000)
        tick()
        await { said() == "The clock is stopped" }
        AppRuntime.allowForSession(notes)
        await { notes in session().sessionAllowed }
        assertEquals("25 min left", said())
        service.destroy()
    }

    // --- Codex P2 on PR #21: "Allow once" tapped over pop_OUT was dropped before the user went back ---

    @Test
    fun allowOnceTappedAfterAppShieldLetsTheUserBackIntoThatApp() {
        launchWith(startedOnPopOut())
        advance(1_000)
        open(tiktok)
        advance(5_000)
        assertTrue(tick().effects.any { it is TickEffect.EnforceAppShield })
        // App Shield brings pop_OUT to the front, and the user taps "Allow once" on the pet.
        advance(1_000)
        open(self)
        advance(2_000)
        allowOnce(tiktok)
        assertEquals(self, session().currentPkg)

        // Back to TikTok: allowed this time.
        advance(2_000)
        open(tiktok)
        advance(5_000)
        val back = tick()
        assertFalse(back.effects.any { it is TickEffect.EnforceAppShield })
        assertEquals(AppCategory.ALLOW, session().currentCategory)

        // Leaving TikTok uses the permission up; the next visit is shielded again.
        advance(3_000)
        open(self)
        advance(2_000)
        open(tiktok)
        advance(5_000)
        assertTrue(tick().effects.any { it is TickEffect.EnforceAppShield })
        assertEquals(AppCategory.BLOCKED, session().currentCategory)
    }

    /** The pet's "Allow once" button: banks the time first on a background read, then grants. */
    private fun allowOnce(pkg: String) {
        AppRuntime.allowOnce(pkg)
        val deadline = System.currentTimeMillis() + 5_000
        while (session().allowOncePkg != pkg && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertEquals(pkg, session().allowOncePkg)
    }
}
