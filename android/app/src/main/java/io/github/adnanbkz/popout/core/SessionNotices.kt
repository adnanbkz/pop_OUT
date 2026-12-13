package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang

/** The buttons on the session notification. */
enum class NoticeAction {
    BREAK,
    RESUME,

    /** "End Session": the first tap only arms it (see [CONFIRM_END]). */
    END,

    /** "Tap again to end", shown for a few seconds after the first tap; this one ends it. */
    CONFIRM_END
}

/** What the ongoing session notification shows; built from the session alone so it is testable. */
data class SessionNotice(
    val remainingMin: Int,
    val progress: Int,
    val progressMax: Int,
    val onBreak: Boolean,
    /** When the break ends (wall clock), for Android's own countdown; null when not on a break. */
    val breakEndsAtWallMs: Long?,
    val actions: List<NoticeAction>,
    /** The End button was tapped once and now waits for a second tap. */
    val endArmed: Boolean = false
) {
    /** Changes only when something visible changes, so the notification is re-posted that rarely. */
    val key: String get() = "$remainingMin|$onBreak|$endArmed"
}

object SessionNotices {

    /** [endArmed]: the End button was tapped once, so it now asks for a second tap. */
    fun of(session: FocusSession, nowElapsedMs: Long, nowWallMs: Long, endArmed: Boolean = false): SessionNotice {
        val duration = session.durationSec.coerceAtLeast(1)
        val remainingSec = (session.durationSec - session.focusedSec).coerceAtLeast(0)
        val onBreak = session.isOnBreak(nowElapsedMs)
        return SessionNotice(
            remainingMin = (remainingSec + 59) / 60,
            progress = session.focusedSec.coerceIn(0, duration),
            progressMax = duration,
            onBreak = onBreak,
            // Break time is plain clock time, so Android can count it down by itself without the
            // app waking up. Focus time isn't (it pauses off task), so it is never shown that way.
            breakEndsAtWallMs = if (onBreak) nowWallMs + (session.breakUntilElapsedMs - nowElapsedMs) else null,
            actions = listOf(
                if (onBreak) NoticeAction.RESUME else NoticeAction.BREAK,
                if (endArmed) NoticeAction.CONFIRM_END else NoticeAction.END
            ),
            endArmed = endArmed
        )
    }

    /** The Quick Settings tile's second line: time left, "Break", or how to start. */
    fun tileSubtitle(session: FocusSession, nowElapsedMs: Long, lang: Lang): String = when {
        !session.active -> I18n.t(lang, "qs_tile_start")
        session.isOnBreak(nowElapsedMs) -> I18n.t(lang, "focus_on_break")
        else -> {
            val remainingSec = (session.durationSec - session.focusedSec).coerceAtLeast(0)
            "${(remainingSec + 59) / 60} ${I18n.t(lang, "focus_minutes")}"
        }
    }
}
