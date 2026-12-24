package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Preset

/**
 * What the app may honestly claim about a session. Kept pure so the rules are unit-tested.
 */
object SessionHonesty {

    /**
     * Without Usage Access pop_OUT can't see which app is open, so it can't keep the timer to
     * allowed apps or nudge. Starting then has to be a deliberate choice of a plain timer.
     */
    fun mustAskBeforeStart(hasUsageAccess: Boolean): Boolean = !hasUsageAccess

    /**
     * "Shield On" only when something really blocks: the network shield is up, or App Shield has
     * apps to block in [preset], can see the app in front (tracking) and can show itself over it
     * (overlay permission). A profile whose block list is empty blocks nothing, so no shield.
     * Nothing is blocked during a break either.
     */
    fun shieldOn(
        session: FocusSession,
        preset: Preset,
        canDrawOverlays: Boolean,
        vpnActive: Boolean,
        onBreak: Boolean = false
    ): Boolean = !onBreak &&
        (vpnActive || (session.tracking && FocusEngine.blocksAnyApp(preset) && canDrawOverlays))

    /**
     * The clock waits while the person is somewhere that isn't work: every place that shows the time
     * says so, or a number that doesn't move looks broken. A break says it in its own words.
     */
    fun clockStopped(session: FocusSession, preset: Preset, nowElapsedMs: Long): Boolean =
        session.active && session.tracking && !session.isOnBreak(nowElapsedMs) &&
            !FocusEngine.earnsCredit(session.currentCategory, preset)
}
