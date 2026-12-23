package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.Dial
import io.github.adnanbkz.popout.core.PixelArt
import io.github.adnanbkz.popout.core.SessionClock
import io.github.adnanbkz.popout.core.Waits
import io.github.adnanbkz.popout.core.pets.PetPose
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.Detour
import io.github.adnanbkz.popout.model.FocusSession
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The small rules behind the screens: the dial, the waits, the big clock, sharp pictures. */
class SmallRulesTest {

    // --- The dial of minutes ---

    @Test
    fun theDialMovesByFivesFromWhereverItIs() {
        assertEquals(30, Dial.more(25))
        assertEquals(20, Dial.less(25))
        // From a number typed in between, to the next five.
        assertEquals(30, Dial.more(27))
        assertEquals(25, Dial.less(27))
        assertEquals(5, Dial.more(1))
        assertEquals(1, Dial.less(5))
        assertEquals(Dial.MOST, Dial.more(Dial.MOST))
    }

    @Test
    fun whatIsTypedBecomesASensibleNumber() {
        assertEquals(Dial.START, Dial.tidy(null))
        assertEquals(1, Dial.tidy(0))
        assertEquals(600, Dial.tidy(999))
        assertEquals(47, Dial.tidy(47))
    }

    // --- The waits of the reminders ---

    @Test
    fun theWaitsGoUpAndDownInStepsAndStopAtTheEnds() {
        assertEquals(10, Waits.more(Waits.GRACE, 8))
        assertEquals(5, Waits.less(Waits.GRACE, 8))
        assertNull(Waits.less(Waits.GRACE, 3))
        assertNull(Waits.more(Waits.REPEAT, 300))
        // A value saved by an older version, between two steps.
        assertEquals(15, Waits.more(Waits.GRACE, 12))
        assertEquals(10, Waits.less(Waits.GRACE, 12))
    }

    // --- The big clock ---

    private val code = AppCatalog.defaultPresets().first { it.id == "code" }
    private val working = FocusSession(
        active = true, task = "Essay", presetId = "code", durationSec = 1500, focusedSec = 60, focusCarryMs = 400,
        lastTickElapsedMs = 100_000L, tracking = true, currentCategory = AppCategory.ALLOW
    )

    @Test
    fun theClockRunsBetweenChecksOnlyWhileTheTimeCounts() {
        assertEquals(1440, SessionClock.leftSec(working, code, 100_000L, 180))
        assertEquals(1435, SessionClock.leftSec(working, code, 105_000L, 180))
        // Off the task it stands still.
        val away = working.copy(currentCategory = AppCategory.DISTRACT)
        assertEquals(1440, SessionClock.leftSec(away, code, 105_000L, 180))
        assertFalse(SessionClock.moves(away, code, 105_000L))
        // It never promises more than a check may take to come, nor goes under zero.
        assertEquals(1500 - 60 - 180, SessionClock.leftSec(working, code, 100_000L + 3_600_000L, 180))
        assertEquals(0, SessionClock.leftSec(working.copy(focusedSec = 1499, focusCarryMs = 900), code, 150_000L, 180))
    }

    @Test
    fun aBreakCountsDownAndAPauseHasNothingToCount() {
        // Found on the emulator: a break had no countdown at all.
        val onBreak = working.copy(breakUntilElapsedMs = 400_000L)
        assertEquals(300, SessionClock.breakLeftSec(onBreak, 100_000L))
        assertEquals(1, SessionClock.breakLeftSec(onBreak, 399_500L))
        assertNull(SessionClock.breakLeftSec(onBreak, 400_000L))
        assertTrue(SessionClock.moves(onBreak, code, 100_000L))
        val paused = working.copy(breakUntilElapsedMs = FocusSession.OPEN_PAUSE)
        assertNull(SessionClock.breakLeftSec(paused, 100_000L))
        assertFalse("nothing to redraw", SessionClock.moves(paused, code, 100_000L))
    }

    @Test
    fun theScreenWakesOncePerSecondOnTheSecond() {
        assertEquals(1_000L, SessionClock.msToNextSecond(anchorMs = 400L, nowMs = 400L))
        assertEquals(250L, SessionClock.msToNextSecond(anchorMs = 400L, nowMs = 1_150L))
        assertEquals(1L, SessionClock.msToNextSecond(anchorMs = 400L, nowMs = 399L))
    }

    // --- What the pet is up to ---

    @Test
    fun thePetShowsHowItIsGoing() {
        assertEquals("idle", PetPose.of(FocusSession(), 0L))
        assertEquals("work", PetPose.of(working, 100_000L))
        assertEquals("sit", PetPose.of(working.copy(breakUntilElapsedMs = 400_000L), 100_000L))
        val away = working.copy(currentCategory = AppCategory.DISTRACT)
        assertEquals("look", PetPose.of(away, 100_000L))
        assertEquals("upset", PetPose.of(away.copy(detour = Detour(nudges = 1)), 100_000L))
    }

    // --- Pictures the person brings ---

    private fun drawing(columns: Int, rows: Int, zoom: Int) = IntArray(columns * zoom * rows * zoom) { i ->
        val x = i % (columns * zoom) / zoom
        val y = i / (columns * zoom) / zoom
        if ((x + y) % 2 == 0) RED else 0
    }

    @Test
    fun theSquaresOfPixelArtAreMeasured() {
        assertEquals(8, PixelArt.squareOf(drawing(16, 20, 8), 128, 160))
        // Twenty squares across can't be shared out among 3 frames without cutting one.
        assertEquals(1, PixelArt.squareOf(drawing(20, 20, 2), 40, 40, cellsAcross = 3))
        assertEquals(1, PixelArt.squareOf(drawing(16, 16, 1), 16, 16))
        assertEquals("one flat colour has no squares", 1, PixelArt.squareOf(IntArray(64 * 64) { RED }, 64, 64))
        // One odd pixel is enough: it isn't made of squares.
        val odd = drawing(16, 20, 8).also { it[1] = 0xFF123456.toInt() }
        assertEquals(1, PixelArt.squareOf(odd, 128, 160))
    }

    @Test
    fun aDrawingHasFewColoursAndAPhotoMany() {
        assertTrue(PixelArt.hasFewColours(drawing(16, 16, 1)))
        assertFalse(PixelArt.hasFewColours(IntArray(500) { 0xFF000000.toInt() or it * 7 }))
        assertFalse("a flat picture says nothing", PixelArt.hasFewColours(IntArray(64) { RED }))
        // Invisible pixels of any colour count as one.
        assertTrue(PixelArt.hasFewColours(IntArray(500) { if (it == 0) RED else it }))
    }

    private companion object {
        const val RED = 0xFFFF0000.toInt()
    }
}
