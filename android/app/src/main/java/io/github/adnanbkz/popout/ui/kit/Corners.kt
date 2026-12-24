package io.github.adnanbkz.popout.ui.kit

/**
 * Round corners made of squares: how many squares each row is cut on both sides, from the edge
 * inwards. The same steps as in design/retro.css.
 */
enum class Corners(vararg val cuts: Int) {
    SQUARE,
    SMALL(2, 1),
    MEDIUM(4, 2, 1, 1),
    LARGE(6, 4, 3, 2, 1, 1);

    /**
     * Covers the shape with rectangles, for squares of [p] pixels. Only the part between [fromY] and
     * [toY] is covered, which is how one shape gets a band of another colour. A shape squeezed to
     * nothing, as the inside of a box lower than its outline, covers nothing.
     */
    inline fun cover(
        left: Int, top: Int, right: Int, bottom: Int, p: Int,
        fromY: Int = top, toY: Int = bottom,
        rect: (left: Int, top: Int, right: Int, bottom: Int) -> Unit
    ) {
        if (bottom <= top || toY <= fromY) return
        val rows = minOf(cuts.size, (bottom - top) / (2 * p))
        for (i in 0 until rows) {
            val inset = cuts[i] * p
            val y1 = (top + i * p).coerceIn(fromY, toY)
            val y2 = (top + (i + 1) * p).coerceIn(fromY, toY)
            if (y2 > y1) rect(left + inset, y1, right - inset, y2)
            val y3 = (bottom - (i + 1) * p).coerceIn(fromY, toY)
            val y4 = (bottom - i * p).coerceIn(fromY, toY)
            if (y4 > y3) rect(left + inset, y3, right - inset, y4)
        }
        val y1 = (top + rows * p).coerceIn(fromY, toY)
        val y2 = (bottom - rows * p).coerceIn(fromY, toY)
        if (y2 > y1) rect(left, y1, right, y2)
    }
}

/**
 * The colours of a box: its outline ([line], null for none), what fills it, a row of light at the
 * top ([up]) and a lip at the bottom ([lip]) that makes it look like it can be pressed.
 */
data class BoxColours<C>(val fill: C, val line: C? = null, val up: C? = null, val lip: C? = null) {

    /** Draws the box, in screens and in the floating pet's window alike. */
    inline fun paint(
        width: Int, height: Int, p: Int, corners: Corners,
        rect: (colour: C, left: Int, top: Int, right: Int, bottom: Int) -> Unit
    ) {
        val edge = if (line != null) p else 0
        if (line != null) corners.cover(0, 0, width, height, p) { l, t, r, b -> rect(line, l, t, r, b) }
        corners.cover(edge, edge, width - edge, height - edge, p) { l, t, r, b -> rect(fill, l, t, r, b) }
        if (up != null) {
            corners.cover(edge, edge, width - edge, height - edge, p, toY = edge + p) { l, t, r, b -> rect(up, l, t, r, b) }
        }
        if (lip != null) {
            corners.cover(edge, edge, width - edge, height - edge, p, fromY = height - edge - LIP * p) { l, t, r, b ->
                rect(lip, l, t, r, b)
            }
        }
    }

    companion object {
        /** How many rows of squares the lip has; a pressed button moves down by them. */
        const val LIP = 2
    }
}

/** The little tail under a bubble, nine squares wide: outline and inside, row by row. */
object BubbleTail {
    const val WIDTH = 9
    const val HEIGHT = 5
    private val outline = intArrayOf(9, 7, 5, 3, 3)
    private val inside = intArrayOf(7, 5, 3, 1, 0)

    /** [y] is where the bubble's inside ends; [down] is false for a tail that points up. */
    fun <C> paint(line: C, fill: C, left: Int, y: Int, p: Int, down: Boolean, rect: (C, Int, Int, Int, Int) -> Unit) {
        for (row in 0 until HEIGHT) {
            val top = if (down) y + row * p else y - (row + 1) * p
            fun band(colour: C, wide: Int) {
                if (wide == 0) return
                val inset = (WIDTH - wide) / 2 * p
                rect(colour, left + inset, top, left + inset + wide * p, top + p)
            }
            band(line, outline[row])
            band(fill, inside[row])
        }
    }
}
