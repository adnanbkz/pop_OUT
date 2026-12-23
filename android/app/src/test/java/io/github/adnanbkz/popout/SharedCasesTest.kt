package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.DayTasks
import io.github.adnanbkz.popout.core.Diary
import io.github.adnanbkz.popout.core.FocusHistory
import io.github.adnanbkz.popout.core.Timeline
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.DayTask
import io.github.adnanbkz.popout.model.Stretch
import io.github.adnanbkz.popout.model.StretchKind
import java.io.File
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The rules this app has in common with the others, against the same cases (rules/cases, written
 * from the Windows app and checked by the shared Rust library too). What one app does with the
 * tasks of the day, the diary and the story of a session, the others do the same.
 */
class SharedCasesTest {

    // Unit tests run from the app module folder.
    private fun open(name: String) = JSONObject(File("../../rules/cases/$name.json").readText())

    /** One call: its function, its arguments with the shared values filled in, and what it gives. */
    private class Case(val fn: String, val args: List<Any?>, val want: Any?, val zone: ZoneId, val where: String)

    /** The calls of [file] to one of [fns] that say in full what they expect. */
    private fun cases(file: String, vararg fns: String): List<Case> {
        val root = open(file)
        val shared = root.optJSONObject("shared") ?: JSONObject()
        val out = mutableListOf<Case>()
        val groups = root.getJSONArray("groups")
        for (g in 0 until groups.length()) {
            val group = groups.getJSONObject(g)
            val zone = ZoneId.of(group.optString("zone").ifEmpty { "UTC" })
            val calls = group.getJSONArray("calls")
            for (c in 0 until calls.length()) {
                val call = calls.getJSONObject(c)
                if (call.getString("fn") !in fns || !call.has("want")) continue
                val raw = call.getJSONArray("args")
                val args = (0 until raw.length()).map { fill(raw.get(it), shared) }
                // Some build on what an earlier call gave: those are about the engine of Windows.
                if (args.any { it === MISSING }) continue
                out += Case(call.getString("fn"), args, call.get("want"), zone, "${group.optString("name")} #$c ${call.getString("fn")}")
            }
        }
        assertTrue("$file has cases for ${fns.toList()}", out.isNotEmpty())
        return out
    }

    private fun fill(value: Any?, shared: JSONObject): Any? = when {
        value == JSONObject.NULL -> null
        value is JSONObject && value.has("$") -> if (shared.has(value.getString("$"))) shared.get(value.getString("$")) else MISSING
        else -> value
    }

    private fun JSONArray.objects() = (0 until length()).map { getJSONObject(it) }

    // --- Tasks of the day ---

    private fun task(o: JSONObject) = DayTask(
        id = o.getString("id"),
        text = o.getString("text"),
        day = o.getString("day"),
        focusedMs = o.getLong("focusedMs"),
        sessions = o.getInt("sessions"),
        workedOn = if (o.has("workedOn")) o.getString("workedOn") else null,
        workedMs = o.optLong("workedMs"),
        doneAtMs = if (o.optString("status") == "done") o.optLong("doneAt", NO_TIME) else null,
        presetId = o.optString("presetId").ifEmpty { null },
        goalMin = if (o.has("goalMin")) o.getInt("goalMin") else null
    )

    /** Here a task is done when it has the time it was done at, so one without it can't exist. */
    private fun tasks(a: Any?) = (a as JSONArray).objects().map(::task).filter { it.doneAtMs != NO_TIME }

    private fun day(zone: ZoneId) = { ms: Long -> FocusHistory.dateKeyFor(ms, zone) }

    @Test
    fun theListOfTheDay() {
        for (case in cases("tasks", "todayList")) {
            val list = DayTasks.listFor(tasks(case.args[0]), case.args[1] as String, day(case.zone))
            assertEquals(case.where, tasks(case.want), list)
        }
    }

