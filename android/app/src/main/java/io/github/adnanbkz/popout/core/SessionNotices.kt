package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.core.voice.Durations
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang

/** The buttons on the session notification. */
enum class NoticeAction {
    BREAK,
    RESUME,

    /** "I'm stopping": the first tap only arms it (see [CONFIRM_END]). */
    END,

    /** "Tap again to stop", shown for a few seconds after the first tap; this one ends it. */
    CONFIRM_END
}

/** What the ongoing session notification shows; built from the session alone so it is testable. */
data class SessionNotice(
    val remainingMin: Int,
    val progress: Int,
    val progressMax: Int,
    val onBreak: Boolean,
    /** When the break ends (wall clock), for Android's own countdown; null without a break that ends. */
    val breakEndsAtWallMs: Long?,
    val actions: List<NoticeAction>,
    /** The End button was tapped once and now waits for a second tap. */
    val endArmed: Boolean = false,
    /** Key of the text that says why the time isn't moving, or null while it is. */
    val waitingKey: String? = null
) {
    /** Changes only when something visible changes, so the notification is re-posted that rarely. */
    val key: String get() = "$remainingMin|$waitingKey|$endArmed"
}

object SessionNotices {

    /**
     * [endArmed]: the End button was tapped once, so it now asks for a second tap. [clockStopped]:
     * see [SessionHonesty.clockStopped].
     */
    fun of(
        session: FocusSession,
        nowElapsedMs: Long,
        nowWallMs: Long,
        endArmed: Boolean = false,
        clockStopped: Boolean = false
    ): SessionNotice {
        val duration = session.durationSec.coerceAtLeast(1)
        val onBreak = session.isOnBreak(nowElapsedMs)
        return SessionNotice(
            remainingMin = session.leftMin,
            progress = session.focusedSec.coerceIn(0, duration),
            progressMax = duration,
            onBreak = onBreak,
            // Break time is plain clock time, so Android can count it down by itself without the
            // app waking up. Focus time isn't (it pauses off task), so it is never shown that way.
            breakEndsAtWallMs = if (onBreak && !session.isPaused) nowWallMs + (session.breakUntilElapsedMs - nowElapsedMs) else null,
            actions = listOf(
                if (onBreak) NoticeAction.RESUME else NoticeAction.BREAK,
                if (endArmed) NoticeAction.CONFIRM_END else NoticeAction.END
            ),
            endArmed = endArmed,
            waitingKey = waitingKey(session, onBreak, clockStopped)
        )
    }

    private fun waitingKey(session: FocusSession, onBreak: Boolean, clockStopped: Boolean): String? = when {
        onBreak && session.isPaused -> "status_paused"
        onBreak -> "onBreak"
        clockStopped -> "clockStopped"
        else -> null
    }

    /** The Quick Settings tile's second line: time left, what it is waiting for, or how to start. */
    fun tileSubtitle(session: FocusSession, nowElapsedMs: Long, lang: Lang): String {
        if (!session.active) return I18n.t(lang, "tileStart")
        waitingKey(session, session.isOnBreak(nowElapsedMs), clockStopped = false)?.let { return I18n.t(lang, it) }
        return Durations.minutes(lang, session.leftMin)
    }
}
