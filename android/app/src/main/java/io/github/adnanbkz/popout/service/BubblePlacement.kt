package io.github.adnanbkz.popout.service

import kotlin.math.max
import kotlin.math.min

/** Where the bubble is, seen from the pet. */
internal enum class BubbleSide { ABOVE, BELOW, LEFT, RIGHT }

/** Where the overlay window, the pet and the speech bubble go. Offsets are inside the window. */
internal data class OverlayPlacement(
    val windowX: Int,
    val windowY: Int,
    val petOffsetX: Int,
    val petOffsetY: Int,
    val bubbleOffsetX: Int,
    val bubbleOffsetY: Int,
    val bubbleW: Int,
    val bubbleH: Int,
    val side: BubbleSide
)

/** Pure layout math for the speech bubble, kept apart so it can be unit-tested. */
internal object BubblePlacement {
    /**
     * Keeps the pet at ([petX], [petY]) on screen. The bubble goes above the pet when it fits, or
     * below. On a screen too short for both, such as a phone on its side, it goes beside the pet if
     * there it can be at least [leastBeside] wide. It never leaves the screen: when it is taller
     * than its room it gets that room, and scrolls.
     *
     * [heightAt] measures the bubble at a width. [edge] is the least distance to the sides.
     */
    fun place(
        petX: Int,
        petY: Int,
        petW: Int,
        petH: Int,
        widest: Int,
        leastBeside: Int,
        gap: Int,
        screenW: Int,
        screenH: Int,
        topInset: Int,
        edge: Int,
        heightAt: (width: Int) -> Int
    ): OverlayPlacement {
        val width = min(widest, screenW - 2 * edge)
        val height = heightAt(width)
        val roomAbove = petY - gap - topInset
        val roomBelow = screenH - edge - (petY + petH + gap)
        val roomLeft = petX - gap - edge
        val roomRight = screenW - edge - (petX + petW + gap)

        val fits = height <= roomAbove || height <= roomBelow
        val side = when {
            height <= roomAbove -> BubbleSide.ABOVE
            fits -> BubbleSide.BELOW
            max(roomLeft, roomRight) >= leastBeside -> if (roomRight >= roomLeft) BubbleSide.RIGHT else BubbleSide.LEFT
            else -> if (roomAbove >= roomBelow) BubbleSide.ABOVE else BubbleSide.BELOW
        }

        val bubbleW: Int
        val bubbleH: Int
        val bubbleX: Int
        val bubbleY: Int
        if (side == BubbleSide.LEFT || side == BubbleSide.RIGHT) {
            bubbleW = min(width, max(roomLeft, roomRight))
            bubbleH = min(heightAt(bubbleW), screenH - topInset - edge)
            bubbleX = if (side == BubbleSide.RIGHT) petX + petW + gap else petX - gap - bubbleW
            bubbleY = (petY + petH / 2 - bubbleH / 2).coerceIn(topInset, max(topInset, screenH - edge - bubbleH))
        } else {
            bubbleW = width
            bubbleH = min(height, max(roomAbove, roomBelow))
            bubbleX = (petX + petW / 2 - bubbleW / 2).coerceIn(edge, max(edge, screenW - bubbleW - edge))
            bubbleY = if (side == BubbleSide.ABOVE) petY - gap - bubbleH else petY + petH + gap
        }

        val windowX = min(petX, bubbleX)
        val windowY = min(petY, bubbleY)
        return OverlayPlacement(
            windowX = windowX,
            windowY = windowY,
            petOffsetX = petX - windowX,
            petOffsetY = petY - windowY,
            bubbleOffsetX = bubbleX - windowX,
            bubbleOffsetY = bubbleY - windowY,
            bubbleW = bubbleW,
            bubbleH = bubbleH,
            side = side
        )
    }
}
