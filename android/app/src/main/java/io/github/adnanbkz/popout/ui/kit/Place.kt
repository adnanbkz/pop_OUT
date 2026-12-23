package io.github.adnanbkz.popout.ui.kit

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import kotlin.math.roundToInt

/** How far above the bottom of the place the pet stands, in its squares. */
const val GROUND = 14

/**
 * The place where the pet lives: the picture of the theme on the floor of the box, repeated to the
 * sides, and the colour of its wall or sky above it. Its squares are as big as the pet's.
 */
@Composable
fun Place(square: Float, modifier: Modifier = Modifier, palette: Palette = Retro.palette, content: @Composable BoxScope.() -> Unit = {}) {
    val context = LocalContext.current
    val picture = remember(palette.place) { Art.place(context, palette.place).asImageBitmap() }
    Box(
        modifier.background(palette.wall).clipToBounds().drawBehind {
            val p = square(square)
            val w = picture.width * p
            val h = picture.height * p
            val top = size.height.roundToInt() - h
            // The middle of the picture is in the middle of the box.
            var left = (size.width.roundToInt() - w) / 2
            while (left > 0) left -= w
            while (left < size.width) {
                drawImage(
                    picture,
                    dstOffset = IntOffset(left, top),
                    dstSize = IntSize(w, h),
                    filterQuality = FilterQuality.None
                )
                left += w
            }
        },
        contentAlignment = Alignment.BottomCenter,
        content = content
    )
}
