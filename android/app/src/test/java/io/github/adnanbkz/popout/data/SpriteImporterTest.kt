package io.github.adnanbkz.popout.data

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import io.github.adnanbkz.popout.core.SpriteKind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream

/** Importing a custom pet picture, with real decoding (Robolectric native graphics). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SpriteImporterTest {

    @get:Rule
    val tmp = TemporaryFolder()

    private fun png(width: Int, height: Int, color: Int = Color.RED): ByteArray {
        val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).apply { eraseColor(color) }
        return ByteArrayOutputStream().also { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
    }

    @Test
    fun aLargeSheetIsDecodedDownSampledAndShrunkWithoutStretching() {
        val bytes = png(2048, 2560)
        val samples = mutableListOf<Int>()
        val result = SpriteImporter.prepare(
            open = { ByteArrayInputStream(bytes) },
            decode = { s, o ->
                if (!o.inJustDecodeBounds) samples += o.inSampleSize
                BitmapFactory.decodeStream(s, null, o)
            }
        )
        result as SpritePreparation.Ready
        assertEquals(SpriteKind.SHEET, result.kind)
        assertEquals(listOf(2), samples) // never decoded at full size
        assertEquals(1024, result.sheet.width)
        assertEquals(1280, result.sheet.height)
    }

    @Test
    fun aWidePictureBecomesAStillPetCenteredInEveryFrame() {
        val result = SpriteImporter.prepare(open = { ByteArrayInputStream(png(600, 300)) })
        result as SpritePreparation.Ready
        assertEquals(SpriteKind.STILL, result.kind)
        assertEquals(1024, result.sheet.width)
        assertEquals(1280, result.sheet.height)
        // Frame (col 2, row 3): empty above the picture, picture in the middle; same shape, not stretched.
        val left = 2 * 256
        val top = 3 * 256
        assertEquals(0, Color.alpha(result.sheet.getPixel(left + 128, top + 20)))
        assertEquals(Color.RED, result.sheet.getPixel(left + 128, top + 128))
    }

    @Test
    fun runningOutOfMemoryIsReportedInsteadOfCrashing() {
        val bytes = png(64, 80)
        val result = SpriteImporter.prepare(
            open = { ByteArrayInputStream(bytes) },
            decode = { s, o ->
                if (o.inJustDecodeBounds) BitmapFactory.decodeStream(s, null, o) else throw OutOfMemoryError()
            }
        )
        assertEquals(SpritePreparation.Failed(SpriteImporter.ERR_MEMORY), result)
    }

    @Test
    fun aFileThatIsNotAPictureIsRejected() {
        val result = SpriteImporter.prepare(open = { ByteArrayInputStream("hello".toByteArray()) })
        assertEquals(SpritePreparation.Failed(SpriteImporter.ERR_READ), result)
        assertEquals(SpritePreparation.Failed(SpriteImporter.ERR_READ), SpriteImporter.prepare(open = { null }))
    }

    @Test
    fun savingWritesThePngAndKeepsTheNameShort() {
        val store = LocalStore(tmp.root)
        val sheet = Bitmap.createBitmap(1024, 1280, Bitmap.Config.ARGB_8888)
        val pet = store.saveCustomSprite(sheet, "  A very long pet name indeed  ")!!
        assertEquals("A very long pet na", pet.name)
        val file = store.customSpriteFile(pet.customFileName!!)
        assertTrue(file.length() > 0)
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, opts)
        assertEquals(1024, opts.outWidth)
    }
}
