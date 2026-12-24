package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Preset

/**
 * What the big clock shows between two checks of the engine. It only runs ahead of what is already
 * counted while the time really counts, and never by more than a check may take to come.
 */
object SessionClock {

    fun focusedMs(session: FocusSession, preset: Preset, nowElapsedMs: Long, idlePauseSec: Int): Long {
        val counted = session.focusedSec * 1_000L + session.focusCarryMs
        if (!runs(session, preset, nowElapsedMs)) return counted
        val sinceCheck = (nowElapsedMs - session.lastTickElapsedMs).coerceIn(0L, idlePauseSec * 1_000L)
        return (counted + sinceCheck).coerceAtMost(session.durationSec * 1_000L)
    }

    fun leftSec(session: FocusSession, preset: Preset, nowElapsedMs: Long, idlePauseSec: Int): Int =
        ((session.durationSec * 1_000L - focusedMs(session, preset, nowElapsedMs, idlePauseSec) + 999) / 1_000).toInt()

    /** Seconds until a break ends; null when there is no break, or it has no end. */
    fun breakLeftSec(session: FocusSession, nowElapsedMs: Long): Int? =
        if (session.isPaused || !session.isOnBreak(nowElapsedMs)) null
        else ((session.breakUntilElapsedMs - nowElapsedMs + 999) / 1_000).toInt()

    /** The number on the screen changes with time: the focus, or the end of a break getting closer. */
    fun moves(session: FocusSession, preset: Preset, nowElapsedMs: Long): Boolean =
        runs(session, preset, nowElapsedMs) || breakLeftSec(session, nowElapsedMs) != null

    private fun runs(session: FocusSession, preset: Preset, nowElapsedMs: Long): Boolean =
        session.active && !session.isOnBreak(nowElapsedMs) && !SessionHonesty.clockStopped(session, preset, nowElapsedMs)

    /** Up to the next whole second counted from [anchorMs], so the clock never skips one. */
    fun msToNextSecond(anchorMs: Long, nowMs: Long): Long = 1_000L - Math.floorMod(nowMs - anchorMs, 1_000L)
}
