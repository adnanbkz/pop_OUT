package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.DailyStat
import java.time.DayOfWeek
import java.time.LocalDate
import kotlin.math.roundToInt

enum class DayWhen { PAST, TODAY, FUTURE }

data class DiaryDay(val date: LocalDate, val minutes: Int, val whenIs: DayWhen)

data class DiaryWeek(
    val days: List<DiaryDay>,
    val minutes: Int,
    /** What took the person away, most frequent first. */
    val detours: List<Pair<String, Int>>,
    /** There is something saved before this week. */
    val older: Boolean
)

/** What the saved days say, a week at a time. The same rules as desktop/src/shared/diary.ts. */
object Diary {

    private const val GOOD_DAY_SEC = 10 * 60
    private const val LONGEST_CHAIN = 60

    fun weekOf(stats: Map<String, DailyStat>, today: LocalDate, weeksAgo: Int, firstDay: DayOfWeek): DiaryWeek {
        val sinceFirst = Math.floorMod(today.dayOfWeek.value - firstDay.value, 7)
        val first = today.minusDays(sinceFirst.toLong()).minusWeeks(weeksAgo.toLong())
        val days = (0L..6L).map { i ->
            val date = first.plusDays(i)
            DiaryDay(
                date = date,
                minutes = ((stats[date.toString()]?.focusedSec ?: 0) / 60.0).roundToInt(),
                whenIs = when {
                    date == today -> DayWhen.TODAY
                    date > today -> DayWhen.FUTURE
                    else -> DayWhen.PAST
                }
            )
        }
        val counts = LinkedHashMap<String, Int>()
        days.mapNotNull { stats[it.date.toString()] }.forEach { stat ->
            stat.distractions.forEach { (name, n) -> counts[name] = (counts[name] ?: 0) + n }
        }
        return DiaryWeek(
            days = days,
            minutes = days.sumOf { it.minutes },
            detours = counts.toList().sortedByDescending { it.second }.take(5),
            older = stats.keys.any { it < first.toString() }
        )
    }

    /**
     * Days in a row with a finished session or ten minutes of focus. Today never breaks it (the day
     * is not over), and one missed day a week is forgiven: people have lives.
     */
    fun daysInARow(stats: Map<String, DailyStat>, today: LocalDate): Int {
        fun good(ago: Int): Boolean {
            val d = stats[today.minusDays(ago.toLong()).toString()] ?: return false
            return d.sessionsCompleted > 0 || d.focusedSec >= GOOD_DAY_SEC
        }
        var count = if (good(0)) 1 else 0
        var forgiven = -7
        for (ago in 1..LONGEST_CHAIN) {
            when {
                good(ago) -> count++
                ago - forgiven >= 7 && good(ago + 1) -> forgiven = ago
                else -> return count
            }
        }
        return count
    }

    private val BLOCK_MINUTES = listOf(6, 10, 15, 20, 30, 60, 90)

    /** Minutes one block of a jar stands for, so that the fullest day fits in [blocks] of them. */
    fun blockMinutes(fullest: Int, blocks: Int): Int =
        BLOCK_MINUTES.firstOrNull { it * blocks >= fullest } ?: BLOCK_MINUTES.last()
}
