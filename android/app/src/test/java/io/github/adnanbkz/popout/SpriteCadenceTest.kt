package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.SpriteCadence
import io.github.adnanbkz.popout.model.Mood
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SpriteCadenceTest {

    @Test
    fun anIdlePetRestsBetweenCyclesInsteadOfLoopingNonstop() {
        // One idle cycle: rest on frame 0, then three quick frames.
        val cycle = (0..3).map { SpriteCadence.delayAfterFrame(Mood.IDLE, it, reducedMotion = false)!! }
        assertEquals(SpriteCadence.IDLE_REST_MS, cycle[0])
        assertEquals(listOf(160L, 160L, 160L), cycle.drop(1))
        // About 1 wakeup per second instead of more than 6.
        val wakeupsPerSecond = 4 * 1000.0 / cycle.sum()
        assertTrue(wakeupsPerSecond < 1.5)
    }

    @Test
    fun anAlertPetAnimatesWithoutRests() {
        assertEquals(130L, SpriteCadence.delayAfterFrame(Mood.ALERT, 0, reducedMotion = false))
        assertEquals(105L, SpriteCadence.delayAfterFrame(Mood.CELEBRATE, 0, reducedMotion = false))
    }

    @Test
    fun animationsOffMeansAStillPet() {
        Mood.entries.forEach { assertNull(SpriteCadence.delayAfterFrame(it, 0, reducedMotion = true)) }
    }

    @Test
    fun theTimerWakesExactlyWhenTheShownSecondChanges() {
        assertEquals(1_000L, SpriteCadence.msToNextSecond(5_000L, 2_000L))
        assertEquals(700L, SpriteCadence.msToNextSecond(5_300L, 2_000L))
        // The anchor can be after "now" right after a tick with carried milliseconds.
        assertEquals(250L, SpriteCadence.msToNextSecond(1_000L, 1_250L))
    }
}
