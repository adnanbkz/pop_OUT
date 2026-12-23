package io.github.adnanbkz.popout.core

/** What the session service does for a tick effect, on top of what the floating pet shows. */
enum class ServiceAction {
    /** Post the nudge as a high-priority notification. */
    NOTIFY,

    /** Bring pop_OUT to the front, over the app the user just opened. */
    BRING_TO_FRONT
}

/**
 * One rule: if the pet can't say it, a notification does. Pure, so it is unit-tested.
 *
 * - A nudge goes to a notification when the pet is turned off or can't be drawn.
 * - App Shield brings pop_OUT to the front. Android only lets an app in the background open a
 *   screen when it may draw over other apps; without that permission the launch is blocked
 *   silently, so a notification goes out instead. On a locked phone pop_OUT opens behind the lock
 *   screen, so it takes a notification too.
 * - The end of a break is said by the pet if the user can see it. On a break the phone is often
 *   lying around with the screen off or locked, and then it takes a notification.
 * - The end of a session is always announced.
 */
object NudgeRouting {

    /** [screenOn] means on and unlocked, so that the pet can be seen. */
    fun actionsFor(
        effect: TickEffect,
        petEnabled: Boolean,
        canDrawOverlays: Boolean,
        screenOn: Boolean = true
    ): Set<ServiceAction> =
        when (effect) {
            is TickEffect.ShowOverlay ->
                if (petEnabled && canDrawOverlays) emptySet() else setOf(ServiceAction.NOTIFY)
            is TickEffect.EnforceAppShield ->
                buildSet {
                    if (canDrawOverlays) add(ServiceAction.BRING_TO_FRONT)
                    if (!canDrawOverlays || !screenOn) add(ServiceAction.NOTIFY)
                }
            is TickEffect.BreakOver ->
                if (petEnabled && canDrawOverlays && screenOn) emptySet() else setOf(ServiceAction.NOTIFY)
            is TickEffect.SessionCompleted -> setOf(ServiceAction.NOTIFY)
            else -> emptySet()
        }
}
