package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.service.SpriteSlot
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
}
