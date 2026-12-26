package io.github.adnanbkz.popout.ui.kit

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp

enum class ButtonKind {
    NORMAL,

    /** The one thing to do on a screen. */
    MAIN,
    GOOD,

    /** Something that can't be undone. */
    STOP,

    /** Words that can be pressed, for what matters least. */
    PLAIN
}

@Composable
private fun coloursOf(kind: ButtonKind, enabled: Boolean, pressed: Boolean): Pair<BoxColours<Color>, Color> = Retro.palette.run {
    if (!enabled) return BoxColours(fill = well, line = edge) to muted
    fun solid(fill: Color, lip: Color, up: Color, words: Color) =
        BoxColours(fill = fill, line = ink, up = if (pressed) fill else up, lip = lip.takeUnless { pressed }) to words
    when (kind) {
        ButtonKind.NORMAL -> solid(raise, edge, raise, text)
        ButtonKind.MAIN -> solid(brand, brandLip, brandUp, onBrand)
        ButtonKind.GOOD -> solid(ok, okLip, ok, onOk)
        ButtonKind.STOP -> solid(bad, badLip, bad, onBad)
        ButtonKind.PLAIN -> BoxColours(fill = if (pressed) well else Color.Transparent) to text
    }
}

/**
 * A button with words. [big] is for the main one of a screen; a [tiny] one looks smaller, but it is
 * as easy to hit as the rest.
 */
@Composable
fun PixelButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    kind: ButtonKind = ButtonKind.NORMAL,
    icon: PixelIcon? = null,
    big: Boolean = false,
    tiny: Boolean = false,
    enabled: Boolean = true,
    /** What a screen reader says instead of [text], when the words need what is around them. */
    description: String? = null
) {
    val touch = remember { MutableInteractionSource() }
    val pressed by touch.collectIsPressedAsState()
    val (colours, words) = coloursOf(kind, enabled, pressed)
    val corners = if (big) Corners.LARGE else Corners.MEDIUM
    val inset = if (tiny) 4.dp else 0.dp
    val lip = with(LocalDensity.current) { squares(BoxColours.LIP) }
    // Pressed, the button goes down as far as its lip was tall.
    val rest = if (kind == ButtonKind.PLAIN) lip / 2 else if (pressed) lip else 0.dp
    Row(
        modifier
            .defaultMinSize(minWidth = 48.dp, minHeight = if (big) 60.dp else 48.dp)
            .focusRing(touch)
            .pixelBox(colours, corners, inset)
            .ignoresDoubleTaps(text)
            .clickable(touch, indication = null, enabled = enabled, role = Role.Button, onClick = onClick)
            .then(if (description != null) Modifier.semantics { contentDescription = description } else Modifier)
            .padding(horizontal = if (big) 20.dp else if (tiny) 12.dp else 16.dp, vertical = 6.dp + inset)
            .padding(bottom = lip)
            .offset(y = rest),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (icon != null) PixelIcon(icon, ink = words, square = if (big) 3f else 2f)
        Words(
            text,
            // The icon has its room first; the words take what is left and wrap.
            Modifier.weight(1f, fill = false),
            style = if (big) Retro.letters.title else Retro.letters.button,
            ink = words,
            align = TextAlign.Center
        )
    }
}

/**
 * Two buttons in one line, as wide as each other. Where the words of one need more than half (a narrow
 * phone, large letters) it takes the room the other leaves, and where they don't fit in a line at all
 * they go one under the other: words are never cut in two to stay side by side.
 */
@Composable
fun ButtonPair(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Layout(content, modifier.fillMaxWidth()) { buttons, limits ->
        val width = limits.maxWidth
        val gap = 10.dp.roundToPx()
        val needs = buttons.map { it.maxIntrinsicWidth(limits.maxHeight) + 1 }
        val room = width - gap * (buttons.size - 1)
        val stacked = needs.sum() > room
        val widths = when {
            stacked -> needs.map { width }
            needs.max() <= room / buttons.size -> needs.map { room / buttons.size }
            else -> needs.map { it + (room - needs.sum()) / buttons.size }
        }
        val placed = buttons.mapIndexed { i, button -> button.measure(Constraints(minWidth = widths[i], maxWidth = widths[i])) }
        val below = 4.dp.roundToPx()
        val height = if (stacked) placed.sumOf { it.height } + below * (placed.size - 1) else placed.maxOf { it.height }
        layout(width, height) {
            var x = 0
            var y = 0
            placed.forEach {
                it.placeRelative(x, y)
                if (stacked) y += it.height + below else x += it.width + gap
            }
        }
    }
}

/** A button with only an icon; [name] is what a screen reader says. */
@Composable
fun IconButton(
    icon: PixelIcon,
    name: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    kind: ButtonKind = ButtonKind.NORMAL,
    enabled: Boolean = true,
    ink: Color? = null
) {
    val touch = remember { MutableInteractionSource() }
    val pressed by touch.collectIsPressedAsState()
    val (colours, words) = coloursOf(kind, enabled, pressed)
    val lip = with(LocalDensity.current) { squares(BoxColours.LIP) }
    androidx.compose.foundation.layout.Box(
        modifier
            .defaultMinSize(48.dp, 48.dp)
            .focusRing(touch)
            .pixelBox(colours, Corners.MEDIUM)
            .ignoresDoubleTaps(name)
            .clickable(touch, indication = null, enabled = enabled, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = name }
            .padding(bottom = if (kind == ButtonKind.PLAIN) 0.dp else lip)
            .offset(y = if (pressed && kind != ButtonKind.PLAIN) lip else 0.dp),
        contentAlignment = Alignment.Center
    ) {
        PixelIcon(icon, ink = ink ?: words)
    }
}

/** Shows where the keyboard is, for whoever doesn't use the touch screen. */
@Composable
fun Modifier.focusRing(touch: InteractionSource): Modifier {
    val focused by touch.collectIsFocusedAsState()
    val colour = Retro.palette.focus
    if (!focused) return this
    return drawWithContent {
        drawContent()
        val p = square().toFloat()
        drawRect(colour, Offset(-p, -p), Size(size.width + 2 * p, size.height + 2 * p), style = Stroke(p))
    }
}

/** Words and icons inside [content] in [ink]. */
@Composable
fun Inked(ink: Color, content: @Composable () -> Unit) = CompositionLocalProvider(LocalInk provides ink, content = content)
