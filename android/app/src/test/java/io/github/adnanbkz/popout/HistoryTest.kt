package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.DailyStat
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
import java.time.LocalDate

/** Focus history: kept 90 days, deletable, and the Insights built from it. */
class HistoryTest {

    private val today = LocalDate.of(2026, 12, 12)

    private fun day(daysAgo: Long, sec: Int = 600, apps: Map<String, Int> = emptyMap()): Pair<String, DailyStat> {
        val key = today.minusDays(daysAgo).toString()
        return key to DailyStat(dateKey = key, focusedSec = sec, distractions = apps)
    }

    @Test
    fun onlyTheLast90DaysAreKept() {
        val stats = mapOf(day(0), day(89), day(90), day(400), "garbage" to DailyStat("garbage"))
        val kept = FocusEngine.pruneStats(stats, today)
        assertEquals(setOf(today.toString(), today.minusDays(89).toString()), kept.keys)
    }

    @Test
    fun nothingToDropReturnsTheSameMapSoNothingIsSaved() {
        val stats = mapOf(day(0), day(10))
        assertSame(stats, FocusEngine.pruneStats(stats, today))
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
                settings = it.settings.copy(graceSec = 21)
            )
        }
        val after = FocusEngine.withoutHistory(before)
        assertTrue(after.stats.isEmpty())
        assertNull(after.lastSessionSummary)
        assertEquals(before.settings, after.settings)
        assertEquals(before.presets, after.presets)
        assertEquals(before.customPets, after.customPets)
        assertFalse(StateCodec.encode(after).contains("Instagram"))
    }

    @Test
    fun insightsShowTheBestDayAndHowManyDaysHadFocus() {
        val stats = mapOf(day(0, 1200), day(2, 3000), day(30, 5400), day(5, 30))
        val insights = FocusEngine.computeInsights(stats, today)
        assertEquals(today.minusDays(30), insights.bestDay!!.date)
        assertEquals(5400, insights.bestDay!!.focusedSec)
        // Today and 2 days ago; 30 seconds (5 days ago) doesn't count as a focused day.
        assertEquals(2, insights.activeDaysThisWeek)
        assertNull(FocusEngine.computeInsights(emptyMap(), today).bestDay)
    }

    @Test
    fun settingsPrivacyTextSaysOldDaysGoWhenPopOutOpens() {
        // There is no background job: old days go when pop_OUT opens (load and onResume). The
        // text in Settings must promise exactly that, in every language, not a silent "automatically".
        val whenOld = mapOf(
            Lang.EN to "older days are deleted the next time you open pop_OUT",
            Lang.ES to "los días más antiguos se borran la próxima vez que abres pop_OUT",
            Lang.ZH to "更早的记录会在你下次打开 pop_OUT 时删除",
            Lang.AR to "تُحذف الأيام الأقدم في المرة التالية التي تفتح فيها pop_OUT",
            Lang.FR to "les jours plus anciens sont supprimés la prochaine fois que vous ouvrez pop_OUT"
        )
        assertEquals(Lang.entries.toSet(), whenOld.keys)
        for ((lang, phrase) in whenOld) {
            val body = I18n.t(lang, "settings_privacy_body")
            assertTrue("${lang.code}: $body", body.contains(FocusEngine.HISTORY_DAYS.toString()))
            assertTrue("${lang.code}: $body", body.contains(phrase))
        }
    }
}
