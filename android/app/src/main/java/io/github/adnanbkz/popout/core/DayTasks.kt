package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.DayTask
import java.time.LocalDate

/**
 * The tasks of the day. Pure: a list goes in, a new list comes out. The same rules as
 * windows/src/shared/today.ts, checked against rules/cases/tasks.json. Only what the person typed
 * and the time really worked is kept; never a reason or the name of an app.
 */
object DayTasks {

    const val MAX_TEXT = 90
    const val MAX_OPEN = 20
    private const val MAX_TASKS = 200
    private const val KEEP_DONE_MS = 7 * 86_400_000L

    /** Every space Unicode has, as in the other apps: a wide one of a Chinese keyboard counts too. */
    private val spaces = Regex("[\\s\\p{Z}\\uFEFF]+")
    private val dayShape = Regex("""\d{4}-\d\d-\d\d""")

    data class Added(val tasks: List<DayTask>, val task: DayTask)

    /** At most [MAX_TEXT] letters; an emoji is never cut in half. */
    fun cut(text: String): String =
        if (text.codePointCount(0, text.length) <= MAX_TEXT) text else text.substring(0, text.offsetByCodePoints(0, MAX_TEXT))

    /** One line, without spaces around it, and not too long. */
    fun tidy(text: String): String = cut(text.replace(spaces, " ").trim(' ')).trim(' ')

    private fun sameText(a: String, b: String) = tidy(a).lowercase() == tidy(b).lowercase()

    /** What to show today: open tasks first (also those of earlier days), then the ones done today. */
    fun listFor(tasks: List<DayTask>, day: String, dayOf: (Long) -> String): List<DayTask> =
        tasks.filter { !it.done && it.day <= day } +
            tasks.filter { it.doneAtMs != null && dayOf(it.doneAtMs) == day }.sortedBy { it.doneAtMs }

    /**
     * Adds a task and says which one it is. The same text as an open task gives that one, so typing
     * it twice does not make two. Null when the text is empty or the list is full.
     */
    fun add(tasks: List<DayTask>, id: String, text: String, day: String): Added? {
        val clean = tidy(text)
        if (clean.isEmpty()) return null
        tasks.firstOrNull { !it.done && sameText(it.text, clean) }?.let { return Added(tasks, it) }
        if (tasks.count { !it.done } >= MAX_OPEN) return null
        val task = DayTask(id = id, text = clean, day = day)
        return Added(tasks + task, task)
    }

    fun setDone(tasks: List<DayTask>, id: String, done: Boolean, nowMs: Long): List<DayTask> =
        edit(tasks, id) { it.copy(doneAtMs = if (done) nowMs else null) }

    fun rename(tasks: List<DayTask>, id: String, text: String): List<DayTask> {
        val clean = tidy(text)
        return if (clean.isEmpty()) tasks else edit(tasks, id) { it.copy(text = clean) }
    }

    fun remove(tasks: List<DayTask>, id: String): List<DayTask> = tasks.filterNot { it.id == id }

    fun move(tasks: List<DayTask>, id: String, to: Int): List<DayTask> {
        val task = tasks.firstOrNull { it.id == id } ?: return tasks
        val rest = tasks - task
        val at = to.coerceIn(0, rest.size)
        return rest.take(at) + task + rest.drop(at)
    }

    /**
     * A session that worked on the task ended on [day]: add its real time. [dayMs] is the part of
     * that day, when it began the day before.
     */
    fun credit(
        tasks: List<DayTask>,
        id: String,
        focusedMs: Long,
        presetId: String,
        goalMin: Int,
        day: String,
        dayMs: Long = focusedMs
    ): List<DayTask> = edit(tasks, id) {
        it.copy(
            focusedMs = it.focusedMs + focusedMs.coerceAtLeast(0L),
            sessions = it.sessions + 1,
            presetId = presetId,
            goalMin = goalMin,
            workedOn = day,
            workedMs = workedOnDay(it, day) + dayMs.coerceAtLeast(0L)
        )
    }

    /** Focus spent on the task that day (only the last day it was worked on is kept). */
    fun workedOnDay(task: DayTask, day: String): Long = if (task.workedOn == day) task.workedMs else 0L

    /** Deleting the diary: only what is still to do stays, without what it has behind it. */
    fun forgetPast(tasks: List<DayTask>): List<DayTask> =
        tasks.filterNot { it.done }.map { DayTask(id = it.id, text = it.text, day = it.day) }

    /** How many days an open task has been waiting. */
    fun carriedDays(task: DayTask, day: String): Int {
        val from = runCatching { LocalDate.parse(task.day) }.getOrNull() ?: return 0
        val to = runCatching { LocalDate.parse(day) }.getOrNull() ?: return 0
        return (to.toEpochDay() - from.toEpochDay()).toInt().coerceAtLeast(0)
    }

    /** Without the tasks finished over a week ago. */
    fun withoutExpired(tasks: List<DayTask>, nowMs: Long): List<DayTask> =
        tasks.filterNot { it.doneAtMs != null && nowMs - it.doneAtMs > KEEP_DONE_MS }

    /** The list as it was saved: keeps what makes sense. */
    fun clean(saved: List<DayTask>): List<DayTask> {
        val seen = HashSet<String>()
        return saved.mapNotNull { t ->
            val text = tidy(t.text)
            if (t.id.isEmpty() || t.id in seen || text.isEmpty() || !dayShape.matches(t.day)) return@mapNotNull null
            seen += t.id
            val worked = t.workedOn != null && dayShape.matches(t.workedOn) && t.workedMs > 0L
            t.copy(
                text = text,
                focusedMs = t.focusedMs.coerceAtLeast(0L),
                sessions = t.sessions.coerceAtLeast(0),
                workedOn = t.workedOn.takeIf { worked },
                workedMs = if (worked) t.workedMs else 0L,
                presetId = t.presetId?.ifEmpty { null },
                goalMin = t.goalMin?.takeIf { it in 1..600 }
            )
        }.let(::withoutOldest)
    }

    /** At most [MAX_TASKS]: the first done ones of the list go, never one still to do. */
    private fun withoutOldest(tasks: List<DayTask>): List<DayTask> {
        var extra = tasks.size - MAX_TASKS
        return tasks.filter { !it.done || extra-- <= 0 }
    }

    private fun edit(tasks: List<DayTask>, id: String, change: (DayTask) -> DayTask) =
        tasks.map { if (it.id == id) change(it) else it }
}
