package io.github.adnanbkz.popout.core.pets

import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.FocusSession

/** What the pet is up to while it has nothing to say: the clip it rests in. */
object PetPose {

    fun of(session: FocusSession, nowElapsedMs: Long): String = when {
        !session.active -> "idle"
        session.isOnBreak(nowElapsedMs) -> "sit"
        session.currentCategory == AppCategory.DISTRACT ||
            session.currentCategory == AppCategory.BLOCKED ||
            session.currentCategory == AppCategory.UNLISTED -> if (session.detour.nudges > 0) "upset" else "look"
        else -> "work"
    }
}
