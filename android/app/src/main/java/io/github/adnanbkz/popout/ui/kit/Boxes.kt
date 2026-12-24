package io.github.adnanbkz.popout.ui.kit

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.model.Stretch
import io.github.adnanbkz.popout.model.StretchKind
import kotlin.math.roundToInt

internal fun DrawScope.block(colour: Color, left: Int, top: Int, right: Int, bottom: Int) {
    if (right > left && bottom > top) {
        drawRect(colour, Offset(left.toFloat(), top.toFloat()), Size((right - left).toFloat(), (bottom - top).toFloat()))
    }
}

/** Draws a box behind the content. [insetY] leaves room above and below, for targets bigger than they look. */
fun Modifier.pixelBox(colours: BoxColours<Color>, corners: Corners = Corners.LARGE, insetY: Dp = 0.dp): Modifier = drawBehind {
    val inset = insetY.toPx().roundToInt()
    translate(top = inset.toFloat()) {
        colours.paint(size.width.roundToInt(), size.height.roundToInt() - 2 * inset, square(), corners) { c, l, t, r, b ->
            block(c, l, t, r, b)
        }
    }
}

/** A card. */
@Composable
fun Modifier.card(): Modifier = pixelBox(Retro.palette.run { BoxColours(fill = card, line = ink) })

/** A quieter part of a page. */
@Composable
fun Modifier.well(): Modifier = pixelBox(Retro.palette.run { BoxColours(fill = well, line = edge) })

/** Around the words of a bubble. */
internal val BUBBLE_SIDES = 20.dp
internal val BUBBLE_HIGH = 14.dp

/** A speech bubble with its tail in the middle of the bottom edge. */
@Composable
fun Bubble(modifier: Modifier = Modifier, content: @Composable BoxScope.() -> Unit) {
    val palette = Retro.palette
    val density = LocalDensity.current
    Box(
        modifier
            .drawBehind {
                val p = square()
                val bottom = size.height.roundToInt() - (BubbleTail.HEIGHT - 1) * p
                BoxColours(fill = palette.card, line = palette.ink).paint(size.width.roundToInt(), bottom, p, Corners.LARGE) { c, l, t, r, b ->
                    block(c, l, t, r, b)
                }
                val left = (size.width.roundToInt() - BubbleTail.WIDTH * p) / 2
                BubbleTail.paint(palette.ink, palette.card, left, bottom - p, p, down = true) { c, l, t, r, b -> block(c, l, t, r, b) }
            }
            .padding(bottom = with(density) { squares(BubbleTail.HEIGHT - 1) })
            .padding(horizontal = BUBBLE_SIDES, vertical = BUBBLE_HIGH),
        contentAlignment = Alignment.Center,
        content = content
    )
}

/** Time done, as a row of blocks. */
@Composable
fun Meter(done: Float, modifier: Modifier = Modifier) {
    val palette = Retro.palette
    val rows = with(LocalDensity.current) { squares(6) }
    Box(
        modifier.fillMaxWidth().height(rows).drawBehind {
            val p = square()
            val w = size.width.roundToInt()
            val h = size.height.roundToInt()
            Corners.SMALL.cover(0, 0, w, h, p) { l, t, r, b -> block(palette.ink, l, t, r, b) }
            val full = w - 2 * p
            val end = p + (full * done.coerceIn(0f, 1f)).roundToInt()
            var x = 0
            while (p + x < end) {
                val from = p + x
                sideways(from, minOf(from + 3 * p, end), w) { l, r -> block(palette.ok, l, p, r, h - p) }
                sideways(from + 3 * p, minOf(from + 4 * p, end), w) { l, r -> block(palette.okLip, l, p, r, h - p) }
                x += 4 * p
            }
        }
    )
}

/** How a session went, from its start to its end. */
@Composable
fun StoryBar(parts: List<Stretch>, modifier: Modifier = Modifier) {
    val palette = Retro.palette
    val rows = with(LocalDensity.current) { squares(8) }
    Box(
        modifier.fillMaxWidth().height(rows).drawBehind {
            val p = square()
            val w = size.width.roundToInt()
            val h = size.height.roundToInt()
            Corners.SMALL.cover(0, 0, w, h, p) { l, t, r, b -> block(palette.ink, l, t, r, b) }
            val total = parts.sumOf { it.ms }.coerceAtLeast(1L)
            val room = w - 2 * p - (parts.size - 1).coerceAtLeast(0) * p
            var spent = 0L
            parts.forEachIndexed { i, part ->
                val from = p + i * p + (room * spent / total).toInt()
                spent += part.ms
                val to = p + i * p + (room * spent / total).toInt()
                val colour = when (part.kind) {
                    StretchKind.FOCUS -> palette.ok
                    StretchKind.OFF -> palette.warn
                    StretchKind.AWAY -> palette.edge
                }
                sideways(from, to, w) { l, r -> block(colour, l, p, r, h - p) }
                // Not by colour alone: time off the task is also half as tall.
                if (part.kind == StretchKind.OFF) sideways(from, to, w) { l, r -> block(palette.ink, l, p, r, h / 2) }
            }
        }
    )
}

/** Time runs from the side where people start to read. */
private inline fun DrawScope.sideways(from: Int, to: Int, width: Int, draw: (left: Int, right: Int) -> Unit) {
    if (layoutDirection == LayoutDirection.Rtl) draw(width - to, width - from) else draw(from, to)
}
