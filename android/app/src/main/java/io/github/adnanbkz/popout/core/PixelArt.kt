package io.github.adnanbkz.popout.core

/**
 * Finds out whether a picture is pixel art, and how big its squares are, so that a pet someone
 * brings keeps its sharp edges instead of being smoothed like a photo. Works on plain colours, so
 * it is unit-tested.
 */
object PixelArt {

    /** Bigger squares than this are not a drawing, just flat areas. */
    private const val MAX_SQUARE = 32
    private const val FEW_COLOURS = 64

    /**
     * The side of the squares [pixels] is made of: 1 when it isn't made of squares. [cellsAcross]
     * and [cellsDown] frames have to keep a whole number of them.
     */
    fun squareOf(pixels: IntArray, width: Int, height: Int, cellsAcross: Int = 1, cellsDown: Int = 1): Int {
        if (pixels.all { it == pixels[0] }) return 1
        val cellW = width / cellsAcross
        val cellH = height / cellsDown
        return (MAX_SQUARE downTo 2).firstOrNull { side ->
            cellW % side == 0 && cellH % side == 0 && madeOf(side, pixels, width, height)
        } ?: 1
    }

    private fun madeOf(side: Int, pixels: IntArray, width: Int, height: Int): Boolean {
        for (y in 0 until height) {
            val top = (y / side) * side * width
            val row = y * width
            for (x in 0 until width) if (pixels[row + x] != pixels[top + x / side * side]) return false
        }
        return true
    }

    /** Few flat colours and hard edges: worth drawing without smoothing, whatever its squares are. */
    fun hasFewColours(pixels: IntArray): Boolean {
        val seen = HashSet<Int>()
        for (p in pixels) {
            // How see-through it is doesn't matter once it can't be seen.
            seen += if (p ushr 24 == 0) 0 else p
            if (seen.size > FEW_COLOURS) return false
        }
        return seen.size > 1
    }
}
