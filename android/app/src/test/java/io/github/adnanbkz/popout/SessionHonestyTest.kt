package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.SessionHonesty
import io.github.adnanbkz.popout.core.TimePoint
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

    @Test
    fun shieldOnIsNeverShownWhenItCannotWork() {
        // App Shield needs to see apps and to draw over them.
        assertTrue(SessionHonesty.shieldOn(tracked, BlockMode.SOFT_APP, canDrawOverlays = true, vpnActive = false))
        assertFalse(SessionHonesty.shieldOn(timerOnly, BlockMode.SOFT_APP, canDrawOverlays = true, vpnActive = false))
        assertFalse(SessionHonesty.shieldOn(tracked, BlockMode.SOFT_APP, canDrawOverlays = false, vpnActive = false))
        // Nudge mode never claims a shield.
        assertFalse(SessionHonesty.shieldOn(tracked, BlockMode.GENTLE, canDrawOverlays = true, vpnActive = false))
        // The network shield works on its own, even in a timer-only session.
        assertTrue(SessionHonesty.shieldOn(timerOnly, BlockMode.STRICT_SHIELD, canDrawOverlays = false, vpnActive = true))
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
                s, preset, Settings(), "Pip", null, null, true, TimePoint(t, t), tracking = false
            ).session
        }
        val summary = s.completedSummary!!
        assertTrue(summary.reachedGoal)
        assertEquals(1500, summary.untrackedSec)
    }
}
