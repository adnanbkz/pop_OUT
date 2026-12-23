package io.github.adnanbkz.popout.core.pets

import kotlin.random.Random

/** How much a pet moves on its own: LIVELY on a screen somebody is looking at, CALM over other apps. */
enum class Pace(val restFrom: Long, val restTo: Long) {
    LIVELY(300, 2_500),
    CALM(9_000, 24_000)
}

/**
 * How a pet lives, frame by frame: the same rules as pets/player.ts.
 *
 * [live] leaves it to itself: it rests, and now and then does something small. [play] makes it do
 * one thing. There is never more than one delayed step ([schedule] returns how to cancel it), and
 * none at all while it is held ([hold]) or stays still, so a pet at rest costs nothing.
 */
class PetPlayer(
    private val schedule: (delayMs: Long, step: () -> Unit) -> () -> Unit,
    private val random: Random = Random.Default,
    /** Row and column of the drawing to show now. */
    private val show: (row: Int, column: Int) -> Unit
) {
    private data class Life(val base: String, val pace: Pace)

    private var pet: Pet? = null
    private var life: Life? = null
    private var column = 0
    private var left = 0
    private var held = false
    private var cancel: (() -> Unit)? = null

    /** The clip on screen. */
    var playing: String = ""
        private set

    /** Animations are off: no movement, only the drawing that says the most. */
    var still: Boolean = false
        set(value) {
            if (field == value) return
            field = value
            if (pet == null) return
            column = if (value) tellingFrame(playing) else 0
            draw()
        }

    /** Rest in [base] and do something small now and then. */
    fun live(pet: Pet, base: String = "idle", pace: Pace = Pace.LIVELY) {
        val next = Life(base, pace)
        if (isShowing(pet) && life == next) return
        life = next
        start(pet, base, if (pace == Pace.CALM) 1 else 2)
    }

    /**
     * Plays [name] once, or for ever when it loops. With [back] it then goes on living as before;
     * otherwise it stays on the last drawing.
     */
    fun play(pet: Pet, name: String, back: Boolean = false, times: Int? = null) {
        if (!back) {
            if (isShowing(pet) && life == null && playing == name && times == null) return
            life = null
        }
        val forEver = pet.clip(name).loop && !back
        start(pet, name, times ?: if (forEver) Int.MAX_VALUE else 1)
    }

    /** Nobody can see it (screen off, app in the background): freeze it where it is. */
    fun hold(on: Boolean) {
        if (held == on) return
        held = on
        if (pet != null) draw()
    }

    fun stop() {
        cancelStep()
        pet = null
        life = null
        playing = ""
    }

    private fun isShowing(other: Pet) = pet?.id == other.id && pet?.sheet == other.sheet

    private fun start(next: Pet, name: String, times: Int) {
        pet = next
        playing = name
        left = times
        column = if (still) tellingFrame(name) else 0
        draw()
    }

    /** Shows the drawing of now and waits for the next one, if there is one. */
    private fun draw() {
        cancelStep()
        val pet = pet ?: return
        val clip = pet.clip(playing)
        show(clip.row, column)
        if (held) return
        if (still) {
            // Something it did for a moment still has to end: then it goes back to resting.
            val base = life?.base ?: return
            if (playing != base) cancel = schedule(STILL_POSE_MS) { rest(base) }
            return
        }
        if (left > 0) cancel = schedule(clip.ms[column]) { next(clip) }
        else life?.let { cancel = schedule(random.nextLong(it.pace.restFrom, it.pace.restTo)) { habit() } }
    }

    private fun next(clip: Clip) {
        if (column + 1 < clip.ms.size) {
            column++
            return draw()
        }
        if (left != Int.MAX_VALUE) left--
        val base = life?.base
        when {
            left > 0 -> column = 0
            base != null -> return rest(base)
        }
        draw()
    }

    /** Back to the resting drawing until the next habit. */
    private fun rest(base: String) {
        playing = base
        left = 0
        column = if (still) tellingFrame(base) else 0
        draw()
    }

    private fun habit() {
        val pet = pet ?: return
        val base = life?.base ?: return
        val habits = HABITS[base] ?: listOf(base)
        val name = habits[random.nextInt(habits.size)]
        start(pet, name, if (name == base) 3 else 1)
    }

    /** The drawing that says what a clip is about when nothing may move. */
    private fun tellingFrame(name: String): Int =
        if (name in RESTING) 0 else (pet?.clip(name)?.ms?.size ?: 0) / 2

    private fun cancelStep() {
        cancel?.invoke()
        cancel = null
    }

    companion object {
        /** How long a still pet keeps a pose (after a pat, say) before it rests again. */
        const val STILL_POSE_MS = 1_200L

        private val RESTING = setOf("idle", "sit", "sleep")

        /** What a pet does now and then while it rests in a clip. Repeated ones are more likely. */
        private val HABITS = mapOf(
            "idle" to listOf("blink", "blink", "blink", "look", "look", "curious", "stretch", Pet.SIGNATURE),
            "work" to listOf("work", "work", "work", "blink", "look"),
            "sit" to listOf("sit", "sit", "look")
        )
    }
}