    @Test
    fun addingATask() {
        for (case in cases("tasks", "addTask")) {
            val before = tasks(case.args[0])
            val new = case.args[1] as JSONObject
            val added = DayTasks.add(before, new.getString("id"), new.getString("text"), case.args[2] as String)
            val want = case.want as? JSONObject
            assertEquals(case.where, want?.let { tasks(it.getJSONArray("tasks")) }, added?.tasks)
            assertEquals(case.where, want?.let { task(it.getJSONObject("task")) }, added?.task)
        }
    }

    @Test
    fun changingATask() {
        val fns = arrayOf("renameTask", "setTaskDone", "removeTask", "creditTask", "forgetPast")
        for (case in cases("tasks", *fns)) {
            val list = tasks(case.args[0])
            val a = case.args
            val after = when (case.fn) {
                "renameTask" -> DayTasks.rename(list, a[1] as String, a[2] as String)
                "setTaskDone" -> DayTasks.setDone(list, a[1] as String, a[2] as Boolean, long(a[3]))
                "removeTask" -> DayTasks.remove(list, a[1] as String)
                "creditTask" -> DayTasks.credit(
                    list, a[1] as String, long(a[2]), a[3] as String, long(a[4]).toInt(), a[5] as String,
                    if (a.size > 6) long(a[6]) else long(a[2])
                )
                else -> DayTasks.forgetPast(list)
            }
            // The done one without a time isn't in our list, so it can't change either.
            val touched = a.getOrNull(1)
            if (touched is String && touched !in list.map { it.id }) assertEquals(case.where, list, after)
            else assertEquals(case.where, tasks(case.want), after)
        }
    }

    @Test
    fun movingATask() {
        for (case in cases("tasks", "moveTask")) {
            val list = tasks(case.args[0])
            // Places are counted in a list with all of them, the one without a time included.
            if (list.size != (case.args[0] as JSONArray).length() && long(case.args[2]) >= list.size - 1) continue
            assertEquals(case.where, tasks(case.want), DayTasks.move(list, case.args[1] as String, long(case.args[2]).toInt()))
        }
    }

    @Test
    fun theTimeOfATaskOnADay() {
        for (case in cases("tasks", "workedOnDay")) {
            assertEquals(case.where, long(case.want), DayTasks.workedOnDay(task(case.args[0] as JSONObject), case.args[1] as String))
        }
    }

    @Test
    fun howLongATaskHasWaited() {
        for (case in cases("new-rules", "carriedDays")) {
            val waited = DayTasks.carriedDays(task(case.args[0] as JSONObject), case.args[1] as String)
            assertEquals(case.where, long(case.want), waited.toLong())
        }
    }

    @Test
    fun timeAcrossMidnightIsSharedBetweenItsDays() {
        // Countries change their clocks by law, so this Java may know a zone better than the file does.
        val zones = open("calendar").getJSONObject("zones")
        fun sameClock(zone: ZoneId): Boolean {
            val changes = zones.optJSONArray(zone.id) ?: return true
            return (0 until changes.length()).map { changes.getJSONArray(it) }.all {
                zone.rules.getOffset(Instant.ofEpochMilli(it.getLong(0))).totalSeconds == it.getInt(1) * 60
            }
        }
        val known = cases("calendar", "splitAcrossDays").filter { sameClock(it.zone) }
        assertTrue("days of 23 and 25 hours too", known.any { it.zone.id == "Europe/Madrid" })
        for (case in known) {
            val days = FocusHistory.splitAcrossDays(long(case.args[0]), long(case.args[1]), case.zone)
            assertEquals(case.where, stretches(case.want), days)
        }
    }

    // --- The diary ---

    private fun stats(a: Any?): Map<String, DailyStat> = (a as JSONArray).objects().associate { o ->
        val taken = o.getJSONObject("distractions")
        val date = o.getString("date")
        date to DailyStat(
            date,
            focusedSec = (o.getLong("focusedMs") / 1_000L).toInt(),
            sessionsCompleted = o.getInt("sessionsCompleted"),
            distractions = taken.keys().asSequence().associateWith { taken.getInt(it) }
        )
    }

    private fun dayOf(ms: Any?, zone: ZoneId): LocalDate = Instant.ofEpochMilli(long(ms)).atZone(zone).toLocalDate()

