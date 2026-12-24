package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.ForegroundChange
import io.github.adnanbkz.popout.core.ShieldValidator
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.core.voice.PetEvent
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.Detour
import io.github.adnanbkz.popout.model.FinishAnswer
import io.github.adnanbkz.popout.model.Settings
import io.github.adnanbkz.popout.model.StretchKind
import java.time.LocalDate
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FocusEngineTest {

    private val settings = Settings(graceSec = 8, repeatSec = 30, idlePauseSec = 120)
    private val preset = AppCatalog.defaultPresets().first().copy(
        blockMode = BlockMode.SOFT_APP,
        allowApps = listOf("com.github.android"),
        distractApps = listOf("com.google.android.youtube"),
        blockApps = listOf("com.zhiliaoapp.musically", "com.android.settings")
    )

    private val github = "com.github.android"
    private val youtube = "com.google.android.youtube"
    private val tiktok = "com.zhiliaoapp.musically"

    /** Both clocks agree, which is the normal case. */
    private fun at(ms: Long) = TimePoint(wallMs = ms, elapsedMs = ms)

    @Test
    fun creditsFocusAndTriggersMilestonesAndCompletion() {
        var session = FocusEngine.startSession("Ship Android", preset.id, durationMin = 2, now = at(1_000L))
        // Advance 35s (> 25% of 120s)
        val r1 = FocusEngine.evaluateTick(session, preset, settings, github, "GitHub", true, at(36_000L))
        session = r1.session
        assertEquals(35, session.focusedSec)
        assertEquals(25, session.lastMilestone)
        assertEquals(listOf(TickEffect.Say(PetEvent.Milestone(25, 2))), r1.effects)

        // Advance remaining 85s to complete 120s goal
        val r2 = FocusEngine.evaluateTick(session, preset, settings, github, "GitHub", true, at(121_000L))
        assertFalse(r2.session.active)
        assertTrue(r2.session.completed)
        assertEquals(120, r2.session.focusedSec)
        assertTrue(r2.effects.any { it is TickEffect.SessionCompleted })
    }

    @Test
    fun screenOffAndSleepGapsNeverInflateFocus() {
        val session = FocusEngine.startSession("Study", preset.id, durationMin = 25, now = at(10_000L))
        // Screen locked for 30s
        val locked = FocusEngine.evaluateTick(session, preset, settings, github, "GitHub", false, at(40_000L))
        assertEquals(0, locked.session.focusedSec)
        assertEquals(0, locked.addedFocusedSec)
        assertTrue(locked.effects.isEmpty())

        // Device slept for 10 minutes (> idlePauseSec = 120s)
        val slept = FocusEngine.evaluateTick(locked.session, preset, settings, github, "GitHub", true, at(640_000L))
        assertEquals(0, slept.session.focusedSec)
        assertEquals(0, slept.addedFocusedSec)
    }

    @Test
    fun distractionRespectsGraceDelayAndWelcomesBack() {
        var session = FocusEngine.startSession("Deep Work", preset.id, durationMin = 25, now = at(0L))
        // Enter YouTube at t=1s (within 8s grace -> no nudge yet)
        val t1 = FocusEngine.evaluateTick(session, preset, settings, youtube, "YouTube", true, at(1_000L))
        session = t1.session
        assertTrue(t1.effects.isEmpty())
        assertEquals(AppCategory.DISTRACT, session.currentCategory)

        // Stay on YouTube past 8s grace (t=10s) -> gentle nudge fires
        val t2 = FocusEngine.evaluateTick(session, preset, settings, youtube, "YouTube", true, at(10_000L))
        session = t2.session
        assertEquals(1, session.distractCount)
        assertTrue(t2.effects.any { it is TickEffect.Say && it.event is PetEvent.Astray })
        assertTrue(t2.effects.any { it is TickEffect.RecordDistraction })

        // Return to GitHub -> welcome back overlay & focus resumes
        val t3 = FocusEngine.evaluateTick(session, preset, settings, github, "GitHub", true, at(15_000L))
        assertTrue(t3.effects.any { it is TickEffect.Say && it.event is PetEvent.Back })
        assertEquals(5, t3.session.focusedSec)
    }

    @Test
    fun blockedAppEnforcesShieldAndProtectsSystemPackages() {
        var session = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))

        // Protected Android Settings is NEVER blocked even if present in preset.blockApps
        assertEquals(AppCategory.NEUTRAL, FocusEngine.classifyPackage("com.android.settings", preset, null))
        assertEquals(AppCategory.SELF, FocusEngine.classifyPackage(ShieldValidator.SELF_PACKAGE, preset, null))

        // TikTok IS blocked
        val blocked = FocusEngine.evaluateTick(session, preset, settings, tiktok, "TikTok", true, at(2_000L))
        session = blocked.session
        assertEquals(1, session.blockedCount)
        assertTrue(blocked.effects.any { it is TickEffect.EnforceAppShield })

        // Allow once permits TikTok until user switches away
        session = FocusEngine.allowOnce(session, tiktok)
        val allowed = FocusEngine.evaluateTick(session, preset, settings, tiktok, "TikTok", true, at(6_000L))
        assertFalse(allowed.effects.any { it is TickEffect.EnforceAppShield })
        assertEquals(AppCategory.ALLOW, allowed.session.currentCategory)
    }

    @Test
    fun allowOnceGrantedFromAnotherScreenWaitsUntilTheUserOpensThatApp() {
        // App Shield sent the user to pop_OUT; "Allow once" was tapped there (Codex P2 on PR #21).
        var session = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))
        session = FocusEngine.allowOnce(session, tiktok)
        assertEquals(ShieldValidator.SELF_PACKAGE, session.currentPkg)

        // A detour through the home screen first: the permission is still there for TikTok.
        val launcher = "com.google.android.apps.nexuslauncher"
        val inTikTok = FocusEngine.evaluateTick(
            session, preset, settings, null, null, true, at(5_000L),
            changes = listOf(ForegroundChange(launcher, 1_000L), ForegroundChange(tiktok, 3_000L))
        )
        assertFalse(inTikTok.effects.any { it is TickEffect.EnforceAppShield })
        assertEquals(AppCategory.ALLOW, inTikTok.session.currentCategory)
        assertEquals(tiktok, inTikTok.session.allowOncePkg)

        // Leaving TikTok uses it up: back in TikTok later, App Shield steps in again.
        val again = FocusEngine.evaluateTick(
            inTikTok.session, preset, settings, null, null, true, at(10_000L),
            changes = listOf(ForegroundChange(launcher, 6_000L), ForegroundChange(tiktok, 8_000L))
        )
        assertEquals(null, again.session.allowOncePkg)
        assertTrue(again.effects.any { it is TickEffect.EnforceAppShield })
    }

    @Test
    fun allowOnceSurvivesAnUnwatchedGapOnlyIfTheUserIsInThatApp() {
        val granted = FocusEngine.allowOnce(
            FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L)), tiktok
        )
        // Longer than the idle pause: a gap, judged only by the app in front at its end.
        val inTikTok = FocusEngine.evaluateTick(
            granted, preset, settings, null, null, true, at(300_000L),
            changes = listOf(ForegroundChange(tiktok, 10_000L))
        )
        assertEquals(tiktok, inTikTok.session.allowOncePkg)
        assertEquals(AppCategory.ALLOW, inTikTok.session.currentCategory)

        // Elsewhere after a gap: pop_OUT can't tell whether TikTok was used, so the permission goes.
        val elsewhere = FocusEngine.evaluateTick(
            granted, preset, settings, null, null, true, at(300_000L),
            changes = listOf(ForegroundChange(youtube, 10_000L))
        )
        assertEquals(null, elsewhere.session.allowOncePkg)
    }

    @Test
    fun allowOnceEndsWhenPopOutCanNoLongerSeeApps() {
        // Without Usage Access nobody sees the user leave the app: kept, the network shield would
        // leave it out for the rest of the session.
        val granted = FocusEngine.allowOnce(
            FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L)), tiktok
        )
        for (nowMs in listOf(5_000L, 300_000L)) {
            val blind = FocusEngine.evaluateTick(
                granted, preset, settings, null, null, true, at(nowMs), tracking = false
            )
            assertEquals(null, blind.session.allowOncePkg)
        }
    }

    @Test
    fun breakSuppressesNudgesAndFocusBanking() {
        var session = FocusEngine.startSession("Read", preset.id, durationMin = 25, now = at(0L))
        session = FocusEngine.startBreak(session, now = at(5_000L), breakMinutes = 5)
        val r = FocusEngine.evaluateTick(session, preset, settings, tiktok, "TikTok", true, at(20_000L))
        assertEquals(0, r.addedFocusedSec)
        assertTrue(r.effects.isEmpty())
    }

    @Test
    fun aTimerOnlySessionWakesRightWhenTheMinutesLeftChange() {
        val s = FocusEngine.startSession("Read", preset.id, durationMin = 25, now = at(0L), tracking = false)
        assertEquals(25, s.leftMin)
        assertEquals(25, s.copy(focusedSec = 59).leftMin)
        assertEquals(24, s.copy(focusedSec = 60).leftMin)
        assertEquals(60_000L, FocusEngine.nextWakeDelayMs(s, preset, settings, 0L))
    }

    // --- Exact banking (AND-06) ---

    @Test
    fun stopBanksTheSecondsSinceTheLastCheck() {
        var session = FocusEngine.startSession("Ship", preset.id, durationMin = 25, now = at(0L))
        session = FocusEngine.evaluateTick(session, preset, settings, github, "GitHub", true, at(30_000L)).session
        assertEquals(30, session.focusedSec)

        // Stop 29 s after the last check: those 29 s are on the summary, not thrown away.
        val stopped = FocusEngine.stopSession(session, preset, settings, at(59_000L))
        assertFalse(stopped.session.active)
        assertEquals(59, stopped.session.completedSummary!!.focusedSec)
        assertFalse(stopped.session.completedSummary!!.reachedGoal)
        assertEquals(29, stopped.addedFocusedSec)
        assertTrue(stopped.effects.isEmpty())
    }

    @Test
    fun stopThatReachesTheGoalCountsAsCompleted() {
        var session = FocusEngine.startSession("Ship", preset.id, durationMin = 1, now = at(0L))
        session = FocusEngine.evaluateTick(session, preset, settings, null, null, true, at(58_500L)).session
        assertEquals(58, session.focusedSec)
        assertEquals(500, session.focusCarryMs)

        val stopped = FocusEngine.stopSession(session, preset, settings, at(60_000L))
        assertTrue(stopped.session.completedSummary!!.reachedGoal)
        assertEquals(60, stopped.session.focusedSec)
        assertTrue(stopped.effects.any { it is TickEffect.SessionCompleted })
    }

    @Test
    fun fractionsOfASecondAreCarriedNotDropped() {
        var session = FocusEngine.startSession("Ship", preset.id, durationMin = 25, now = at(0L))
        session = FocusEngine.evaluateTick(session, preset, settings, null, null, true, at(1_500L)).session
        assertEquals(1, session.focusedSec)
        session = FocusEngine.evaluateTick(session, preset, settings, null, null, true, at(3_000L)).session
        assertEquals(3, session.focusedSec)
        assertEquals(0, session.focusCarryMs)
    }

    @Test
    fun breakBanksTheTimeBeforeItAndNeverCreditsTheBreak() {
        val session = FocusEngine.startSession("Read", preset.id, durationMin = 25, now = at(0L))
        val onBreak = FocusEngine.beginBreak(session, preset, settings, at(29_000L))
        assertEquals(29, onBreak.session.focusedSec)
        assertTrue(onBreak.session.isOnBreak(30_000L))

        // During the break nothing counts and nothing nudges, even on a blocked app.
        val during = FocusEngine.evaluateTick(onBreak.session, preset, settings, tiktok, "TikTok", true, at(100_000L))
        assertEquals(29, during.session.focusedSec)
        assertTrue(during.effects.isEmpty())

        // The break ends at 329 s. A check at 340 s credits only the 11 s after it.
        val after = FocusEngine.evaluateTick(during.session, preset, settings, github, "GitHub", true, at(340_000L))
        assertEquals(40, after.session.focusedSec)
    }

    @Test
    fun aLongIdlePauseSettingStillNeverCreditsTheBreak() {
        val relaxed = settings.copy(idlePauseSec = 300)
        var session = FocusEngine.startSession("Read", preset.id, durationMin = 25, now = at(0L))
        session = FocusEngine.beginBreak(session, preset, relaxed, at(10_000L)).session
        // Woken 1 s after the 5-minute break ended.
        val r = FocusEngine.evaluateTick(session, preset, relaxed, null, null, true, at(311_000L))
        assertEquals(11, r.session.focusedSec)
    }

    // --- Monotonic clock (AND-06) ---

    @Test
    fun changingThePhoneClockNeitherAddsNorRemovesTime() {
        val start = TimePoint(wallMs = 1_700_000_000_000L, elapsedMs = 50_000L)
        val session = FocusEngine.startSession("Ship", preset.id, durationMin = 25, now = start)

        // The user sets the clock back 10 minutes; 30 real seconds pass.
        val back = TimePoint(start.wallMs - 600_000L + 30_000L, start.elapsedMs + 30_000L)
        val r1 = FocusEngine.evaluateTick(session, preset, settings, github, "GitHub", true, back)
        assertEquals(30, r1.session.focusedSec)

        // Then 25 minutes forward while only 5 real seconds pass: 5 s count, the session goes on.
        val forward = TimePoint(start.wallMs + 1_500_000L, start.elapsedMs + 35_000L)
        val r2 = FocusEngine.evaluateTick(r1.session, preset, settings, github, "GitHub", true, forward)
        assertEquals(35, r2.session.focusedSec)
        assertTrue(r2.session.active)
    }

    // --- App switches inside one window (AND-13: checking less often stays accurate) ---

    @Test
    fun onlyTheAllowedPartsOfAWindowAreCredited() {
        val session = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))
        // pop_OUT 0-10 s, YouTube 10-20 s, GitHub 20-30 s, checked once at 30 s.
        val r = FocusEngine.evaluateTick(
            session, preset, settings, null, null, true, at(30_000L),
            changes = listOf(ForegroundChange(youtube, 10_000L), ForegroundChange(github, 20_000L))
        )
        assertEquals(20, r.session.focusedSec)
        assertEquals(github, r.session.currentPkg)
        assertTrue(r.effects.isEmpty())
    }

    @Test
    fun graceStartsWhenTheUserActuallySwitched() {
        val session = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))
        val r = FocusEngine.evaluateTick(
            session, preset, settings, null, null, true, at(12_000L),
            changes = listOf(ForegroundChange(youtube, 2_000L))
        )
        assertEquals(2, r.session.focusedSec)
        assertEquals(2_000L, r.session.offTaskSinceElapsedMs)
        // 10 s on YouTube is past the 8 s grace, so the pet speaks up now, not 8 s from now.
        assertTrue(r.effects.any { it is TickEffect.Say })
        assertEquals(1, r.session.distractCount)
    }

    @Test
    fun aBlockedAppOpenedAndClosedBetweenChecksIsNeitherCreditedNorCountedAsBlocked() {
        val session = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))
        val r = FocusEngine.evaluateTick(
            session, preset, settings, null, null, true, at(10_000L),
            changes = listOf(ForegroundChange(tiktok, 5_000L), ForegroundChange(github, 9_000L))
        )
        assertEquals(6, r.session.focusedSec)
        assertEquals(0, r.session.blockedCount)
        assertFalse(r.effects.any { it is TickEffect.EnforceAppShield })
    }

    // --- Timer only (AND-02) ---

    @Test
    fun timerOnlyCountsScreenOnTimeAsUnverifiedAndNeverNudges() {
        var session = FocusEngine.startSession("Study", preset.id, durationMin = 1, now = at(0L), tracking = false)
        val r1 = FocusEngine.evaluateTick(
            session, preset, settings, youtube, "YouTube", true, at(10_000L), tracking = false
        )
        session = r1.session
        assertEquals(10, session.focusedSec)
        assertEquals(10, session.untrackedSec)
        assertFalse(r1.effects.any { it is TickEffect.Say && it.event is PetEvent.Astray })
        assertFalse(session.tracking)

        val done = FocusEngine.evaluateTick(session, preset, settings, null, null, true, at(60_000L), tracking = false)
        val summary = done.session.completedSummary
        assertNotNull(summary)
        assertEquals(60, summary!!.untrackedSec)
    }

    // --- Restore after the app is killed or the phone restarts (AND-04) ---

    @Test
    fun aSessionRestoredInTheSameBootCarriesOnAndCapsTheGap() {
        val saved = FocusEngine.startSession("Ship", preset.id, durationMin = 25, now = TimePoint(1_000_000L, 500_000L))
            .copy(focusedSec = 100, bootCount = 7)
        val now = TimePoint(1_030_000L, 530_000L)
        assertTrue(FocusEngine.isSameBoot(saved, now, currentBootCount = 7))
        val restored = FocusEngine.restoreSession(saved, now, sameBoot = true)
        assertEquals(saved, restored)

        // Back 30 s later (on pop_OUT): those 30 s count.
        val quick = FocusEngine.evaluateTick(restored, preset, settings, null, null, true, now)
        assertEquals(130, quick.session.focusedSec)

        // Back 10 minutes later: longer than the idle pause, so none of the gap counts.
        val late = FocusEngine.evaluateTick(restored, preset, settings, null, null, true, TimePoint(1_600_000L, 1_100_000L))
        assertEquals(100, late.session.focusedSec)
        assertTrue(late.session.active)
    }

    @Test
    fun aSessionRestoredAfterARebootNeverCreditsTheTimeThePhoneWasOff() {
        val saved = FocusEngine.startSession("Ship", preset.id, durationMin = 25, now = TimePoint(1_000_000L, 500_000L))
            .copy(focusedSec = 100, bootCount = 7, breakUntilElapsedMs = 620_000L)
        // 60 s later on the wall clock, but the monotonic clock restarted with the phone.
        val afterReboot = TimePoint(1_060_000L, 20_000L)
        assertFalse(FocusEngine.isSameBoot(saved, afterReboot, currentBootCount = 8))
        assertFalse(FocusEngine.isSameBoot(saved.copy(bootCount = -1), afterReboot, currentBootCount = -1))

        val restored = FocusEngine.restoreSession(saved, afterReboot, sameBoot = false)
        assertEquals(100, restored.focusedSec)
        assertEquals(20_000L, restored.lastTickElapsedMs)
        // The break had 2 minutes left; 1 minute passed during the restart.
        assertEquals(80_000L, restored.breakUntilElapsedMs)

        // At 110 s only the 30 s after the break's end (80 s) count.
        val r = FocusEngine.evaluateTick(restored, preset, settings, null, null, true, TimePoint(1_150_000L, 110_000L))
        assertEquals(130, r.session.focusedSec)
    }

    // --- Wake cadence (AND-13) ---

    @Test
    fun schedulerWakesOnlyWhenSomethingCanChange() {
        val session = FocusEngine.startSession("Deep Work", preset.id, durationMin = 25, now = at(0L))

        // On task: a calm app check, faster when a shield is on.
        assertEquals(FocusEngine.GENTLE_CHECK_MS, FocusEngine.nextWakeDelayMs(session, preset.copy(blockMode = BlockMode.GENTLE), settings, 0L))
        assertEquals(FocusEngine.SHIELD_CHECK_MS, FocusEngine.nextWakeDelayMs(session, preset, settings, 0L))

        // Timer only: nothing to watch, so it wakes when "25 min" becomes "24 min".
        val timerOnly = FocusEngine.startSession("Read", preset.id, durationMin = 25, now = at(0L), tracking = false)
        assertEquals(60_000L, FocusEngine.nextWakeDelayMs(timerOnly, preset, settings, 0L))
        assertEquals(59_000L, FocusEngine.nextWakeDelayMs(timerOnly.copy(focusedSec = 1), preset, settings, 1_000L))

        // Off task: wakes right at the end of the grace period.
        val off = session.copy(currentCategory = AppCategory.DISTRACT, offTaskSinceElapsedMs = 0L, detour = Detour(listed = true))
        assertEquals(2_000L, FocusEngine.nextWakeDelayMs(off, preset, settings, 6_000L))

        // During a 5-minute break, sleeps straight to its end.
        val onBreak = FocusEngine.startBreak(session, now = at(5_000L), breakMinutes = 5)
        assertEquals(300_000L, FocusEngine.nextWakeDelayMs(onBreak, preset, settings, 5_000L))

        // At the shortest idle pause a timer-only check still comes well inside it, so a little
        // scheduling delay can never turn a normal minute into an uncredited "gap".
        val shortIdle = settings.copy(idlePauseSec = 60)
        val wait = FocusEngine.nextWakeDelayMs(timerOnly, preset, shortIdle, 0L)
        assertEquals(30_000L, wait)
        val late = FocusEngine.evaluateTick(timerOnly, preset, shortIdle, null, null, true, at(wait + 500L), tracking = false)
        assertEquals(30, late.session.focusedSec)
        // A break still sleeps straight through to its end.
        assertEquals(300_000L, FocusEngine.nextWakeDelayMs(onBreak, preset, shortIdle, 5_000L))

        // Never a busy loop.
        val almostDone = session.copy(focusedSec = session.durationSec - 1, focusCarryMs = 999)
        assertTrue(FocusEngine.nextWakeDelayMs(almostDone, preset, settings, 0L) >= 500L)
    }

    @Test
    fun theHomeScreenAndSystemScreensStopTheTimerWithoutAWord() {
        for (pkg in listOf("com.google.android.apps.nexuslauncher", "com.android.systemui")) {
            assertEquals(AppCategory.NEUTRAL, FocusEngine.classifyPackage(pkg, preset, null))
            val session = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))
            val r = FocusEngine.evaluateTick(session, preset, settings, pkg, null, true, at(60_000L))
            assertEquals("$pkg must not earn focus", 0, r.addedFocusedSec)
            assertTrue(r.effects.isEmpty())
            assertEquals(0, r.session.distractCount)
        }
    }

    @Test
    fun appsOnNeitherListStopTheTimerAndAreAskedAboutLater() {
        // The review's repro: a game and Chrome used to earn focus time.
        val game = "com.supercell.clashroyale"
        for (pkg in listOf(game, "com.android.chrome")) {
            assertEquals(AppCategory.UNLISTED, FocusEngine.classifyPackage(pkg, preset, null))
            val session = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))
            // Twice the grace period of a distraction (8 s): it may well be for the task.
            val soon = FocusEngine.evaluateTick(session, preset, settings, pkg, null, true, at(15_900L))
            assertEquals("$pkg must not earn focus", 0, soon.addedFocusedSec)
            assertTrue(soon.effects.isEmpty())
            val later = FocusEngine.evaluateTick(soon.session, preset, settings, pkg, null, true, at(16_000L))
            val said = later.effects.filterIsInstance<TickEffect.Say>().single().event as PetEvent.Astray
            assertTrue("the pet asks, it doesn't tell", said.asks)
        }

        // Back on an allowed app the timer moves again, split exactly at the switch.
        val start = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))
        val r = FocusEngine.evaluateTick(
            start, preset, settings, null, null, true, at(40_000L),
            changes = listOf(ForegroundChange(game, 0L), ForegroundChange(github, 30_000L))
        )
        assertEquals(10, r.addedFocusedSec)
    }

    @Test
    fun countOtherAppsSwitchBringsBackTheLenientRule() {
        val lenient = preset.copy(countOtherApps = true)
        val session = FocusEngine.startSession("Code", lenient.id, durationMin = 25, now = at(0L))
        val r = FocusEngine.evaluateTick(session, lenient, settings, "com.android.chrome", "Chrome", true, at(60_000L))
        assertEquals(60, r.addedFocusedSec)
        // Distractions and blocked apps still never count.
        assertFalse(FocusEngine.earnsCredit(AppCategory.DISTRACT, lenient))
        assertFalse(FocusEngine.earnsCredit(AppCategory.BLOCKED, lenient))
        assertTrue(FocusEngine.earnsCredit(AppCategory.NEUTRAL, lenient))
        assertFalse(FocusEngine.earnsCredit(AppCategory.NEUTRAL, preset))
        assertTrue(FocusEngine.earnsCredit(AppCategory.SELF, preset))
    }

    @Test
    fun whilePausedOnAnotherAppItOnlyWatchesForTheNextSwitch() {
        val paused = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))
            .copy(currentCategory = AppCategory.NEUTRAL, currentPkg = "com.android.chrome")
        // No time moves, so no minute/goal deadline: just the normal app check.
        assertEquals(FocusEngine.SHIELD_CHECK_MS, FocusEngine.nextWakeDelayMs(paused, preset, settings, 0L))
        val gentle = preset.copy(blockMode = BlockMode.GENTLE)
        assertEquals(FocusEngine.GENTLE_CHECK_MS, FocusEngine.nextWakeDelayMs(paused, gentle, settings, 0L))
    }

    @Test
    fun profileEntriesMatchWholePackageParts() {
        val p = preset.copy(
            allowApps = listOf("com.google.android.apps.docs", "obsidian"),
            distractApps = listOf("youtube"),
            blockApps = emptyList()
        )
        // Whole parts match: a parent package, a full name, or one segment.
        assertEquals(AppCategory.ALLOW, FocusEngine.classifyPackage("com.google.android.apps.docs.editors.sheets", p, null))
        assertEquals(AppCategory.ALLOW, FocusEngine.classifyPackage("md.obsidian", p, null))
        assertEquals(AppCategory.DISTRACT, FocusEngine.classifyPackage("com.google.android.youtube", p, null))
        assertEquals(AppCategory.DISTRACT, FocusEngine.classifyPackage("com.google.android.youtube.tv", p, null))
        // Text inside a part no longer matches.
        assertEquals(AppCategory.UNLISTED, FocusEngine.classifyPackage("com.example.youtubedownloader", p, null))
        assertEquals(AppCategory.UNLISTED, FocusEngine.classifyPackage("com.google.android.apps.docsviewer", p, null))
        assertEquals(AppCategory.UNLISTED, FocusEngine.classifyPackage("com.obsidianentertainment.game", p, null))
    }

    // --- The day the minutes belong to ---

    @Test
    fun minutesGoToTheDayTheyWereWorkedIn() {
        val midnight = LocalDate.of(2027, 1, 19).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        fun point(sec: Int) = TimePoint(midnight + sec * 1_000L, 1_000_000L + sec * 1_000L)
        val monday = "2027-01-18"
        val tuesday = "2027-01-19"

        // 40 s before midnight at work, YouTube from 10 s before to 20 s after, then work again.
        val start = FocusEngine.startSession("Code", preset.id, durationMin = 1, now = point(-40))
        val r = FocusEngine.evaluateTick(
            start, preset, settings, null, null, true, point(30),
            changes = listOf(ForegroundChange(youtube, midnight - 10_000L), ForegroundChange(github, midnight + 20_000L))
        )
        assertEquals(mapOf(monday to 30, tuesday to 10), r.addedByDay)
        assertEquals(40, r.addedFocusedSec)

        // What goes past the goal is nobody's.
        val done = FocusEngine.evaluateTick(r.session, preset, settings, null, null, true, point(90))
        assertEquals(mapOf(tuesday to 20), done.addedByDay)
        assertEquals(mapOf(monday to 30, tuesday to 30), done.session.focusedByDay)
        assertEquals(60, done.session.completedSummary!!.focusedSec)
    }

    @Test
    fun aSecondUnderWayAtMidnightIsCountedOnce() {
        val midnight = LocalDate.of(2027, 1, 19).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val start = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = TimePoint(midnight - 1_500L, 0L))
        val r = FocusEngine.evaluateTick(start, preset, settings, null, null, true, TimePoint(midnight + 1_500L, 3_000L))
        assertEquals(mapOf("2027-01-18" to 1, "2027-01-19" to 2), r.addedByDay)
    }

    // --- A pause without an end ---

    @Test
    fun aPauseWithoutAnEndAsksForNoAlarmAndABreakDoes() {
        // Review P0: the end of an open pause is Long.MAX_VALUE, and Android was asked for an alarm then.
        val session = FocusEngine.startSession("Read", preset.id, durationMin = 25, now = at(0L))
        assertEquals(null, FocusEngine.breakAlarmAt(session, 1_000L))
        val paused = FocusEngine.startBreak(session, now = at(5_000L), breakMinutes = null)
        assertTrue(paused.isPaused && paused.isOnBreak(1_000_000_000L))
        assertEquals(null, FocusEngine.breakAlarmAt(paused, 5_000L))

        val onBreak = FocusEngine.startBreak(session, now = at(5_000L), breakMinutes = 5)
        assertEquals(305_000L, FocusEngine.breakAlarmAt(onBreak, 5_000L))
        assertEquals("already over", null, FocusEngine.breakAlarmAt(onBreak, 305_000L))
        assertEquals("the session ended", null, FocusEngine.breakAlarmAt(onBreak.copy(active = false), 5_000L))
    }

    @Test
    fun aForgottenPauseIsAskedAboutOnceAfterFifteenMinutes() {
        val minute = 60_000L
        val start = FocusEngine.startSession("Read", preset.id, durationMin = 25, now = at(0L))
        val paused = FocusEngine.startBreak(start, now = at(0L), breakMinutes = null)
        assertEquals(15 * minute, FocusEngine.nextWakeDelayMs(paused, preset, settings, 0L))
        // Looked at every minute, as when the screen goes on and off.
        var s = paused
        val said = mutableListOf<Pair<Long, PetEvent>>()
        for (m in 1L..40L) {
            val r = FocusEngine.evaluateTick(s, preset, settings, null, null, true, at(m * minute))
            r.effects.forEach { said += m to (it as TickEffect.Say).event }
            assertEquals(0, r.addedFocusedSec)
            s = r.session
        }
        assertEquals(listOf(15L to PetEvent.PauseReminder(15)), said)
        // After that nothing is due: only the person can move things on.
        assertEquals(FocusEngine.NO_DEADLINE, FocusEngine.nextWakeDelayMs(s, preset, settings, 40 * minute))
        assertFalse(FocusEngine.endBreak(s, preset, settings, at(41 * minute)).session.isOnBreak(41 * minute))
    }

    @Test
    fun atTheLockScreenOnlyTheEndOfABreakIsWorthWaking() {
        val start = FocusEngine.startSession("Read", preset.id, durationMin = 25, now = at(0L))
        // Each of these is due at once with the phone unlocked, and would be "in a second" for as long as it is locked.
        val forgotten = FocusEngine.startBreak(start, now = at(0L), breakMinutes = null)
        val overdue = start.copy(focusedSec = 1_499, focusCarryMs = 990)
        val away = start.copy(currentPkg = "com.google.android.youtube", currentCategory = AppCategory.DISTRACT)
        for (s in listOf(forgotten, overdue, away)) {
            val now = 16 * 60_000L
            assertTrue(FocusEngine.nextWakeDelayMs(s, preset, settings, now) <= FocusEngine.OFF_TASK_CHECK_MS)
            assertEquals(FocusEngine.LOCKED_CHECK_MS, FocusEngine.nextWakeDelayMs(s, preset, settings, now, locked = true))
        }
        val onBreak = FocusEngine.startBreak(start, now = at(0L), breakMinutes = 5)
        assertEquals(290_000L, FocusEngine.nextWakeDelayMs(onBreak, preset, settings, 10_000L, locked = true))
        val asked = forgotten.copy(pauseReminded = true)
        assertEquals(FocusEngine.NO_DEADLINE, FocusEngine.nextWakeDelayMs(asked, preset, settings, 20 * 60_000L, locked = true))
    }

    // --- What the person answers ---

    @Test
    fun forTheTaskCountsAsWorkUntilTheEndAndTakesBackTheDistraction() {
        val start = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))
        val nudged = FocusEngine.evaluateTick(start, preset, settings, youtube, "YouTube", true, at(10_000L)).session
        assertEquals(1, nudged.distractCount)

        val allowed = FocusEngine.allowForSession(nudged, youtube)
        assertEquals("it wasn't a distraction after all", 0, allowed.distractCount)
        val later = FocusEngine.evaluateTick(allowed, preset, settings, null, null, true, at(40_000L))
        assertEquals(30, later.addedFocusedSec)
        assertTrue(later.effects.none { it is TickEffect.Say && it.event is PetEvent.Astray })

        // Unlike "just this once" it lasts: leaving and coming back is still work.
        val back = FocusEngine.evaluateTick(
            later.session, preset, settings, null, null, true, at(60_000L),
            changes = listOf(ForegroundChange(github, 45_000L), ForegroundChange(youtube, 50_000L))
        )
        assertEquals(20, back.addedFocusedSec)
    }

    @Test
    fun forTheTaskNeverOpensAnAppWithALock() {
        // Review P2: that answer did nothing in a blocked app. It isn't offered there now, and a lock
        // is a promise to oneself, so the engine doesn't let it through either.
        val session = FocusEngine.allowForSession(
            FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L)), tiktok
        )
        assertEquals(AppCategory.BLOCKED, FocusEngine.classifyPackage(tiktok, preset, null, session.sessionAllowed))
        assertEquals(AppCategory.ALLOW, FocusEngine.classifyPackage(tiktok, preset, tiktok, session.sessionAllowed))
    }

    // --- One thing at a time ---

    @Test
    fun aMilestoneReachedDuringADetourWaitsUntilTheUserIsBack() {
        // Found on the emulator: "halfway there!" over YouTube.
        val start = FocusEngine.startSession("Code", preset.id, durationMin = 2, now = at(0L))
        // 35 s of work (over 25 %), then YouTube.
        val away = FocusEngine.evaluateTick(
            start, preset, settings, null, null, true, at(40_000L), changes = listOf(ForegroundChange(youtube, 35_000L))
        )
        assertEquals(35, away.session.focusedSec)
        assertTrue(away.effects.isEmpty())
        val nudged = FocusEngine.evaluateTick(away.session, preset, settings, null, null, true, at(45_000L))
        assertTrue(nudged.effects.first() is TickEffect.Say)
        // Back: first the welcome, and the milestone the next time.
        val back = FocusEngine.evaluateTick(
            nudged.session, preset, settings, null, null, true, at(48_000L), changes = listOf(ForegroundChange(github, 47_000L))
        )
        assertTrue((back.effects.single() as TickEffect.Say).event is PetEvent.Back)
        val next = FocusEngine.evaluateTick(back.session, preset, settings, null, null, true, at(50_000L))
        assertEquals(25, ((next.effects.single() as TickEffect.Say).event as PetEvent.Milestone).percent)
    }

    @Test
    fun theStoryOfTheSessionAddsUpToTheTimeItTook() {
        var s = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))
        s = FocusEngine.evaluateTick(
            s, preset, settings, null, null, true, at(60_000L),
            changes = listOf(ForegroundChange(youtube, 30_000L), ForegroundChange(github, 50_000L))
        ).session
        s = FocusEngine.beginBreak(s, preset, settings, at(60_000L)).session
        val summary = FocusEngine.stopSession(s, preset, settings, at(90_000L)).session.completedSummary!!
        assertEquals(
            listOf(StretchKind.FOCUS to 30_000L, StretchKind.OFF to 20_000L, StretchKind.FOCUS to 10_000L, StretchKind.AWAY to 30_000L),
            summary.timeline.map { it.kind to it.ms }
        )
        assertEquals(40, summary.focusedSec)
        // Stopped before its time: it isn't asked whether it is finished.
        assertEquals(FinishAnswer.NONE, summary.answer)
    }
}
