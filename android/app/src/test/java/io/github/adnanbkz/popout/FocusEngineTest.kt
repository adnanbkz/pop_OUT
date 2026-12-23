package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.ForegroundChange
import io.github.adnanbkz.popout.core.ShieldValidator
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.Settings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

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
        val r1 = FocusEngine.evaluateTick(session, preset, settings, "Pip", github, "GitHub", true, at(36_000L))
        session = r1.session
        assertEquals(35, session.focusedSec)
        assertEquals(25, session.lastMilestone)
        assertTrue(r1.effects.any { it is TickEffect.ShowOverlay })

        // Advance remaining 85s to complete 120s goal
        val r2 = FocusEngine.evaluateTick(session, preset, settings, "Pip", github, "GitHub", true, at(121_000L))
        assertFalse(r2.session.active)
        assertTrue(r2.session.completed)
        assertEquals(120, r2.session.focusedSec)
        assertTrue(r2.effects.any { it is TickEffect.SessionCompleted })
    }

    @Test
    fun screenOffAndSleepGapsNeverInflateFocus() {
        val session = FocusEngine.startSession("Study", preset.id, durationMin = 25, now = at(10_000L))
        // Screen locked for 30s
        val locked = FocusEngine.evaluateTick(session, preset, settings, "Pip", github, "GitHub", false, at(40_000L))
        assertEquals(0, locked.session.focusedSec)
        assertEquals(0, locked.addedFocusedSec)
        assertTrue(locked.effects.isEmpty())

        // Device slept for 10 minutes (> idlePauseSec = 120s)
        val slept = FocusEngine.evaluateTick(locked.session, preset, settings, "Pip", github, "GitHub", true, at(640_000L))
        assertEquals(0, slept.session.focusedSec)
        assertEquals(0, slept.addedFocusedSec)
    }

    @Test
    fun distractionRespectsGraceDelayAndWelcomesBack() {
        var session = FocusEngine.startSession("Deep Work", preset.id, durationMin = 25, now = at(0L))
        // Enter YouTube at t=1s (within 8s grace -> no nudge yet)
        val t1 = FocusEngine.evaluateTick(session, preset, settings, "Pip", youtube, "YouTube", true, at(1_000L))
        session = t1.session
        assertTrue(t1.effects.isEmpty())
        assertEquals(AppCategory.DISTRACT, session.currentCategory)

        // Stay on YouTube past 8s grace (t=10s) -> gentle nudge fires
        val t2 = FocusEngine.evaluateTick(session, preset, settings, "Pip", youtube, "YouTube", true, at(10_000L))
        session = t2.session
        assertEquals(1, session.distractCount)
        assertTrue(t2.effects.any { it is TickEffect.ShowOverlay })
        assertTrue(t2.effects.any { it is TickEffect.RecordDistraction })

        // Return to GitHub -> welcome back overlay & focus resumes
        val t3 = FocusEngine.evaluateTick(session, preset, settings, "Pip", github, "GitHub", true, at(15_000L))
        assertTrue(t3.effects.any { it is TickEffect.ShowOverlay })
        assertEquals(5, t3.session.focusedSec)
    }

    @Test
    fun blockedAppEnforcesShieldAndProtectsSystemPackages() {
        var session = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))

        // Protected Android Settings is NEVER blocked even if present in preset.blockApps
        assertEquals(AppCategory.NEUTRAL, FocusEngine.classifyPackage("com.android.settings", preset, null))
        assertEquals(AppCategory.SELF, FocusEngine.classifyPackage(ShieldValidator.SELF_PACKAGE, preset, null))

        // TikTok IS blocked
        val blocked = FocusEngine.evaluateTick(session, preset, settings, "Pip", tiktok, "TikTok", true, at(2_000L))
        session = blocked.session
        assertEquals(1, session.blockedCount)
        assertTrue(blocked.effects.any { it is TickEffect.EnforceAppShield })

        // Allow once permits TikTok until user switches away
        session = FocusEngine.allowOnce(session, tiktok)
        val allowed = FocusEngine.evaluateTick(session, preset, settings, "Pip", tiktok, "TikTok", true, at(6_000L))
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
            session, preset, settings, "Pip", null, null, true, at(5_000L),
            changes = listOf(ForegroundChange(launcher, 1_000L), ForegroundChange(tiktok, 3_000L))
        )
        assertFalse(inTikTok.effects.any { it is TickEffect.EnforceAppShield })
        assertEquals(AppCategory.ALLOW, inTikTok.session.currentCategory)
        assertEquals(tiktok, inTikTok.session.allowOncePkg)

        // Leaving TikTok uses it up: back in TikTok later, App Shield steps in again.
        val again = FocusEngine.evaluateTick(
            inTikTok.session, preset, settings, "Pip", null, null, true, at(10_000L),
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
            granted, preset, settings, "Pip", null, null, true, at(300_000L),
            changes = listOf(ForegroundChange(tiktok, 10_000L))
        )
        assertEquals(tiktok, inTikTok.session.allowOncePkg)
        assertEquals(AppCategory.ALLOW, inTikTok.session.currentCategory)

        // Elsewhere after a gap: pop_OUT can't tell whether TikTok was used, so the permission goes.
        val elsewhere = FocusEngine.evaluateTick(
            granted, preset, settings, "Pip", null, null, true, at(300_000L),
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
                granted, preset, settings, "Pip", null, null, true, at(nowMs), tracking = false
            )
            assertEquals(null, blind.session.allowOncePkg)
        }
    }

    @Test
    fun breakSuppressesNudgesAndFocusBanking() {
        var session = FocusEngine.startSession("Read", preset.id, durationMin = 25, now = at(0L))
        session = FocusEngine.startBreak(session, now = at(5_000L), breakMinutes = 5)
        val r = FocusEngine.evaluateTick(session, preset, settings, "Pip", tiktok, "TikTok", true, at(20_000L))
        assertEquals(0, r.addedFocusedSec)
        assertTrue(r.effects.isEmpty())
    }

    @Test
    fun computesSevenDayInsightsAndStreak() {
        val today = LocalDate.of(2026, 6, 10)
        val stats = mapOf(
            today.toString() to DailyStat(today.toString(), focusedSec = 1500, sessionsCompleted = 1, distractions = mapOf("YouTube" to 3), blocks = 2),
            today.minusDays(1).toString() to DailyStat(today.minusDays(1).toString(), focusedSec = 1800, sessionsCompleted = 2, distractions = mapOf("YouTube" to 2, "Instagram" to 1), blocks = 1),
            today.minusDays(2).toString() to DailyStat(today.minusDays(2).toString(), focusedSec = 900, sessionsCompleted = 1)
        )
        val insights = FocusEngine.computeInsights(stats, today)
        assertEquals(3, insights.streakDays)
        assertEquals(1500, insights.todayFocusedSec)
        assertEquals(4200, insights.weekFocusedSec)
        assertEquals(3, insights.weekBlocks)
        assertEquals(7, insights.bars.size)
        assertEquals("YouTube" to 5, insights.topDistractions.first())
    }

    @Test
    fun insightsRollOverAtMidnight() {
        val day1 = LocalDate.of(2026, 6, 10)
        val stats = mapOf(day1.toString() to DailyStat(day1.toString(), focusedSec = 1500, sessionsCompleted = 1))
        val before = FocusEngine.computeInsights(stats, day1)
        assertEquals(1500, before.todayFocusedSec)

        // Same stats, next day: "Today" is empty, yesterday's bar keeps its time, the streak survives.
        val after = FocusEngine.computeInsights(stats, day1.plusDays(1))
        assertEquals(0, after.todayFocusedSec)
        assertEquals(1500, after.bars[5].focusedSec)
        assertEquals(0, after.bars[6].focusedSec)
        assertEquals(1, after.streakDays)
        // Two days later the streak is broken.
        assertEquals(0, FocusEngine.computeInsights(stats, day1.plusDays(2)).streakDays)
    }

    @Test
    fun pillShowsWholeMinutesThatChangeExactlyWhenTheSchedulerWakes() {
        assertEquals("25 min", FocusEngine.formatPillMinutes(1500, "min"))
        assertEquals("25 min", FocusEngine.formatPillMinutes(1441, "min"))
        assertEquals("24 min", FocusEngine.formatPillMinutes(1440, "min"))
        assertEquals("1 min", FocusEngine.formatPillMinutes(1, "min"))
        assertEquals("0 min", FocusEngine.formatPillMinutes(0, "min"))
        // A timer-only session at 25:00 wakes after 60 s, right when the pill turns to 24.
        val s = FocusEngine.startSession("Read", preset.id, durationMin = 25, now = at(0L), tracking = false)
        assertEquals(60_000L, FocusEngine.nextWakeDelayMs(s, preset, settings, 0L))
    }

    // --- Exact banking (AND-06) ---

    @Test
    fun stopBanksTheSecondsSinceTheLastCheck() {
        var session = FocusEngine.startSession("Ship", preset.id, durationMin = 25, now = at(0L))
        session = FocusEngine.evaluateTick(session, preset, settings, "Pip", github, "GitHub", true, at(30_000L)).session
        assertEquals(30, session.focusedSec)

        // Stop 29 s after the last check: those 29 s are on the summary, not thrown away.
        val stopped = FocusEngine.stopSession(session, preset, settings, "Pip", at(59_000L))
        assertFalse(stopped.session.active)
        assertEquals(59, stopped.session.completedSummary!!.focusedSec)
        assertFalse(stopped.session.completedSummary!!.reachedGoal)
        assertEquals(29, stopped.addedFocusedSec)
        assertTrue(stopped.effects.isEmpty())
    }

    @Test
    fun stopThatReachesTheGoalCountsAsCompleted() {
        var session = FocusEngine.startSession("Ship", preset.id, durationMin = 1, now = at(0L))
        session = FocusEngine.evaluateTick(session, preset, settings, "Pip", null, null, true, at(58_500L)).session
        assertEquals(58, session.focusedSec)
        assertEquals(500, session.focusCarryMs)

        val stopped = FocusEngine.stopSession(session, preset, settings, "Pip", at(60_000L))
        assertTrue(stopped.session.completedSummary!!.reachedGoal)
        assertEquals(60, stopped.session.focusedSec)
        assertTrue(stopped.effects.any { it is TickEffect.SessionCompleted })
    }

    @Test
    fun fractionsOfASecondAreCarriedNotDropped() {
        var session = FocusEngine.startSession("Ship", preset.id, durationMin = 25, now = at(0L))
        session = FocusEngine.evaluateTick(session, preset, settings, "Pip", null, null, true, at(1_500L)).session
        assertEquals(1, session.focusedSec)
        session = FocusEngine.evaluateTick(session, preset, settings, "Pip", null, null, true, at(3_000L)).session
        assertEquals(3, session.focusedSec)
        assertEquals(0, session.focusCarryMs)
    }

    @Test
    fun breakBanksTheTimeBeforeItAndNeverCreditsTheBreak() {
        val session = FocusEngine.startSession("Read", preset.id, durationMin = 25, now = at(0L))
        val onBreak = FocusEngine.beginBreak(session, preset, settings, "Pip", at(29_000L))
        assertEquals(29, onBreak.session.focusedSec)
        assertTrue(onBreak.session.isOnBreak(30_000L))

        // During the break nothing counts and nothing nudges, even on a blocked app.
        val during = FocusEngine.evaluateTick(onBreak.session, preset, settings, "Pip", tiktok, "TikTok", true, at(100_000L))
        assertEquals(29, during.session.focusedSec)
        assertTrue(during.effects.isEmpty())

        // The break ends at 329 s. A check at 340 s credits only the 11 s after it.
        val after = FocusEngine.evaluateTick(during.session, preset, settings, "Pip", github, "GitHub", true, at(340_000L))
        assertEquals(40, after.session.focusedSec)
    }

    @Test
    fun aLongIdlePauseSettingStillNeverCreditsTheBreak() {
        val relaxed = settings.copy(idlePauseSec = 300)
        var session = FocusEngine.startSession("Read", preset.id, durationMin = 25, now = at(0L))
        session = FocusEngine.beginBreak(session, preset, relaxed, "Pip", at(10_000L)).session
        // Woken 1 s after the 5-minute break ended.
        val r = FocusEngine.evaluateTick(session, preset, relaxed, "Pip", null, null, true, at(311_000L))
        assertEquals(11, r.session.focusedSec)
    }

    // --- Monotonic clock (AND-06) ---

    @Test
    fun changingThePhoneClockNeitherAddsNorRemovesTime() {
        val start = TimePoint(wallMs = 1_700_000_000_000L, elapsedMs = 50_000L)
        val session = FocusEngine.startSession("Ship", preset.id, durationMin = 25, now = start)

        // The user sets the clock back 10 minutes; 30 real seconds pass.
        val back = TimePoint(start.wallMs - 600_000L + 30_000L, start.elapsedMs + 30_000L)
        val r1 = FocusEngine.evaluateTick(session, preset, settings, "Pip", github, "GitHub", true, back)
        assertEquals(30, r1.session.focusedSec)

        // Then 25 minutes forward while only 5 real seconds pass: 5 s count, the session goes on.
        val forward = TimePoint(start.wallMs + 1_500_000L, start.elapsedMs + 35_000L)
        val r2 = FocusEngine.evaluateTick(r1.session, preset, settings, "Pip", github, "GitHub", true, forward)
        assertEquals(35, r2.session.focusedSec)
        assertTrue(r2.session.active)
    }

    // --- App switches inside one window (AND-13: checking less often stays accurate) ---

    @Test
    fun onlyTheAllowedPartsOfAWindowAreCredited() {
        val session = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))
        // pop_OUT 0-10 s, YouTube 10-20 s, GitHub 20-30 s, checked once at 30 s.
        val r = FocusEngine.evaluateTick(
            session, preset, settings, "Pip", null, null, true, at(30_000L),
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
            session, preset, settings, "Pip", null, null, true, at(12_000L),
            changes = listOf(ForegroundChange(youtube, 2_000L))
        )
        assertEquals(2, r.session.focusedSec)
        assertEquals(2_000L, r.session.offTaskSinceElapsedMs)
        // 10 s on YouTube is past the 8 s grace, so the pet speaks up now, not 8 s from now.
        assertTrue(r.effects.any { it is TickEffect.ShowOverlay })
        assertEquals(1, r.session.distractCount)
    }

    @Test
    fun aBlockedAppOpenedAndClosedBetweenChecksIsNeitherCreditedNorCountedAsBlocked() {
        val session = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))
        val r = FocusEngine.evaluateTick(
            session, preset, settings, "Pip", null, null, true, at(10_000L),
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
            session, preset, settings, "Pip", youtube, "YouTube", true, at(10_000L), tracking = false
        )
        session = r1.session
        assertEquals(10, session.focusedSec)
        assertEquals(10, session.untrackedSec)
        assertFalse(r1.effects.any { it is TickEffect.ShowOverlay && it.message.showActions })
        assertFalse(session.tracking)

        val done = FocusEngine.evaluateTick(session, preset, settings, "Pip", null, null, true, at(60_000L), tracking = false)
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
        val quick = FocusEngine.evaluateTick(restored, preset, settings, "Pip", null, null, true, now)
        assertEquals(130, quick.session.focusedSec)

        // Back 10 minutes later: longer than the idle pause, so none of the gap counts.
        val late = FocusEngine.evaluateTick(restored, preset, settings, "Pip", null, null, true, TimePoint(1_600_000L, 1_100_000L))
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
        val r = FocusEngine.evaluateTick(restored, preset, settings, "Pip", null, null, true, TimePoint(1_150_000L, 110_000L))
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
        val off = session.copy(currentCategory = AppCategory.DISTRACT, offTaskSinceElapsedMs = 0L)
        assertEquals(2_000L, FocusEngine.nextWakeDelayMs(off, preset, settings, 6_000L))

        // During a 5-minute break, sleeps straight to its end.
        val onBreak = FocusEngine.startBreak(session, now = at(5_000L), breakMinutes = 5)
        assertEquals(300_000L, FocusEngine.nextWakeDelayMs(onBreak, preset, settings, 5_000L))

        // At the shortest idle pause a timer-only check still comes well inside it, so a little
        // scheduling delay can never turn a normal minute into an uncredited "gap".
        val shortIdle = settings.copy(idlePauseSec = 60)
        val wait = FocusEngine.nextWakeDelayMs(timerOnly, preset, shortIdle, 0L)
        assertEquals(30_000L, wait)
        val late = FocusEngine.evaluateTick(timerOnly, preset, shortIdle, "Pip", null, null, true, at(wait + 500L), tracking = false)
        assertEquals(30, late.session.focusedSec)
        // A break still sleeps straight through to its end.
        assertEquals(300_000L, FocusEngine.nextWakeDelayMs(onBreak, preset, shortIdle, 5_000L))

        // Never a busy loop.
        val almostDone = session.copy(focusedSec = session.durationSec - 1, focusCarryMs = 999)
        assertTrue(FocusEngine.nextWakeDelayMs(almostDone, preset, settings, 0L) >= 500L)
    }

    @Test
    fun appsOutsideTheProfilePauseTheTimerWithoutANudge() {
        // The review's repro: a game, Chrome and the launcher all used to earn focus time.
        val game = "com.supercell.clashroyale"
        val chrome = "com.android.chrome"
        val launcher = "com.google.android.apps.nexuslauncher"
        for (pkg in listOf(game, chrome, launcher)) {
            assertEquals(AppCategory.NEUTRAL, FocusEngine.classifyPackage(pkg, preset, null))
            val session = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))
            val r = FocusEngine.evaluateTick(session, preset, settings, "Pip", pkg, null, true, at(60_000L))
            assertEquals("$pkg must not earn focus", 0, r.addedFocusedSec)
            // Paused, but never nagged: system screens, the launcher and other apps don't nudge.
            assertTrue(r.effects.isEmpty())
            assertEquals(0, r.session.distractCount)
        }

        // Back on an allowed app the timer moves again, split exactly at the switch.
        val start = FocusEngine.startSession("Code", preset.id, durationMin = 25, now = at(0L))
        val r = FocusEngine.evaluateTick(
            start, preset, settings, "Pip", null, null, true, at(40_000L),
            changes = listOf(ForegroundChange(game, 0L), ForegroundChange(github, 30_000L))
        )
        assertEquals(10, r.addedFocusedSec)
    }

    @Test
    fun countOtherAppsSwitchBringsBackTheLenientRule() {
        val lenient = preset.copy(countOtherApps = true)
        val session = FocusEngine.startSession("Code", lenient.id, durationMin = 25, now = at(0L))
        val r = FocusEngine.evaluateTick(session, lenient, settings, "Pip", "com.android.chrome", "Chrome", true, at(60_000L))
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
        assertEquals(AppCategory.NEUTRAL, FocusEngine.classifyPackage("com.example.youtubedownloader", p, null))
        assertEquals(AppCategory.NEUTRAL, FocusEngine.classifyPackage("com.google.android.apps.docsviewer", p, null))
        assertEquals(AppCategory.NEUTRAL, FocusEngine.classifyPackage("com.obsidianentertainment.game", p, null))
    }
}
