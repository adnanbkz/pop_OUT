package io.github.adnanbkz.popout.core

/** Sizing rules for 4 × 5 pet sprite sheets (4 frames per row, one row per mood). */
object SpriteSampling {
    const val COLS = 4
    const val ROWS = 5

    /**
     * The largest power-of-two `inSampleSize` that still leaves every frame at least [framePx]
     * wide and tall, so a small pet card doesn't hold a full-size 1024 × 1280 sheet in memory.
     */
    fun sampleSize(sheetW: Int, sheetH: Int, framePx: Int): Int {
        if (sheetW <= 0 || sheetH <= 0 || framePx <= 0) return 1
        val frameW = sheetW / COLS
        val frameH = sheetH / ROWS
        var sample = 1
        while (frameW / (sample * 2) >= framePx && frameH / (sample * 2) >= framePx) sample *= 2
        return sample
    }
}
