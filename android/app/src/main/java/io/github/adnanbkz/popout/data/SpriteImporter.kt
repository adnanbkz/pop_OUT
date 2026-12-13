package io.github.adnanbkz.popout.data

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import androidx.annotation.WorkerThread
import androidx.core.graphics.createBitmap
import androidx.core.graphics.scale
import io.github.adnanbkz.popout.core.SpriteImportRules
import io.github.adnanbkz.popout.core.SpriteKind
import io.github.adnanbkz.popout.core.SpriteSampling
import java.io.InputStream

/** The result of reading a picked picture, before anything is saved. */
sealed interface SpritePreparation {
    /** Ready to preview and save: [sheet] is already a 4 × 5 sheet. */
    data class Ready(val sheet: Bitmap, val kind: SpriteKind) : SpritePreparation

    /** Could not be used; [reasonKey] is an I18n key explaining why. */
    data class Failed(val reasonKey: String) : SpritePreparation
}

/**
 * Turns a picked picture into a sprite sheet, off the main thread and without loading a huge
 * photo at full size: it reads the size first, then decodes a down-sampled copy.
 */
object SpriteImporter {
    const val ERR_READ = "sprite_err_read"
    const val ERR_MEMORY = "sprite_err_memory"

    @WorkerThread
    fun prepare(
        open: () -> InputStream?,
        decode: (InputStream, BitmapFactory.Options) -> Bitmap? = { s, o -> BitmapFactory.decodeStream(s, null, o) }
    ): SpritePreparation = try {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        open()?.use { decode(it, bounds) }
        val width = bounds.outWidth
        val height = bounds.outHeight
        if (width <= 0 || height <= 0) {
            SpritePreparation.Failed(ERR_READ)
        } else {
            val kind = SpriteImportRules.kindOf(width, height)
            val (targetW, targetH) = SpriteImportRules.targetSize(width, height, kind)
            val options = BitmapFactory.Options().apply {
                inSampleSize = SpriteImportRules.sampleSize(width, height, targetW, targetH)
            }
            val decoded = open()?.use { decode(it, options) }
            if (decoded == null) {
                SpritePreparation.Failed(ERR_READ)
            } else {
                val sheet = when (kind) {
                    SpriteKind.SHEET -> scaledTo(decoded, targetW, targetH)
                    SpriteKind.STILL -> stillSheet(decoded)
                }
                SpritePreparation.Ready(sheet, kind)
            }
        }
    } catch (_: OutOfMemoryError) {
        SpritePreparation.Failed(ERR_MEMORY)
    } catch (_: Throwable) {
        SpritePreparation.Failed(ERR_READ)
    }

    private fun scaledTo(bitmap: Bitmap, width: Int, height: Int): Bitmap {
        if (bitmap.width == width && bitmap.height == height) return bitmap
        val scaled = bitmap.scale(width, height, filter = true)
        if (scaled !== bitmap) bitmap.recycle()
        return scaled
    }

    /** One picture repeated in all 20 frames, so it shows as a still pet in every mood. */
    private fun stillSheet(picture: Bitmap): Bitmap {
        val cell = SpriteImportRules.CELL
        val sheet = createBitmap(cell * SpriteSampling.COLS, cell * SpriteSampling.ROWS)
        val canvas = Canvas(sheet)
        val paint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
        val place = SpriteImportRules.stillPlacement(picture.width, picture.height)
        val src = Rect(0, 0, picture.width, picture.height)
        val dst = Rect()
        for (row in 0 until SpriteSampling.ROWS) {
            for (col in 0 until SpriteSampling.COLS) {
                val left = col * cell + place.left
                val top = row * cell + place.top
                dst.set(left, top, left + place.width, top + place.height)
                canvas.drawBitmap(picture, src, dst, paint)
            }
        }
        picture.recycle()
        return sheet
    }
}
