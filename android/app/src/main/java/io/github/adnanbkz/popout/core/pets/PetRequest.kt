package io.github.adnanbkz.popout.core.pets

import io.github.adnanbkz.popout.core.SpriteImportRules

/**
 * What to ask an image AI for, so that its picture works as a pet. The person copies it: pop_OUT
 * talks to none. In English, which is what those tools understand best.
 */
object PetRequest {

    fun text(name: String, looks: String): String {
        val cell = SpriteImportRules.CELL
        val columns = SpriteImportRules.COLS
        val rows = SpriteImportRules.ROWS
        return """
            Create a 2D sprite sheet of a single character for a small pet app.

            CHARACTER: "${name.trim().ifEmpty { "Pet" }}" — ${looks.trim().ifEmpty { "a cute small mascot" }}.

            STRICT LAYOUT (very important, the app cuts the image automatically):
            - One PNG image, exactly ${cell * columns} × ${cell * rows} pixels, fully TRANSPARENT background (no white, no checkerboard, no scenery).
            - A grid of $columns columns × $rows rows. Every cell is exactly $cell × $cell px.
            - No borders, lines, labels, numbers or text anywhere in the image.
            - Same character, same size, same colours and same art style in every cell.
            - Keep the character centred in each cell, feet near the bottom, with ~16 px of empty margin on every side. Nothing may cross into a neighbouring cell.
            - Each row is a short looping animation: the $columns cells from left to right are consecutive frames, so changes between frames must be small and smooth.

            ROWS (top to bottom):
            1. IDLE — calm, gentle breathing / blinking.
            2. HAPPY — smiling, small bounce.
            3. ALERT — surprised, eyes wide, one hand raised like "hey!".
            4. ANNOYED — frowning, arms crossed or tapping foot, a little impatient (cute, never aggressive).
            5. CELEBRATE — jumping with joy, arms up, maybe small sparkles close to the body.

            STYLE: pixel art with big square pixels (each one 8 × 8 px), few flat colours, dark outline, bold readable silhouette that works at a small size.
        """.trimIndent()
    }
}
