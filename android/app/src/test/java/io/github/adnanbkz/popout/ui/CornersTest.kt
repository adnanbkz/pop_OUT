package io.github.adnanbkz.popout.ui

import io.github.adnanbkz.popout.ui.kit.BoxColours
import io.github.adnanbkz.popout.ui.kit.Corners
import org.junit.Assert.assertTrue
import org.junit.Test

class CornersTest {

    @Test
    fun aBoxOfAnySizeStaysInsideItself() {
        // One lower than its own outline closed the app instead of drawing what fits.
        val colours = BoxColours(fill = "fill", line = "line", up = "up", lip = "lip")
        for (corners in Corners.entries) for (height in -12..60) for (width in intArrayOf(0, 5, 200)) {
            colours.paint(width, height, p = 6, corners) { colour, left, top, right, bottom ->
                if (right > left) {
                    val rect = "$colour $left,$top-$right,$bottom in $width x $height, $corners"
                    assertTrue(rect, left >= 0 && top >= 0 && right <= width && bottom <= height && bottom > top)
                }
            }
        }
    }
}
