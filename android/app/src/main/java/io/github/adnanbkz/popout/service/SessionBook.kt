package io.github.adnanbkz.popout.service

import io.github.adnanbkz.popout.core.DayTasks
import io.github.adnanbkz.popout.core.FocusHistory
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.core.TickResult
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.model.PersistedState
import java.time.LocalDate

/** Writes what a check found into what is kept: the diary, the task's own time and the last summary. */
internal object SessionBook {

    fun enter(state: PersistedState, result: TickResult, now: TimePoint): PersistedState {
        val ended = !result.session.active
        if (result.addedByDay.isEmpty() && result.effects.isEmpty() && !ended) return state
        val summary = result.session.completedSummary.takeIf { ended }
        val taskId = summary?.taskId
        val day = FocusHistory.dateKeyFor(now.wallMs)
        return state.copy(
            stats = diary(state, result, day),
            lastSessionSummary = summary ?: state.lastSessionSummary,
            tasks = if (summary == null || taskId == null) {
                state.tasks
            } else {
                val todayMs = (result.session.focusedByDay[day] ?: 0) * 1_000L
                DayTasks.credit(state.tasks, taskId, summary.focusedSec * 1_000L, summary.presetId, summary.goalSec / 60, day, todayMs)
            }
        )
    }

    private fun diary(state: PersistedState, result: TickResult, day: String) = result.effects.fold(
        // A new day: drop days that fell out of the kept history (checked once a day, not every tick).
        if (state.stats.containsKey(day)) state.stats else FocusHistory.pruneStats(state.stats, LocalDate.parse(day))
    ) { stats, effect ->
        when (effect) {
            is TickEffect.RecordDistraction -> FocusHistory.recordDistraction(stats, day, effect.appLabel)
            is TickEffect.RecordBlock -> FocusHistory.recordBlock(stats, day)
            is TickEffect.SessionCompleted -> FocusHistory.recordSessionCompleted(stats, day)
            is TickEffect.Say, is TickEffect.EnforceAppShield, is TickEffect.BreakOver -> stats
        }
    }.let { result.addedByDay.entries.fold(it) { stats, (day, sec) -> FocusHistory.addFocusToStats(stats, day, sec) } }
}