    @Test
    fun daysInARow() {
        for (case in cases("statistics", "daysInARow") + cases("new-rules", "daysInARow")) {
            assertEquals(case.where, long(case.want), Diary.daysInARow(stats(case.args[0]), dayOf(case.args[1], case.zone)).toLong())
        }
    }

    @Test
    fun theWeekOfTheDiary() {
        for (case in cases("statistics", "weekOf")) {
            val (history, now, weeksAgo, first) = case.args
            // Sunday is 0 there and 7 in Java.
            val firstDay = DayOfWeek.of(long(first).toInt().let { if (it == 0) 7 else it })
            val week = Diary.weekOf(stats(history), dayOf(now, case.zone), long(weeksAgo).toInt(), firstDay)
            val want = case.want as JSONObject
            assertEquals(
                case.where,
                want.getJSONArray("days").objects().map { Triple(it.getString("date"), it.getInt("minutes"), it.getString("when")) },
                week.days.map { Triple(it.date.toString(), it.minutes, it.whenIs.name.lowercase()) }
            )
            assertEquals(case.where, want.getInt("minutes"), week.minutes)
            assertEquals(case.where, want.getBoolean("older"), week.older)
            val detours = want.getJSONArray("detours").objects()
            assertEquals(case.where, detours.map { it.getInt("count") }, week.detours.map { it.second })
            // Which of the ones with the same count make the last places depends on the order of the
            // file, which JSON doesn't promise: only the names above them are the same everywhere.
            val last = detours.lastOrNull()?.getInt("count") ?: 0
            assertEquals(
                case.where,
                detours.filter { detours.size < 5 || it.getInt("count") > last }.map { it.getString("name") }.toSet(),
                week.detours.filter { week.detours.size < 5 || it.second > last }.map { it.first }.toSet()
            )
        }
    }

    // --- The story of a session ---

    /** This app only keeps three kinds of time; Windows says why the clock was waiting. */
    private fun kind(name: String) = when (name) {
        "focus" -> StretchKind.FOCUS
        "distracted", "drift" -> StretchKind.OFF
        else -> StretchKind.AWAY
    }

    private fun stretches(a: Any?): List<Pair<String, Long>> =
        (a as? JSONArray)?.let { list -> (0 until list.length()).map { list.getJSONArray(it).let { s -> s.getString(0) to s.getLong(1) } } }.orEmpty()

    @Test
    fun theBarAtTheEndOfASession() {
        for (case in cases("bubbles", "recapOf")) {
            val recap = Timeline.recapOf(stretches(case.args.getOrNull(0)).map { (name, ms) -> Stretch(kind(name), ms) })
            val want = case.want as? JSONObject
            assertEquals(case.where, want == null, recap == null)
            if (want == null || recap == null) continue
            assertEquals(
                case.where,
                want.getJSONArray("parts").objects().map { Stretch(kind(it.getString("kind")), it.getLong("ms")) },
                recap.parts
            )
            assertEquals(
                case.where,
                listOf("focusPct", "driftPct", "awayPct").map(want::getInt),
                listOf(recap.focusPct, recap.offPct, recap.awayPct)
            )
        }
    }

    @Test
    fun addingTimeToTheStory() {
        val seen = cases("bubbles", "addToTimeline").filter { case ->
            // Two kinds of waiting are one here, so those join where Windows keeps them apart.
            val names = stretches(case.args[0]).map { it.first } + case.args[1] as String
            names.filter { kind(it) == StretchKind.AWAY }.toSet().size <= 1 && case.args[2].let { it is Int || it is Long }
        }
        assertTrue("${seen.size} cases", seen.size >= 10)
        for (case in seen) {
            val before = stretches(case.args[0]).map { (name, ms) -> Stretch(kind(name), ms) }
            val after = Timeline.add(before, kind(case.args[1] as String), long(case.args[2]))
            assertEquals(case.where, stretches(case.want).map { (name, ms) -> Stretch(kind(name), ms) }, after)
        }
    }

    private fun long(value: Any?): Long = (value as Number).toLong()

    private companion object {
        val MISSING = Any()
        const val NO_TIME = -1L
    }
}
