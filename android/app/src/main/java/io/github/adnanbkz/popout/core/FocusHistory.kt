package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.PersistedState
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.min

/** The days behind the diary: how they are added up, how long they are kept and how they go. */
object FocusHistory {

    private fun dayOf(ms: Long, zoneId: ZoneId): LocalDate = Instant.ofEpochMilli(ms).atZone(zoneId).toLocalDate()

    fun dateKeyFor(nowMs: Long, zoneId: ZoneId = ZoneId.systemDefault()): String = dayOf(nowMs, zoneId).toString()

    /** Splits the [ms] that began at [startMs] at every local midnight: how much each day has. */
    fun splitAcrossDays(startMs: Long, ms: Long, zoneId: ZoneId = ZoneId.systemDefault()): List<Pair<String, Long>> {
        val parts = mutableListOf<Pair<String, Long>>()
        val end = startMs + ms
        var at = startMs
        while (at < end) {
            val day = dayOf(at, zoneId)
            val midnight = day.plusDays(1).atStartOfDay(zoneId).toInstant().toEpochMilli()
            val until = min(end, midnight)
            parts += day.toString() to until - at
            at = until
        }
        return parts
    }

    /** Days of focus history kept on the phone, today included. Older days are deleted. */
    const val HISTORY_DAYS = 90

    /**
     * Drops days older than [HISTORY_DAYS] (and unreadable keys). The history includes which
     * distracting apps were opened each day, so it shouldn't grow forever. Returns the same map
     * when nothing is dropped, so callers can tell whether to save.
     */
    fun pruneStats(stats: Map<String, DailyStat>, today: LocalDate): Map<String, DailyStat> {
        val oldest = oldestDay(today)
        val kept = stats.filterKeys { key ->
            val date = runCatching { LocalDate.parse(key) }.getOrNull()
            date != null && !date.isBefore(oldest)
        }
        return if (kept.size == stats.size) stats else kept
    }

    private fun oldestDay(today: LocalDate): LocalDate = today.minusDays((HISTORY_DAYS - 1).toLong())

    /**
     * Everything that was kept long enough goes at once: old days, tasks finished over a week ago
     * and the last summary, which lasts as long as the diary. Returns the same object when nothing
     * goes, so callers can tell whether to save.
     */
    fun withoutExpired(
        state: PersistedState,
        today: LocalDate,
        nowMs: Long,
        zoneId: ZoneId = ZoneId.systemDefault()
    ): PersistedState {
        val stats = pruneStats(state.stats, today)
        val tasks = DayTasks.withoutExpired(state.tasks, nowMs)
        val summary = state.lastSessionSummary?.takeIf { dayOf(it.completedAtMs, zoneId) >= oldestDay(today) }
        if (stats === state.stats && tasks.size == state.tasks.size && summary === state.lastSessionSummary) return state
        return state.copy(stats = stats, tasks = tasks, lastSessionSummary = summary)
    }

    /** "Delete my diary": days, distractions, finished tasks and the last summary go; what is
     * still to do and everything else stays. */
    fun withoutHistory(state: PersistedState): PersistedState =
        state.copy(stats = emptyMap(), lastSessionSummary = null, tasks = DayTasks.forgetPast(state.tasks))

    fun addFocusToStats(
        stats: Map<String, DailyStat>,
        dateKey: String,
        addedSec: Int
    ): Map<String, DailyStat> {
        if (addedSec <= 0) return stats
        val cur = stats[dateKey] ?: DailyStat(dateKey = dateKey)
        return stats + (dateKey to cur.copy(focusedSec = cur.focusedSec + addedSec))
    }

    fun recordSessionCompleted(
        stats: Map<String, DailyStat>,
        dateKey: String
    ): Map<String, DailyStat> {
        val cur = stats[dateKey] ?: DailyStat(dateKey = dateKey)
        return stats + (dateKey to cur.copy(sessionsCompleted = cur.sessionsCompleted + 1))
    }

    fun recordDistraction(
        stats: Map<String, DailyStat>,
        dateKey: String,
        appLabel: String
    ): Map<String, DailyStat> {
        val cur = stats[dateKey] ?: DailyStat(dateKey = dateKey)
        val count = (cur.distractions[appLabel] ?: 0) + 1
        return stats + (dateKey to cur.copy(distractions = cur.distractions + (appLabel to count)))
    }

    /** The person said that app was for the task, so that visit wasn't a distraction. */
    fun forgetDistraction(
        stats: Map<String, DailyStat>,
        dateKey: String,
        appLabel: String
    ): Map<String, DailyStat> {
        val cur = stats[dateKey] ?: return stats
        val left = (cur.distractions[appLabel] ?: return stats) - 1
        val rest = if (left > 0) cur.distractions + (appLabel to left) else cur.distractions - appLabel
        return stats + (dateKey to cur.copy(distractions = rest))
    }

    fun recordBlock(
        stats: Map<String, DailyStat>,
        dateKey: String
    ): Map<String, DailyStat> {
        val cur = stats[dateKey] ?: DailyStat(dateKey = dateKey)
        return stats + (dateKey to cur.copy(blocks = cur.blocks + 1))
    }
}
