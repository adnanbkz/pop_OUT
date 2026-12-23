package io.github.adnanbkz.popout

import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.PixelBox
import io.github.adnanbkz.popout.core.SpriteImportRules
import io.github.adnanbkz.popout.core.SpriteKind
import io.github.adnanbkz.popout.model.Lang
import org.junit.Assert.assertEquals
import org.junit.Test

class SpriteImportRulesTest {

    @Test
    fun only4By5PicturesAreTreatedAsSpriteSheets() {
        assertEquals(SpriteKind.SHEET, SpriteImportRules.kindOf(1024, 1280))
        assertEquals(SpriteKind.SHEET, SpriteImportRules.kindOf(128, 160))
        // A few pixels off (cropped export) still slices fine.
        assertEquals(SpriteKind.SHEET, SpriteImportRules.kindOf(1000, 1262))
        // A square photo or a wide screenshot is not a sheet: it would be cut into strange pieces.
        assertEquals(SpriteKind.STILL, SpriteImportRules.kindOf(2048, 2048))
        assertEquals(SpriteKind.STILL, SpriteImportRules.kindOf(1920, 1080))
        assertEquals(SpriteKind.STILL, SpriteImportRules.kindOf(3, 3))
    }

    @Test
    fun bigPicturesShrinkKeepingTheirShape() {
        // The old import clamped each side separately: 2048 x 2048 became a stretched 1024 x 1280.
        assertEquals(1024 to 1024, SpriteImportRules.fitWithin(2048, 2048, 1024, 1280))
        assertEquals(1024 to 1280, SpriteImportRules.fitWithin(4096, 5120, 1024, 1280))
        // Small pictures are never blown up.
        assertEquals(400 to 500, SpriteImportRules.fitWithin(400, 500, 1024, 1280))
    }

    @Test
    fun hugePhotosAreDecodedDownSampled() {
        assertEquals(4, SpriteImportRules.sampleSize(4096, 5120, 1024, 1280))
        assertEquals(2, SpriteImportRules.sampleSize(3000, 3750, 1024, 1280))
        assertEquals(1, SpriteImportRules.sampleSize(1024, 1280, 1024, 1280))
        // A 12 MP photo used as a still pet only needs a 256 px picture.
        val (w, h) = SpriteImportRules.targetSize(4000, 3000, SpriteKind.STILL)
        assertEquals(256 to 192, w to h)
        assertEquals(8, SpriteImportRules.sampleSize(4000, 3000, w, h))
    }

    @Test
    fun aStillPictureIsCenteredInItsFrame() {
        assertEquals(PixelBox(0, 64, 256, 128), SpriteImportRules.stillPlacement(400, 200))
        assertEquals(PixelBox(64, 0, 128, 256), SpriteImportRules.stillPlacement(200, 400))
        assertEquals(PixelBox(0, 0, 256, 256), SpriteImportRules.stillPlacement(90, 90))
    }

    @Test
    fun theDefaultNameIsInTheAppLanguage() {
        assertEquals("Mascota 3", I18n.t(Lang.ES, "petNumber", "n" to 3))
    }

    @Test
    fun aDrawingStandsOnTheFloorAndPixelArtOnlyGrowsInWholeSteps() {
        // 48 squares in a box of 200 pixels: four pixels each, in the middle, feet on the floor.
        assertEquals(PixelBox(4, 8, 192, 192), SpriteImportRules.frameIn(200, 48, 48, sharp = true))
        assertEquals(PixelBox(0, 0, 200, 200), SpriteImportRules.frameIn(200, 48, 48, sharp = false))
        // Bigger than the box: it has to shrink, whatever it is.
        assertEquals(PixelBox(0, 0, 100, 100), SpriteImportRules.frameIn(100, 256, 256, sharp = true))
    }
}
