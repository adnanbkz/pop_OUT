package io.github.adnanbkz.popout.core

/**
 * Guards for the actions that can't be taken back. Pure, so the rules are unit-tested.
 */
object Confirmations {

    /** How long "End Session" must be held. Long enough to rule out a stray tap, short enough not to annoy. */
    const val HOLD_TO_END_MS = 800L

    /** How full the hold ring is after [heldMs] of pressing, from 0 to 1. */
    fun holdProgress(heldMs: Long): Float = (heldMs.toFloat() / HOLD_TO_END_MS).coerceIn(0f, 1f)

    /** A press only ends the session once it has been held the whole time. */
    fun holdConfirmed(heldMs: Long): Boolean = heldMs >= HOLD_TO_END_MS

    /**
     * A notification button can't be held, so its "End Session" takes two taps: the first turns
     * it into "Tap again to end" for this long, then it goes back.
     */
    const val NOTIFICATION_END_WINDOW_MS = 5_000L

    /**
     * "Restore Shield Now" also ends a running session, so then it asks first. With nothing
     * running it only clears a stuck VPN, which is harmless, so it acts at once.
     */
    fun restoreNeedsConfirm(sessionActive: Boolean): Boolean = sessionActive
}
