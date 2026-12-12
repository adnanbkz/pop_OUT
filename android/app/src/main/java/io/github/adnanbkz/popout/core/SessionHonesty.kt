package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.FocusSession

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
     * "Shield On" only when something really blocks: the network shield is up, or App Shield can
     * both see the app in front (tracking) and show itself over it (overlay permission).
     */
    fun shieldOn(
        session: FocusSession,
        blockMode: BlockMode,
        canDrawOverlays: Boolean,
        vpnActive: Boolean
    ): Boolean = vpnActive || (session.tracking && blockMode != BlockMode.GENTLE && canDrawOverlays)
}
