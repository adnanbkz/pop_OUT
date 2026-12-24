package io.github.adnanbkz.popout.data

import android.graphics.Bitmap
import androidx.core.graphics.scale
import io.github.adnanbkz.popout.core.PixelArt

/** Pixel art often comes blown up, each of its squares many pixels wide. */
internal object PixelPicture {

    /**
     * [picture] at its own size, one pixel per square, so it can be drawn sharp at any size; or null
     * when it isn't made of even squares. [columns] and [rows] frames keep a whole number of them.
     */
    fun reduced(picture: Bitmap, columns: Int, rows: Int): Bitmap? {
        val side = PixelArt.squareOf(picture.colours(), picture.width, picture.height, columns, rows)
        val whole = picture.width % (side * columns) == 0 && picture.height % (side * rows) == 0
        if (side == 1 || !whole) return null
        return picture.scale(picture.width / side, picture.height / side, filter = false)
    }

    fun hasFewColours(picture: Bitmap): Boolean = PixelArt.hasFewColours(picture.colours())

    private fun Bitmap.colours() = IntArray(width * height).also { getPixels(it, 0, width, 0, 0, width, height) }
}
