package io.github.adnanbkz.popout.core

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

/** What a picked picture is: a 4 × 5 sprite sheet, or one picture to show as a still pet. */
enum class SpriteKind { SHEET, STILL }

/** A rectangle in pixels (left, top, width, height), kept plain for unit tests. */
data class PixelBox(val left: Int, val top: Int, val width: Int, val height: Int)

/** Pure sizing rules for importing a custom pet picture. */
object SpriteImportRules {
    /** Saved sheets are at most the size of the bundled ones: 4 × 5 frames of 256 px. */
    const val MAX_W = 1024
    const val MAX_H = 1280
    const val CELL = 256
    /** Longest pet name, so it fits on the pet cards. */
    const val MAX_NAME = 18

    // A sheet may be a few pixels off 4:5 (cropping, odd frame sizes) and still slice cleanly.
    private const val RATIO_TOLERANCE = 0.03

    fun kindOf(width: Int, height: Int): SpriteKind {
        if (width < SpriteSampling.COLS || height < SpriteSampling.ROWS) return SpriteKind.STILL
        val ratio = width.toDouble() / height
        val sheetRatio = SpriteSampling.COLS.toDouble() / SpriteSampling.ROWS
        return if (abs(ratio - sheetRatio) / sheetRatio <= RATIO_TOLERANCE) SpriteKind.SHEET else SpriteKind.STILL
    }

    /**
     * Scales (width, height) down to fit inside (maxW, maxH) keeping its shape. Never scales up.
     * (The old import clamped width and height separately, which stretched pictures.)
     */
    fun fitWithin(width: Int, height: Int, maxW: Int, maxH: Int): Pair<Int, Int> {
        if (width <= maxW && height <= maxH) return width to height
        val scale = minOf(maxW.toDouble() / width, maxH.toDouble() / height)
        return max(1, (width * scale).roundToInt()) to max(1, (height * scale).roundToInt())
    }

    /** The largest power-of-two `inSampleSize` that still decodes at least (targetW, targetH). */
    fun sampleSize(width: Int, height: Int, targetW: Int, targetH: Int): Int {
        var sample = 1
        while (width / (sample * 2) >= targetW && height / (sample * 2) >= targetH) sample *= 2
        return sample
    }

    /** The size to decode the picture at before building the saved sheet. */
    fun targetSize(width: Int, height: Int, kind: SpriteKind): Pair<Int, Int> = when (kind) {
        SpriteKind.SHEET -> fitWithin(width, height, MAX_W, MAX_H)
        SpriteKind.STILL -> fitWithin(width, height, CELL, CELL)
    }

    /** Where a still picture of (width, height) sits in a square frame: centered, shape kept. */
    fun stillPlacement(width: Int, height: Int): PixelBox {
        val (w, h) = if (width >= height) {
            CELL to max(1, (height * CELL.toDouble() / width).roundToInt())
        } else {
            max(1, (width * CELL.toDouble() / height).roundToInt()) to CELL
        }
        return PixelBox((CELL - w) / 2, (CELL - h) / 2, w, h)
    }

    /** "Pet 3" in the app's language. */
    fun defaultName(template: String, number: Int): String = template.replace("{n}", number.toString())
}
