package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.Mood

/**
 * How often the pet's sprite changes frame, shared by the in-app pet and the floating pet.
 * Pure, so the battery-relevant rules are unit-tested.
 */
object SpriteCadence {

    /** After each idle cycle the pet rests on its first frame instead of looping nonstop. */
    const val IDLE_REST_MS = 2_400L

    fun frameMs(mood: Mood): Long = when (mood) {
        Mood.CELEBRATE -> 105L
        Mood.HAPPY -> 120L
        Mood.ALERT, Mood.ANNOYED -> 130L
        Mood.IDLE -> 160L
    }

    /**
     * How long to keep [shownFrame] on screen before the next one, or null to not animate at all
     * (when the user turned animations off in Android's settings).
     */
    fun delayAfterFrame(mood: Mood, shownFrame: Int, reducedMotion: Boolean): Long? = when {
        reducedMotion -> null
        mood == Mood.IDLE && shownFrame == 0 -> IDLE_REST_MS
        else -> frameMs(mood)
    }

    /**
     * Whether the pet keeps still: when the user asked for a calm pet, or turned animations off
     * in Android (animator duration scale 0, under Accessibility or Developer options).
     */
    fun reduceMotion(systemAnimatorScale: Float, calmPet: Boolean): Boolean =
        calmPet || systemAnimatorScale == 0f

    /** How long a pat shows the happy pose when the pet keeps still (no bounce, no hearts). */
    const val STILL_PAT_MS = 700L

    /** Milliseconds until the timer's shown second changes, so the clock wakes once per change. */
    fun msToNextSecond(nowElapsedMs: Long, secondAnchorElapsedMs: Long): Long =
        1_000L - Math.floorMod(nowElapsedMs - secondAnchorElapsedMs, 1_000L)
}
