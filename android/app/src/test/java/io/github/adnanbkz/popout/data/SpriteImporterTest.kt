package io.github.adnanbkz.popout.data

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import io.github.adnanbkz.popout.core.SpriteKind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
        return png(Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).apply { eraseColor(color) })
    }

    /** A picture with a soft change of colour everywhere, like a photo. */
    private fun photo(width: Int, height: Int): ByteArray {
        val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val sky = LinearGradient(0f, 0f, width.toFloat(), height.toFloat(), Color.RED, Color.BLUE, Shader.TileMode.CLAMP)
        Canvas(bmp).drawPaint(Paint().apply { shader = sky })
        return png(bmp)
    }

    private fun png(bmp: Bitmap): ByteArray =
        ByteArrayOutputStream().also { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()

    /** Pixel art: a chequered drawing of [columns] x [rows] squares, each [zoom] pixels wide. */
    private fun drawing(columns: Int, rows: Int, zoom: Int): Bitmap {
        val bmp = Bitmap.createBitmap(columns * zoom, rows * zoom, Bitmap.Config.ARGB_8888)
        for (y in 0 until bmp.height) for (x in 0 until bmp.width) {
            bmp.setPixel(x, y, if ((x / zoom + y / zoom) % 2 == 0) Color.RED else Color.BLACK)
        }
        return bmp
    }

    @Test
    fun aLargeSheetIsDecodedDownSampledAndShrunkWithoutStretching() {
        val bytes = photo(2048, 2560)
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
        assertFalse("a photo is smoothed", result.sharp)
    }

    @Test
    fun aWidePictureBecomesAStillPetCenteredInEveryFrame() {
        val result = SpriteImporter.prepare(open = { ByteArrayInputStream(photo(600, 300)) })
        result as SpritePreparation.Ready
        assertEquals(SpriteKind.STILL, result.kind)
        assertEquals(1024, result.sheet.width)
        assertEquals(1280, result.sheet.height)
        // Frame (col 2, row 3): empty above the picture, picture in the middle; same shape, not stretched.
        val left = 2 * 256
        val top = 3 * 256
        assertEquals(0, Color.alpha(result.sheet.getPixel(left + 128, top + 20)))
        assertEquals(255, Color.alpha(result.sheet.getPixel(left + 128, top + 128)))
    }

    @Test
    fun pixelArtKeepsItsSquaresSharp() {
        // Seen on the emulator: a pixel pet brought by the person came out blurred.
        val sheet = drawing(columns = 4 * 16, rows = 5 * 16, zoom = 8)
        val result = SpriteImporter.prepare(open = { ByteArrayInputStream(png(sheet)) }) as SpritePreparation.Ready
        assertEquals(SpriteKind.SHEET, result.kind)
        assertTrue(result.sharp)
        // One pixel for each square, with the two colours it had and none in between.
        assertEquals(listOf(64, 80), listOf(result.sheet.width, result.sheet.height))
        assertEquals(Color.RED, result.sheet.getPixel(0, 0))
        assertEquals(Color.BLACK, result.sheet.getPixel(1, 0))
    }

    @Test
    fun aTinyPictureDoesNotCrash() {
        // Review P3: a sheet smaller than its own grid had frames of no pixels.
        for ((w, h) in listOf(1 to 1, 1 to 2, 3 to 4, 4 to 5, 2 to 300)) {
            val result = SpriteImporter.prepare(open = { ByteArrayInputStream(png(Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888))) })
            if (result is SpritePreparation.Ready) {
                assertTrue("$w x $h", result.sheet.width >= 4 && result.sheet.height >= 5)
            }
        }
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
        val file = store.customSpriteFile(pet.fileName)
        assertTrue(file.length() > 0)
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, opts)
        assertEquals(1024, opts.outWidth)
    }
}
