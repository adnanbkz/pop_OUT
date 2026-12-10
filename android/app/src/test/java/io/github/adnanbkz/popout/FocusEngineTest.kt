package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.ShieldValidator
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.Settings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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

    @Test
    fun creditsFocusAndTriggersMilestonesAndCompletion() {
        var session = FocusEngine.startSession("Ship Android", preset.id, durationMin = 2, nowMs = 1_000L)
        // Advance 35s (> 25% of 120s)
        val r1 = FocusEngine.evaluateTick(
            session = session,
            preset = preset,
            settings = settings,
            petName = "Pip",
            foregroundPkg = "com.github.android",
            foregroundLabel = "GitHub",
            screenInteractive = true,
            nowMs = 36_000L
        )
        session = r1.session
        assertEquals(35, session.focusedSec)
        assertEquals(25, session.lastMilestone)
        assertTrue(r1.effects.any { it is TickEffect.ShowOverlay })

        // Advance remaining 85s to complete 120s goal
        val r2 = FocusEngine.evaluateTick(
            session = session,
            preset = preset,
            settings = settings,
            petName = "Pip",
            foregroundPkg = "com.github.android",
            foregroundLabel = "GitHub",
            screenInteractive = true,
            nowMs = 121_000L
        )
        assertFalse(r2.session.active)
        assertTrue(r2.session.completed)
        assertEquals(120, r2.session.focusedSec)
        assertTrue(r2.effects.any { it is TickEffect.SessionCompleted })
    }

    @Test
    fun screenOffAndSleepGapsNeverInflateFocus() {
        val session = FocusEngine.startSession("Study", preset.id, durationMin = 25, nowMs = 10_000L)
        // Screen locked for 30s
        val locked = FocusEngine.evaluateTick(
            session = session,
            preset = preset,
            settings = settings,
            petName = "Pip",
            foregroundPkg = "com.github.android",
            foregroundLabel = "GitHub",
            screenInteractive = false,
            nowMs = 40_000L
        )
        assertEquals(0, locked.session.focusedSec)
        assertEquals(0, locked.addedFocusedSec)
        assertTrue(locked.effects.isEmpty())

        // Device slept for 10 minutes (> idlePauseSec = 120s)
        val slept = FocusEngine.evaluateTick(
            session = locked.session,
            preset = preset,
            settings = settings,
            petName = "Pip",
            foregroundPkg = "com.github.android",
            foregroundLabel = "GitHub",
            screenInteractive = true,
            nowMs = 640_000L
        )
        assertEquals(0, slept.session.focusedSec)
        assertEquals(0, slept.addedFocusedSec)
    }

    @Test
    fun distractionRespectsGraceDelayAndWelcomesBack() {
        var session = FocusEngine.startSession("Deep Work", preset.id, durationMin = 25, nowMs = 0L)
        // Enter YouTube at t=1s (within 8s grace -> no nudge yet)
        val t1 = FocusEngine.evaluateTick(session, preset, settings, "Pip", "com.google.android.youtube", "YouTube", true, 1_000L)
        session = t1.session
        assertTrue(t1.effects.isEmpty())
        assertEquals(AppCategory.DISTRACT, session.currentCategory)

        // Stay on YouTube past 8s grace (t=10s) -> gentle nudge fires
        val t2 = FocusEngine.evaluateTick(session, preset, settings, "Pip", "com.google.android.youtube", "YouTube", true, 10_000L)
        session = t2.session
        assertEquals(1, session.distractCount)
        assertTrue(t2.effects.any { it is TickEffect.ShowOverlay })
        assertTrue(t2.effects.any { it is TickEffect.RecordDistraction })

        // Return to GitHub -> welcome back overlay & focus resumes
        val t3 = FocusEngine.evaluateTick(session, preset, settings, "Pip", "com.github.android", "GitHub", true, 15_000L)
        assertTrue(t3.effects.any { it is TickEffect.ShowOverlay })
        assertEquals(5, t3.session.focusedSec)
    }

    @Test
    fun blockedAppEnforcesShieldAndProtectsSystemPackages() {
        var session = FocusEngine.startSession("Code", preset.id, durationMin = 25, nowMs = 0L)

        // Protected Android Settings is NEVER blocked even if present in preset.blockApps
        assertEquals(
            AppCategory.NEUTRAL,
            FocusEngine.classifyPackage("com.android.settings", preset, null)
        )
        assertEquals(
            AppCategory.SELF,
            FocusEngine.classifyPackage(ShieldValidator.SELF_PACKAGE, preset, null)
        )

        // TikTok IS blocked
        val blocked = FocusEngine.evaluateTick(
            session, preset, settings, "Pip", "com.zhiliaoapp.musically", "TikTok", true, 2_000L
        )
        session = blocked.session
        assertEquals(1, session.blockedCount)
        assertTrue(blocked.effects.any { it is TickEffect.EnforceAppShield })

        // Allow once permits TikTok until user switches away
        session = FocusEngine.allowOnce(session, "com.zhiliaoapp.musically")
        val allowed = FocusEngine.evaluateTick(
            session, preset, settings, "Pip", "com.zhiliaoapp.musically", "TikTok", true, 6_000L
        )
        assertFalse(allowed.effects.any { it is TickEffect.EnforceAppShield })
        assertEquals(AppCategory.ALLOW, allowed.session.currentCategory)
    }

    @Test
    fun breakSuppressesNudgesAndFocusBanking() {
        var session = FocusEngine.startSession("Read", preset.id, durationMin = 25, nowMs = 0L)
        session = FocusEngine.startBreak(session, nowMs = 5_000L, breakMinutes = 5)
        val r = FocusEngine.evaluateTick(
            session, preset, settings, "Pip", "com.zhiliaoapp.musically", "TikTok", true, 20_000L
        )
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
    fun deadlineSchedulerSleepsThroughBreakAndWithoutUsageStats() {
        var session = FocusEngine.startSession("Deep Work", preset.id, durationMin = 25, nowMs = 1_000L)
        // Without UsageStats, never polls every second — wakes on milestone/idle cadence (>= 15s)
        val noUsageDelay = FocusEngine.nextWakeDelayMs(
            session = session,
            preset = preset,
            settings = settings,
            hasUsageStatsPermission = false,
            nowMs = 1_000L
        )
        assertTrue("Expected >= 15s deadline sleep without UsageStats, got $noUsageDelay", noUsageDelay >= 15_000L)

        // During a 5-minute break, sleeps straight to break end (~300s)
        session = FocusEngine.startBreak(session, nowMs = 5_000L, breakMinutes = 5)
        val breakDelay = FocusEngine.nextWakeDelayMs(
            session = session,
            preset = preset,
            settings = settings,
            hasUsageStatsPermission = true,
            nowMs = 5_000L
        )
        assertEquals(300_000L, breakDelay)
    }
}
