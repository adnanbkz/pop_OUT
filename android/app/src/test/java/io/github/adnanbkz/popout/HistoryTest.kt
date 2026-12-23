package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.DayWhen
import io.github.adnanbkz.popout.core.Diary
import io.github.adnanbkz.popout.core.FocusHistory
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.DayTask
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.SessionSummary
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files
import java.time.DayOfWeek
import java.time.LocalDate

/** The diary: kept 90 days, deletable, and what it shows. */
class HistoryTest {

    private val today = LocalDate.of(2026, 12, 12)

    private fun day(daysAgo: Long, sec: Int = 600, apps: Map<String, Int> = emptyMap()): Pair<String, DailyStat> {
        val key = today.minusDays(daysAgo).toString()
        return key to DailyStat(dateKey = key, focusedSec = sec, distractions = apps)
    }

    @Test
    fun onlyTheLast90DaysAreKept() {
        val stats = mapOf(day(0), day(89), day(90), day(400), "garbage" to DailyStat("garbage"))
        val kept = FocusHistory.pruneStats(stats, today)
        assertEquals(setOf(today.toString(), today.minusDays(89).toString()), kept.keys)
    }

    @Test
    fun nothingToDropReturnsTheSameMapSoNothingIsSaved() {
        val stats = mapOf(day(0), day(10))
        assertSame(stats, FocusHistory.pruneStats(stats, today))
    }

    @Test
    fun loadingDeletesOldDaysFromTheDiskToo() {
        val dir = Files.createTempDirectory("history").toFile()
        try {
            val old = StateCodec.defaultState().copy(
                stats = mapOf(day(0), day(120, apps = mapOf("YouTube" to 3)))
            )
            LocalStore(dir).save(old)
            val loaded = LocalStore(dir).load(today)
            assertEquals(setOf(today.toString()), loaded.stats.keys)
            // The file itself no longer mentions the old day or its app.
            val onDisk = File(dir, "popout_state_v1.json").readText()
            assertFalse(onDisk.contains(today.minusDays(120).toString()))
            assertFalse(onDisk.contains("YouTube"))
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun deletingHistoryKeepsProfilesPetsAndSettings() {
        val summary = SessionSummary("Essay", "code", 1500, 1500, 2, 0, 0L, true)
        val before = StateCodec.defaultState().let {
            it.copy(
                stats = mapOf(day(0, apps = mapOf("Instagram" to 2))),
                lastSessionSummary = summary,
                tasks = listOf(
                    DayTask("a", "Read", today.toString(), focusedMs = 60_000L, sessions = 2, presetId = "study", goalMin = 25),
                    DayTask("b", "Letter to Marta", today.toString(), doneAtMs = 1L)
                ),
                settings = it.settings.copy(graceSec = 21)
            )
        }
        val after = FocusHistory.withoutHistory(before)
        assertTrue(after.stats.isEmpty())
        assertNull(after.lastSessionSummary)
        assertEquals(before.settings, after.settings)
        assertEquals(before.presets, after.presets)
        assertEquals(before.customPets, after.customPets)
        // What is still to do stays, without a trace of when it was worked on.
        assertEquals(listOf(DayTask("a", "Read", today.toString())), after.tasks)
        val file = StateCodec.encode(after)
        assertFalse(file.contains("Instagram"))
        assertFalse(file.contains("Marta"))
    }

    @Test
    fun theWeekRollsOverAtMidnightAndKeepsItsDates() {
        val saturday = mapOf(day(0, 1500))
        val week = Diary.weekOf(saturday, today, weeksAgo = 0, firstDay = DayOfWeek.MONDAY)
        assertEquals(DayOfWeek.MONDAY, week.days.first().date.dayOfWeek)
        assertEquals(25, week.days[5].minutes)
        assertEquals(DayWhen.TODAY, week.days[5].whenIs)
        assertEquals(DayWhen.FUTURE, week.days[6].whenIs)
        // The same days, looked at after midnight.
        val sunday = Diary.weekOf(saturday, today.plusDays(1), weeksAgo = 0, firstDay = DayOfWeek.MONDAY)
        assertEquals(DayWhen.PAST, sunday.days[5].whenIs)
        assertEquals(DayWhen.TODAY, sunday.days[6].whenIs)
        assertEquals(0, sunday.days[6].minutes)
        // Where weeks start on Sunday, a new one began.
        val other = Diary.weekOf(saturday, today.plusDays(1), weeksAgo = 0, firstDay = DayOfWeek.SUNDAY)
        assertEquals(0, other.minutes)
        assertTrue(other.older)
    }

    @Test
    fun whatTakesYouAwayIsAddedUpForTheWeekMostFrequentFirst() {
        val stats = mapOf(
            day(0, apps = mapOf("YouTube" to 3)),
            day(1, apps = mapOf("YouTube" to 2, "Instagram" to 1)),
            day(20, apps = mapOf("Chess" to 9))
        )
        val week = Diary.weekOf(stats, today, weeksAgo = 0, firstDay = DayOfWeek.MONDAY)
        assertEquals(listOf("YouTube" to 5, "Instagram" to 1), week.detours)
    }

    @Test
    fun oneMissedDayAWeekIsForgivenAndTodayNeverBreaksTheRow() {
        assertEquals(0, Diary.daysInARow(emptyMap(), today))
        // Nothing yet today; yesterday and the day before were good.
        assertEquals(2, Diary.daysInARow(mapOf(day(1), day(2)), today))
        // One day missed in between is forgiven, two in a row are not.
        assertEquals(3, Diary.daysInARow(mapOf(day(0), day(1), day(3)), today))
        assertEquals(2, Diary.daysInARow(mapOf(day(0), day(1), day(4)), today))
        // Half a minute isn't a day of focus.
        assertEquals(1, Diary.daysInARow(mapOf(day(0), day(1, sec = 30)), today))
    }

    @Test
    fun aBlockOfTheJarsGrowsWithTheFullestDay() {
        assertEquals(6, Diary.blockMinutes(fullest = 0, blocks = 8))
        assertEquals(6, Diary.blockMinutes(fullest = 48, blocks = 8))
        assertEquals(10, Diary.blockMinutes(fullest = 49, blocks = 8))
        assertEquals(90, Diary.blockMinutes(fullest = 5_000, blocks = 8))
    }

    @Test
    fun theDiarySaysThatOldDaysGoWhenPopOutOpens() {
        // There is no background job: old days go when pop_OUT opens (load and onResume). The
        // text under the diary must promise exactly that, in every language, not a silent "automatically".
        val whenOld = mapOf(
            Lang.EN to "Older ones are deleted when you open pop_OUT",
            Lang.ES to "Los más antiguos se borran cuando abres pop_OUT",
            Lang.ZH to "更早的会在你打开 pop_OUT 时删除",
            Lang.AR to "وتُحذف الأيام الأقدم عندما تفتح pop_OUT",
            Lang.FR to "Les plus anciens sont supprimés quand tu ouvres pop_OUT"
        )
        assertEquals(Lang.entries.toSet(), whenOld.keys)
        for ((lang, phrase) in whenOld) {
            val body = I18n.t(lang, "diaryKept")
            assertTrue("${lang.code}: $body", body.contains(FocusHistory.HISTORY_DAYS.toString()))
            assertTrue("${lang.code}: $body", body.contains(phrase))
        }
    }
}
