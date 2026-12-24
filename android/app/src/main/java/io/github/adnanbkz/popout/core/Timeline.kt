package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.Stretch
import io.github.adnanbkz.popout.model.StretchKind
import kotlin.math.max
import kotlin.math.roundToInt

/** What the bar at the end of a session shows: its parts in order, and whole percentages. */
data class Recap(val parts: List<Stretch>, val focusPct: Int, val offPct: Int, val awayPct: Int)

/**
 * How a session really went, as a list of stretches: what it was and how long, never which app.
 * The same rules as desktop/src/shared/timeline.ts.
 */
object Timeline {

    const val LIMIT = 200

    /** Adds [ms] at the end, joining it to the last stretch when it is of the same kind. */
    fun add(timeline: List<Stretch>, kind: StretchKind, ms: Long): List<Stretch> {
        if (ms <= 0L) return timeline
        val last = timeline.lastOrNull()
        val next = if (last?.kind == kind) timeline.dropLast(1) + Stretch(kind, last.ms + ms) else timeline + Stretch(kind, ms)
        return if (next.size > LIMIT) halve(next) else next
    }

    /** A long, choppy session: join the stretches two by two, each pair as the longer of the two. */
    private fun halve(list: List<Stretch>): List<Stretch> = list.chunked(2).fold(emptyList()) { out, pair ->
        val kind = if (pair.size == 2 && pair[1].ms > pair[0].ms) pair[1].kind else pair[0].kind
        val ms = pair.sumOf { it.ms }
        val prev = out.lastOrNull()
        if (prev?.kind == kind) out.dropLast(1) + Stretch(kind, prev.ms + ms) else out + Stretch(kind, ms)
    }

    fun totalMs(timeline: List<Stretch>, kind: StretchKind): Long = timeline.filter { it.kind == kind }.sumOf { it.ms }

    fun recapOf(timeline: List<Stretch>): Recap? {
        val runs = timeline.fold(emptyList<Stretch>()) { list, part -> add(list, part.kind, part.ms) }
        val total = runs.sumOf { it.ms }
        if (total <= 0L) return null
        val parts = mutableListOf<Stretch>()
        for (part in runs) {
            val prev = parts.lastOrNull()
            when {
                // A part too thin to see (under half a percent) joins the one before it.
                prev != null && (part.ms < total * 0.005 || prev.kind == part.kind) ->
                    parts[parts.lastIndex] = prev.copy(ms = prev.ms + part.ms)
                prev != null && prev.ms < total * 0.005 -> parts[parts.lastIndex] = Stretch(part.kind, prev.ms + part.ms)
                else -> parts += part
            }
        }
        val off = (totalMs(runs, StretchKind.OFF) * 100.0 / total).roundToInt()
        val away = (totalMs(runs, StretchKind.AWAY) * 100.0 / total).roundToInt()
        return Recap(parts, max(0, 100 - off - away), off, away)
    }
}
