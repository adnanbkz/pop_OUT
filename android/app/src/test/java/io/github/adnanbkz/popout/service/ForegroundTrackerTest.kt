package io.github.adnanbkz.popout.service

import io.github.adnanbkz.popout.core.ForegroundChange
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** How much of Android's usage history a check reads, with a fake history instead of Android's. */
class ForegroundTrackerTest {

    private val minute = 60_000L
    private val recent = 3 * minute

    /** A fake usage history that remembers every stretch it was asked for. */
    private class History(vararg switches: ForegroundChange) {
        val events = switches.toList()
        val reads = mutableListOf<LongRange>()
        fun query(from: Long, to: Long): List<ForegroundChange> {
            reads += from until to
            return events.filter { it.atWallMs in from until to }
        }
    }

    @Test
    fun aShortStretchIsReadOnceFromTheLastCheck() {
        val history = History(ForegroundChange("youtube", 30_000L))
        val switches = ForegroundTracker.switchesSince(0L, 60_000L, recent, history::query)
        assertEquals(listOf(ForegroundChange("youtube", 30_000L)), switches)
        assertEquals(listOf(0L until 60_000L), history.reads)
    }

    @Test
    fun aLongStretchAlsoFindsTheAppInFrontWhenItsLastMinutesBegan() {
        // Last check at 0; YouTube opened at 2 min and never left; checked again at 5 min (a break).
        val history = History(ForegroundChange("youtube", 2 * minute))
        val switches = ForegroundTracker.switchesSince(0L, 5 * minute, recent, history::query)
        assertEquals(listOf(ForegroundChange("youtube", 2 * minute)), switches)
        // The last 3 minutes, then the 2 before them: nothing before the last check.
        assertEquals(listOf(2 * minute until 5 * minute, 0L until 2 * minute), history.reads)
    }

    @Test
    fun theAppInFrontIsNotRepeatedWhenTheRecentPartStartsWithIt() {
        val history = History(
            ForegroundChange("youtube", 1 * minute),
            ForegroundChange("youtube", 3 * minute),
            ForegroundChange("pop_out", 4 * minute)
        )
        val switches = ForegroundTracker.switchesSince(0L, 5 * minute, recent, history::query)
        assertEquals(listOf(ForegroundChange("youtube", 1 * minute), ForegroundChange("pop_out", 4 * minute)), switches)
    }

    @Test
    fun manyHoursCostOnlyAFewSmallReads() {
        // Back after 10 hours; the only switch was just after the last check.
        val hours10 = 600 * minute
        val history = History(ForegroundChange("youtube", 1_000L))
        val switches = ForegroundTracker.switchesSince(0L, hours10, recent, history::query)
        assertEquals(listOf(ForegroundChange("youtube", 1_000L)), switches)
        assertTrue("${history.reads.size} reads", history.reads.size <= 15)
        // Back to back, from now to the last check, none longer than an hour.
        assertEquals(hours10 - 1, history.reads.first().last)
        assertEquals(0L, history.reads.last().first)
        history.reads.zipWithNext { later, earlier -> assertEquals(later.first, earlier.last + 1) }
        assertTrue(history.reads.all { it.last - it.first < 60 * minute })
    }

    @Test
    fun itNeverLooksMoreThanADayBack() {
        // Three days since the last check, and the only switch was two and a half days ago.
        val day = 24 * 60 * minute
        val history = History(ForegroundChange("youtube", day / 2))
        val switches = ForegroundTracker.switchesSince(0L, 3 * day, recent, history::query)
        assertEquals(emptyList<ForegroundChange>(), switches)
        assertTrue("${history.reads.size} reads", history.reads.size < 30)
        assertEquals(3 * day - recent - day, history.reads.last().first)
    }

    @Test
    fun noUsageAccessMeansNoAnswer() {
        assertNull(ForegroundTracker.switchesSince(0L, 10 * minute, recent) { _, _ -> null })
    }
}
