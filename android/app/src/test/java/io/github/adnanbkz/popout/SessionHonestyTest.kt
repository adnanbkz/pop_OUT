package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.SessionHonesty
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.Settings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SessionHonestyTest {

    private val now = TimePoint(0L, 0L)
    private val tracked = FocusEngine.startSession("Code", "code", 25, now, tracking = true)
    private val timerOnly = FocusEngine.startSession("Code", "code", 25, now, tracking = false)

    @Test
    fun startingWithoutUsageAccessMustBeADeliberateChoice() {
        assertTrue(SessionHonesty.mustAskBeforeStart(hasUsageAccess = false))
        assertFalse(SessionHonesty.mustAskBeforeStart(hasUsageAccess = true))
    }

    // The built-in Code profile blocks TikTok and Instagram.
    private val code = AppCatalog.defaultPresets().first { it.id == "code" }
    private fun code(mode: BlockMode) = code.copy(blockMode = mode)

    @Test
    fun shieldOnIsNeverShownWhenItCannotWork() {
        assertTrue(code.blockApps.isNotEmpty())
        // App Shield needs to see apps and to draw over them.
        assertTrue(SessionHonesty.shieldOn(tracked, code(BlockMode.SOFT_APP), canDrawOverlays = true, vpnActive = false))
        assertFalse(SessionHonesty.shieldOn(timerOnly, code(BlockMode.SOFT_APP), canDrawOverlays = true, vpnActive = false))
        assertFalse(SessionHonesty.shieldOn(tracked, code(BlockMode.SOFT_APP), canDrawOverlays = false, vpnActive = false))
        // Nudge mode never claims a shield.
        assertFalse(SessionHonesty.shieldOn(tracked, code(BlockMode.GENTLE), canDrawOverlays = true, vpnActive = false))
        // The network shield works on its own, even in a timer-only session.
        assertTrue(SessionHonesty.shieldOn(timerOnly, code(BlockMode.STRICT_SHIELD), canDrawOverlays = false, vpnActive = true))
    }

    @Test
    fun shieldOnIsNotShownDuringABreak() {
        // Seen on the phone: "Shield On" next to "Break", when nothing is blocked on a break.
        val full = code(BlockMode.STRICT_SHIELD)
        assertFalse(SessionHonesty.shieldOn(tracked, full, canDrawOverlays = true, vpnActive = true, onBreak = true))
        assertFalse(SessionHonesty.shieldOn(tracked, full, canDrawOverlays = true, vpnActive = false, onBreak = true))
        assertTrue(SessionHonesty.shieldOn(tracked, full, canDrawOverlays = true, vpnActive = false, onBreak = false))
    }

    @Test
    fun shieldOnIsNotShownWhenTheProfileBlocksNothing() {
        // The review's repro: a Code profile in App Shield mode with every blocked app removed
        // still showed the green "Shield On", though no app could ever be blocked.
        val nothingBlocked = code.copy(blockApps = emptyList(), blockIps = emptyList())
        for (mode in listOf(BlockMode.SOFT_APP, BlockMode.STRICT_SHIELD)) {
            assertFalse(
                "$mode with nothing to block",
                SessionHonesty.shieldOn(tracked, nothingBlocked.copy(blockMode = mode), canDrawOverlays = true, vpnActive = false)
            )
        }
        // Blank leftovers from editing are not apps either (the shield ignores them too).
        val blanks = code.copy(blockApps = listOf("", "  ", "."))
        assertFalse(SessionHonesty.shieldOn(tracked, blanks, canDrawOverlays = true, vpnActive = false))
        // Full Shield with only IPs: just the network shield blocks, so only its state counts.
        val ipsOnly = nothingBlocked.copy(blockMode = BlockMode.STRICT_SHIELD, blockIps = listOf("203.0.113.7"))
        assertFalse(SessionHonesty.shieldOn(tracked, ipsOnly, canDrawOverlays = true, vpnActive = false))
        assertTrue(SessionHonesty.shieldOn(tracked, ipsOnly, canDrawOverlays = true, vpnActive = true))
        // One real app is enough.
        val one = nothingBlocked.copy(blockApps = listOf("com.instagram.android"))
        assertTrue(SessionHonesty.shieldOn(tracked, one, canDrawOverlays = true, vpnActive = false))
    }

    @Test
    fun aSessionWithoutUsageAccessEndsFlaggedAsUnverified() {
        // The review's repro: 25 min with no Usage Access used to end as a normal, verified goal.
        val preset = AppCatalog.defaultPresets().first()
        var s = timerOnly
        var t = 0L
        // Checked once a minute, like the service does in timer-only mode.
        while (s.active) {
            t += 60_000L
            s = FocusEngine.evaluateTick(
                s, preset, Settings(), null, null, true, TimePoint(t, t), tracking = false
            ).session
        }
        val summary = s.completedSummary!!
        assertTrue(summary.reachedGoal)
        assertEquals(1500, summary.untrackedSec)
    }

    @Test
    fun aClockThatWaitsSaysSo() {
        // Found on the emulator: in an app outside the profile the time stood still without a word.
        for (category in listOf(AppCategory.UNLISTED, AppCategory.DISTRACT, AppCategory.BLOCKED, AppCategory.NEUTRAL)) {
            assertTrue("$category", SessionHonesty.clockStopped(tracked.copy(currentCategory = category), code, 1_000L))
        }
        for (category in listOf(AppCategory.ALLOW, AppCategory.SELF)) {
            assertFalse("$category", SessionHonesty.clockStopped(tracked.copy(currentCategory = category), code, 1_000L))
        }
        val away = tracked.copy(currentCategory = AppCategory.UNLISTED)
        // A break says it in its own words, and without Usage Access all the time counts.
        assertFalse(SessionHonesty.clockStopped(FocusEngine.startBreak(away, now), code, 1_000L))
        assertFalse(SessionHonesty.clockStopped(away.copy(tracking = false), code, 1_000L))
        assertFalse(SessionHonesty.clockStopped(away.copy(active = false), code, 1_000L))
        // Nor where the profile counts every app that isn't a distraction.
        val lenient = code.copy(countOtherApps = true)
        assertFalse(SessionHonesty.clockStopped(tracked.copy(currentCategory = AppCategory.NEUTRAL), lenient, 1_000L))
    }
}
