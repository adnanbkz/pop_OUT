package io.github.adnanbkz.popout.core

/** What the session service does for a tick effect, on top of what the pet shows. */
enum class ServiceAction {
    /** Post it as a high-priority notification. */
    NOTIFY,

    /** Leave it in the shade, without a sound and without coming down over the app. */
    NOTIFY_QUIETLY,

    /** Bring pop_OUT to the front, over the app the user just opened. */
    BRING_TO_FRONT
}

/**
 * One rule: if the pet can't say it, a notification does. Pure, so it is unit-tested.
 *
 * - With pop_OUT in front the pet of the app says everything, so nothing else is needed.
 * - A nudge goes to a notification when the floating pet is turned off or can't be drawn.
 * - App Shield brings pop_OUT to the front. Android only lets an app in the background open a
 *   screen when it may draw over other apps; without that permission the launch is blocked
 *   silently, so a notification goes out instead. On a locked phone pop_OUT opens behind the lock
 *   screen, so it takes a notification too.
 * - The end of a break is said by the pet if the user can see it. On a break the phone is often
 *   lying around with the screen off or locked, and then it takes a notification.
 * - The end of a session always leaves a notification, for whoever looked away. While the pet is there to
 *   say it, that one is quiet: two at once would say the same words twice.
 */
object NudgeRouting {

    /** [screenOn] means on and unlocked, so that the pet can be seen. */
    fun actionsFor(
        effect: TickEffect,
        petEnabled: Boolean,
        canDrawOverlays: Boolean,
        screenOn: Boolean = true,
        appInFront: Boolean = false
    ): Set<ServiceAction> {
        val petIsSeen = screenOn && (appInFront || (petEnabled && canDrawOverlays))
        return when (effect) {
            is TickEffect.Say ->
                if (appInFront || (petEnabled && canDrawOverlays)) emptySet() else setOf(ServiceAction.NOTIFY)
            is TickEffect.EnforceAppShield ->
                buildSet {
                    if (canDrawOverlays) add(ServiceAction.BRING_TO_FRONT)
                    if (!canDrawOverlays || !screenOn) add(ServiceAction.NOTIFY)
                }
            is TickEffect.BreakOver -> if (petIsSeen) emptySet() else setOf(ServiceAction.NOTIFY)
            is TickEffect.SessionCompleted -> when {
                screenOn && appInFront -> emptySet()
                petIsSeen -> setOf(ServiceAction.NOTIFY_QUIETLY)
                else -> setOf(ServiceAction.NOTIFY)
            }
            else -> emptySet()
        }
    }
}
