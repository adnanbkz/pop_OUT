package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.pets.Pace
import io.github.adnanbkz.popout.core.pets.Pet
import io.github.adnanbkz.popout.core.pets.PetBook
import io.github.adnanbkz.popout.core.pets.PetPlayer
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.CustomPet
import java.io.File
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** How a pet moves, with a clock moved by the test. A pet at rest must cost nothing. */
class PetPlayerTest {

    private val book = PetBook.parse(File("../../pets/atlas/pets.json").readText())
    private val mofle = book.first
    private val nova = book.pets[1]

    private var now = 0L

    /** The one delayed step there may be: when, and what. */
    private var step: Pair<Long, () -> Unit>? = null
    private val shown = mutableListOf<Pair<Long, Pair<Int, Int>>>()

    private val player = PetPlayer(
        schedule = { delayMs, action ->
            assertNull("never two steps at once", step)
            assertTrue("$delayMs ms", delayMs > 0)
            val mine = (now + delayMs) to action
            step = mine
            val cancel: () -> Unit = { if (step === mine) step = null }
            cancel
        },
        random = Random(7),
        show = { row, column -> shown += now to (row to column) }
    )

    /** Lets [ms] go by; returns how many times it woke up. */
    private fun pass(ms: Long): Int {
        val end = now + ms
        var wakes = 0
        while (true) {
            val (at, action) = step?.takeIf { it.first <= end } ?: break
            now = at
            step = null
            wakes++
            action()
        }
        now = end
        return wakes
    }

    private fun length(pet: Pet, clip: String) = pet.clip(clip).ms.sum()

    @Test
    fun aPetOverOtherAppsHardlyMoves() {
        player.live(mofle, "work", Pace.CALM)
        pass(length(mofle, "work"))
        // It rests at least nine seconds before each small habit.
        val rests = mutableListOf<Long>()
        repeat(30) {
            assertEquals("work", player.playing)
            rests += step!!.first - now
            now = step!!.first
            step!!.second.let { action -> step = null; action() }
            while (step!!.first - now < Pace.CALM.restFrom) pass(step!!.first - now)
        }
        assertTrue("$rests", rests.all { it in Pace.CALM.restFrom..Pace.CALM.restTo })
    }

    @Test
    fun aPetOnTheScreenRestsLessButAlwaysRests() {
        player.live(mofle)
        var rests = 0
        repeat(2_000) {
            val wait = step!!.first - now
            assertTrue("$wait ms", wait <= 5_000)
            if (player.playing == "idle" && wait >= Pace.LIVELY.restFrom) rests++
            pass(wait)
        }
        assertTrue("$rests rests", rests > 100)
    }

    @Test
    fun somethingDoneOnceGoesBackToWhatItWasDoing() {
        player.live(mofle, "work")
        player.play(mofle, "pat", back = true)
        assertEquals("pat", player.playing)
        pass(length(mofle, "pat"))
        assertEquals("work", player.playing)
        assertEquals(mofle.clip("work").row to 0, shown.last().second)
    }

    @Test
    fun aClipThatDoesNotRepeatStaysOnItsLastDrawing() {
        player.play(mofle, "bye")
        pass(60_000)
        assertEquals(mofle.clip("bye").row to mofle.clip("bye").ms.lastIndex, shown.last().second)
        assertNull("nothing left to do", step)
    }

    @Test
    fun nothingRunsWhileNobodyCanSeeIt() {
        // Screen off, or the app in the background.
        player.live(mofle, "work")
        pass(500)
        player.hold(true)
        assertNull(step)
        assertEquals(0, pass(3_600_000))
        // Whatever it is asked to do meanwhile waits too.
        player.play(mofle, "wave", back = true)
        assertNull(step)
        player.hold(false)
        assertEquals("wave", player.playing)
        assertTrue(pass(length(mofle, "wave")) > 0)
        assertEquals("work", player.playing)
    }

    @Test
    fun aStillPetShowsTheDrawingThatSaysTheMost() {
        player.still = true
        player.live(mofle, "work")
        // Hands on the task, not the first frame of the movement.
        val work = mofle.clip("work")
        assertEquals(work.row to work.ms.size / 2, shown.last().second)
        assertNull("it doesn't move at all", step)

        // A pat still gets an answer: one drawing for a moment, then back.
        player.play(mofle, "pat", back = true)
        val pat = mofle.clip("pat")
        assertEquals(pat.row to pat.ms.size / 2, shown.last().second)
        assertEquals(1, pass(PetPlayer.STILL_POSE_MS))
        assertEquals("work", player.playing)
        assertNull(step)
        // Resting is standing there.
        player.live(mofle, "idle")
        assertEquals(mofle.clip("idle").row to 0, shown.last().second)
    }

    @Test
    fun askingForTheSameAgainDoesNotStartItOver() {
        // The floating pet is told what it is doing every time anything changes.
        player.live(mofle, "work", Pace.CALM)
        pass(700)
        val drawings = shown.size
        val pending = step
        player.live(mofle, "work", Pace.CALM)
        assertEquals(drawings, shown.size)
        assertTrue(pending === step)
        // Another pet is another story.
        player.live(nova, "work", Pace.CALM)
        assertTrue(shown.size > drawings)
    }

    @Test
    fun aStoppedPlayerForgetsThePet() {
        player.live(mofle)
        player.stop()
        assertNull(step)
        assertEquals("", player.playing)
    }

    @Test
    fun aBroughtPetWithFiveMoodsCanBeAskedForAnything() {
        val mine = Pet.imported(CustomPet("custom_1", "Mochi", "custom_1.png"), "custom_1.png")
        assertTrue(mine.isMine)
        val every = mofle.clips.keys + "signature" + "something new"
        for (clip in every) assertTrue(clip, mine.clip(clip).row in 0 until 5)
        assertEquals(mine.clip("happy"), mine.clip("wave"))
        assertEquals(mine.clip("alert"), mine.clip("tap"))
        assertEquals(mine.clip("annoyed"), mine.clip("upset"))
        assertEquals(mine.clip("celebrate"), mine.clip(Pet.SIGNATURE))
        player.live(mine, "work")
        pass(30_000)
    }

    @Test
    fun theChoiceOfAStillPetIsKept() {
        val state = StateCodec.defaultState()
        assertFalse(state.settings.calmPet)
        val still = state.copy(settings = state.settings.copy(calmPet = true))
        assertTrue(StateCodec.decode(StateCodec.encode(still)).settings.calmPet)
    }
}
