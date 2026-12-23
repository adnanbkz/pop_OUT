package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.PetMessage
import io.github.adnanbkz.popout.service.BubblePlacement
import io.github.adnanbkz.popout.service.BubbleSide
import io.github.adnanbkz.popout.service.OverlayPlacement
import io.github.adnanbkz.popout.service.isOver
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OverlayLogicTest {

    // Pet 300 x 360 px; gap 15; top inset 60; edge 20. The bubble is as tall as its text needs.
    private fun place(petX: Int, petY: Int, tall: Int, screenW: Int = 1080, screenH: Int = 2200) =
        BubblePlacement.place(
            petX, petY, 300, 360, widest = 600, leastBeside = 450, gap = 15,
            screenW = screenW, screenH = screenH, topInset = 60, edge = 20
        ) { width -> tall * 600 / width }

    private val OverlayPlacement.petX get() = windowX + petOffsetX
    private val OverlayPlacement.petY get() = windowY + petOffsetY
    private val OverlayPlacement.left get() = windowX + bubbleOffsetX
    private val OverlayPlacement.top get() = windowY + bubbleOffsetY

    @Test
    fun theBubbleGoesAboveThePetAndThePetDoesNotMove() {
        val p = place(400, 1000, tall = 250)
        assertEquals(BubbleSide.ABOVE, p.side)
        assertEquals(400 to 1000, p.petX to p.petY)
        // It sits right above the pet, centred on it.
        assertEquals(1000 - 15 - 250, p.top)
        assertEquals(400 + 150 - 300, p.left)
    }

    @Test
    fun nearTheTopTheBubbleGoesBelow() {
        val p = place(400, 100, tall = 250)
        assertEquals(BubbleSide.BELOW, p.side)
        assertEquals(100, p.petY)
        assertEquals(100 + 360 + 15, p.top)
    }

    @Test
    fun atTheScreenEdgeTheBubbleStaysOnScreenAndThePetStaysPut() {
        val right = place(780, 1000, tall = 250)
        assertEquals(1080 - 600 - 20, right.left)
        assertEquals(780, right.petX)

        val left = place(0, 1000, tall = 250)
        assertEquals(20, left.left)
        assertEquals(0, left.petX)
        assertTrue(left.petOffsetX >= 0 && left.bubbleOffsetX >= 0)
    }

    @Test
    fun onAPhoneOnItsSideEveryAnswerIsOnTheScreen() {
        // Found on the emulator: the bubble went below the pet and three of its four answers were
        // out of the screen.
        for (petX in listOf(0, 1000, 2100)) {
            val p = place(petX, 200, tall = 900, screenW = 2400, screenH = 1080)
            assertEquals(if (petX == 2100) BubbleSide.LEFT else BubbleSide.RIGHT, p.side)
            assertEquals(petX to 200, p.petX to p.petY)
            assertEquals(900, p.bubbleH)
            assertTrue(p.top >= 60 && p.top + p.bubbleH <= 1060)
            // Next to the pet, not over it.
            assertTrue(p.left + p.bubbleW <= petX || p.left >= petX + 300)
        }
    }

    @Test
    fun aBubbleThatFitsNowhereGetsTheRoomThereIsAndScrolls() {
        val beside = place(1000, 200, tall = 3000, screenW = 2400, screenH = 1080)
        assertEquals(60, beside.top)
        assertEquals(1080 - 60 - 20, beside.bubbleH)

        // Very big letters on an upright phone: there is no room beside the pet.
        val below = place(350, 300, tall = 3000)
        assertEquals(BubbleSide.BELOW, below.side)
        assertEquals(2200 - 20, below.top + below.bubbleH)
    }

    @Test
    fun aQuestionAboutAnAppGoesAwayWithTheApp() {
        val asks = PetMessage(text = "Files?", clip = "ask", pkg = "com.example.files")
        fun at(category: AppCategory, pkg: String?) = FocusSession(active = true, currentCategory = category, currentPkg = pkg)
        fun PetMessage.isOver(session: FocusSession) = isOver(session, 1_000L)
        assertFalse(asks.isOver(at(AppCategory.UNLISTED, "com.example.files")))
        assertTrue(asks.isOver(at(AppCategory.UNLISTED, "com.example.contacts")))
        assertTrue(asks.isOver(at(AppCategory.ALLOW, "com.example.editor")))
        // App Shield brings pop_OUT to the front with its question: it stays.
        assertFalse(asks.isOver(at(AppCategory.SELF, null)))
        assertFalse(asks.isOver(at(AppCategory.NEUTRAL, "com.android.launcher")))
        // What isn't about an app isn't taken away.
        assertFalse(PetMessage(text = "Half way!", clip = "happy").isOver(at(AppCategory.ALLOW, "com.example.editor")))
        // On a break nobody asks about apps.
        assertTrue(asks.isOver(at(AppCategory.UNLISTED, "com.example.files").copy(breakUntilElapsedMs = 2_000L)))
    }

    @Test
    fun theQuestionAboutAPauseGoesAwayWithThePauseAndTheMenuStays() {
        val asks = PetMessage("Still there?", "peek", answers = setOf(PetAnswer.CARRY_ON, PetAnswer.STAY_PAUSED, PetAnswer.STOP))
        val menu = PetMessage("Hello", "wave", answers = setOf(PetAnswer.OPEN_APP, PetAnswer.BREAK, PetAnswer.HIDE_PET))
        val session = FocusSession(active = true)
        assertFalse(asks.isOver(session.copy(breakUntilElapsedMs = FocusSession.OPEN_PAUSE), 1_000L))
        assertTrue(asks.isOver(session, 1_000L))
        assertFalse(menu.isOver(session, 1_000L))
    }
}
