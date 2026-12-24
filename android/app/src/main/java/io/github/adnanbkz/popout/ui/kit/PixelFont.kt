package io.github.adnanbkz.popout.ui.kit

import androidx.annotation.FontRes
import io.github.adnanbkz.popout.R
import kotlin.math.roundToInt

/**
 * The three Jersey fonts are drawn on a grid, like the pets: [squaresPerEm] squares in the height
 * of the letters. They only look right when each of those squares is a whole number of pixels.
 */
enum class PixelFont(@param:FontRes val res: Int, private val unitsPerEm: Int, private val unitsPerSquare: Int) {
    BODY(R.font.jersey10, 1400, 75),
    TITLE(R.font.jersey15, 1350, 50),
    DIGITS(R.font.jersey20, 1292, 38);

    private val squaresPerEm: Float get() = unitsPerEm.toFloat() / unitsPerSquare

    /** How many pixels each square takes when the letters should be about [wantedPx] tall. */
    fun squarePx(wantedPx: Float): Int = (wantedPx / squaresPerEm).roundToInt().coerceAtLeast(1)

    /** The size nearest to [wantedPx] at which the squares are even. */
    fun evenPx(wantedPx: Float): Float = squarePx(wantedPx) * squaresPerEm
}
