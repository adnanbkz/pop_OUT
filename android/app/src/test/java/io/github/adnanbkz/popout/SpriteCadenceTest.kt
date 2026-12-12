package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.SpriteCadence
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.Mood
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
    fun thePetKeepsStillWhenAskedOrWhenAndroidAnimationsAreOff() {
        assertFalse(SpriteCadence.reduceMotion(systemAnimatorScale = 1f, calmPet = false))
        assertTrue(SpriteCadence.reduceMotion(systemAnimatorScale = 1f, calmPet = true))
        assertTrue(SpriteCadence.reduceMotion(systemAnimatorScale = 0f, calmPet = false))
        // A slower (not zero) scale is a speed preference, not "no motion".
        assertFalse(SpriteCadence.reduceMotion(systemAnimatorScale = 0.5f, calmPet = false))
    }

    @Test
    fun calmPetIsSavedAndOldFilesStayAnimated() {
        val calm = StateCodec.defaultState().let { it.copy(settings = it.settings.copy(calmPet = true)) }
        assertTrue(StateCodec.decode(StateCodec.encode(calm)).settings.calmPet)
        // A file saved before this setting existed has no "calmPet" key.
        val legacy = JSONObject(StateCodec.encode(calm))
        legacy.getJSONObject("settings").remove("calmPet")
        assertFalse(StateCodec.decode(legacy.toString()).settings.calmPet)
    }

    @Test
    fun theTimerWakesExactlyWhenTheShownSecondChanges() {
        assertEquals(1_000L, SpriteCadence.msToNextSecond(5_000L, 2_000L))
        assertEquals(700L, SpriteCadence.msToNextSecond(5_300L, 2_000L))
        // The anchor can be after "now" right after a tick with carried milliseconds.
        assertEquals(250L, SpriteCadence.msToNextSecond(1_000L, 1_250L))
    }
}
