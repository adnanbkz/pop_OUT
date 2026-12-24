package io.github.adnanbkz.popout.ui.kit

import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection

/** Text in the look of the app. [ink] is the colour of the place it is in unless one is given. */
@Composable
fun Words(
    text: String,
    modifier: Modifier = Modifier,
    style: TextStyle = Retro.letters.body,
    ink: Color = LocalInk.current,
    align: TextAlign = TextAlign.Start,
    maxLines: Int = Int.MAX_VALUE
) {
    BasicText(
        text = text,
        modifier = modifier,
        style = style.copy(color = ink, textAlign = align),
        overflow = TextOverflow.Ellipsis,
        maxLines = maxLines
    )
}

/** The name of a screen or of one of its parts; screen readers can jump from one to the next. */
@Composable
fun Title(text: String, modifier: Modifier = Modifier, style: TextStyle = Retro.letters.title, align: TextAlign = TextAlign.Start) {
    Words(text, modifier.semantics { heading() }, style, align = align)
}

/** Words that explain; the same letters, softer. */
@Composable
fun Hint(text: String, modifier: Modifier = Modifier, align: TextAlign = TextAlign.Start, maxLines: Int = Int.MAX_VALUE) {
    Words(text, modifier, ink = Retro.palette.muted, align = align, maxLines = maxLines)
}

/**
 * An icon made of squares of about [square] dp. It is always beside words or on a button with a
 * name, so screen readers skip it.
 */
@Composable
fun PixelIcon(icon: PixelIcon, modifier: Modifier = Modifier, ink: Color = LocalInk.current, square: Float = 2f) {
    val context = LocalContext.current
    val sheet = remember { Art.icons(context).asImageBitmap() }
    val mirror = icon.mirrored && LocalLayoutDirection.current == LayoutDirection.Rtl
    val side = with(LocalDensity.current) { squares(PixelIcon.SIDE, square) }
    androidx.compose.foundation.layout.Box(
        modifier.size(side).drawBehind {
            scale(if (mirror) -1f else 1f, 1f) {
                drawImage(
                    image = sheet,
                    srcOffset = IntOffset(icon.ordinal * PixelIcon.SIDE, 0),
                    srcSize = IntSize(PixelIcon.SIDE, PixelIcon.SIDE),
                    dstSize = IntSize(PixelIcon.SIDE * square(square), PixelIcon.SIDE * square(square)),
                    colorFilter = ColorFilter.tint(ink),
                    filterQuality = FilterQuality.None
                )
            }
        }
    )
}
