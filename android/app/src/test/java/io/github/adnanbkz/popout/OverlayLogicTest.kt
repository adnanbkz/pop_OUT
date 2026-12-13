package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.service.BubblePlacement
import io.github.adnanbkz.popout.service.SpriteSlot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OverlayLogicTest {

    @Test
    fun newSpriteViewAlwaysGetsABitmapEvenForTheSamePet() {
        // First session: nothing loaded yet.
        assertTrue(SpriteSlot.needsBitmap(loadedPetId = "", requestedPetId = "pip", viewHasBitmap = false))
        // Same view, same pet: no need to decode the sheet again.
        assertFalse(SpriteSlot.needsBitmap(loadedPetId = "pip", requestedPetId = "pip", viewHasBitmap = true))
        // Second session after hide(): a fresh, empty view for the same pet must still be filled.
        assertTrue(SpriteSlot.needsBitmap(loadedPetId = "pip", requestedPetId = "pip", viewHasBitmap = false))
        // Pet changed while visible.
        assertTrue(SpriteSlot.needsBitmap(loadedPetId = "pip", requestedPetId = "miso", viewHasBitmap = true))
    }

    // Screen 1080 x 2200 px; pet column 300 x 360 px; bubble 600 x 250 px; gap 15; top inset 60; edge 20.

    @Test
    fun theBubbleGoesAboveThePetAndThePetDoesNotMove() {
        val p = BubblePlacement.place(400, 1000, 300, 360, 600, 250, 15, 1080, 2200, 60, 20)
        assertTrue(p.bubbleAbove)
        // The pet keeps its exact screen position.
        assertEquals(400, p.windowX + p.petOffsetX)
        assertEquals(1000, p.windowY + p.petOffsetY)
        // The bubble sits right above it, centred on it.
        assertEquals(1000 - 15 - 250, p.windowY + p.bubbleOffsetY)
        assertEquals(400 + 150 - 300, p.windowX + p.bubbleOffsetX)
    }

    @Test
    fun nearTheTopTheBubbleGoesBelow() {
        val p = BubblePlacement.place(400, 100, 300, 360, 600, 250, 15, 1080, 2200, 60, 20)
        assertFalse(p.bubbleAbove)
        assertEquals(100, p.windowY + p.petOffsetY)
        assertEquals(100 + 360 + 15, p.windowY + p.bubbleOffsetY)
    }

    @Test
    fun atTheScreenEdgeTheBubbleStaysOnScreenAndThePetStaysPut() {
        val right = BubblePlacement.place(780, 1000, 300, 360, 600, 250, 15, 1080, 2200, 60, 20)
        assertEquals(1080 - 600 - 20, right.windowX + right.bubbleOffsetX)
        assertEquals(780, right.windowX + right.petOffsetX)

        val left = BubblePlacement.place(0, 1000, 300, 360, 600, 250, 15, 1080, 2200, 60, 20)
        assertEquals(20, left.windowX + left.bubbleOffsetX)
        assertEquals(0, left.windowX + left.petOffsetX)
        assertTrue(left.petOffsetX >= 0 && left.bubbleOffsetX >= 0)
    }
}
