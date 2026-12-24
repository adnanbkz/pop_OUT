package io.github.adnanbkz.popout.ui.kit

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt

private val CHIP_HIGH = 10.dp

/** One choice among a few. The chosen one is also ticked, so colour isn't the only sign. */
@Composable
fun Chip(
    text: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    description: String? = null
) {
    val palette = Retro.palette
    val touch = remember { MutableInteractionSource() }
    val pressed by touch.collectIsPressedAsState()
    val colours = when {
        selected -> BoxColours(fill = palette.brand, line = palette.ink, up = palette.brandUp)
        pressed -> BoxColours(fill = palette.well, line = palette.ink)
        else -> BoxColours(fill = palette.raise, line = palette.edge)
    }
    val ink = if (selected) palette.onBrand else palette.text
    Row(
        modifier
            .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
            .focusRing(touch)
            .pixelBox(colours, Corners.MEDIUM, insetY = 3.dp)
            .ignoresDoubleTaps(text)
            .clickable(touch, indication = null, role = Role.RadioButton, onClick = onClick)
            .semantics {
                this.selected = selected
                if (description != null) contentDescription = description
            }
            .padding(horizontal = 14.dp, vertical = CHIP_HIGH),
        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (selected) PixelIcon(PixelIcon.CHECK, ink = ink, square = 1.5f)
        Words(text, ink = ink, align = TextAlign.Center)
    }
}

/** A question with a few answers side by side; they wrap when they don't fit. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun <T> Chips(
    label: String,
    options: List<Pair<T, String>>,
    chosen: T?,
    modifier: Modifier = Modifier,
    onChoose: (T) -> Unit
) {
    // The letters of Chinese and Arabic are taller, and their chips have to match the others.
    val measurer = rememberTextMeasurer()
    val body = Retro.letters.body
    val tallest = remember(measurer, options, body) { options.maxOf { (_, text) -> measurer.measure(text, body).size.height } }
    val high = with(LocalDensity.current) { tallest.toDp() } + CHIP_HIGH * 2
    FlowRow(
        modifier.selectableGroup().semantics { contentDescription = label },
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        options.forEach { (value, text) -> Chip(text, value == chosen, { onChoose(value) }, Modifier.heightIn(min = high)) }
    }
}

/** On or off, with its name and what it means. The whole row can be pressed. */
@Composable
fun SwitchRow(
    text: String,
    on: Boolean,
    onChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    hint: String? = null,
    enabled: Boolean = true
) {
    val touch = remember { MutableInteractionSource() }
    Row(
        modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 48.dp)
            .focusRing(touch)
            .ignoresDoubleTaps(text)
            .toggleable(on, touch, indication = null, enabled = enabled, role = Role.Switch, onValueChange = onChange)
            .padding(vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Words(text)
            if (hint != null) Hint(hint)
        }
        SwitchPicture(on)
    }
}

@Composable
private fun SwitchPicture(on: Boolean) {
    val palette = Retro.palette
    val density = LocalDensity.current
    val wide = with(density) { squares(20) }
    val high = with(density) { squares(11) }
    Box(
        Modifier.size(wide, high).drawBehind {
            val p = square()
            val w = size.width.roundToInt()
            val h = size.height.roundToInt()
            BoxColours(fill = if (on) palette.ok else palette.well, line = if (on) palette.ink else palette.rim)
                .paint(w, h, p, Corners.MEDIUM) { c, l, t, r, b -> block(c, l, t, r, b) }
            val side = 7 * p
            // On is towards the end of the line, wherever that is.
            val atRight = on != (layoutDirection == LayoutDirection.Rtl)
            val left = if (atRight) w - 2 * p - side else 2 * p
            Corners.SMALL.cover(left, 2 * p, left + side, 2 * p + side, p) { l, t, r, b ->
                block(if (on) palette.onOk else palette.muted, l, t, r, b)
            }
        }
    )
}

/** Less, a number, more. Used where a slider would be hard to aim. */
@Composable
fun Stepper(
    value: String,
    lessName: String,
    moreName: String,
    onLess: (() -> Unit)?,
    onMore: (() -> Unit)?,
    modifier: Modifier = Modifier
) {
    Row(
        modifier,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        IconButton(PixelIcon.MINUS, lessName, { onLess?.invoke() }, enabled = onLess != null)
        Words(value, Modifier.defaultMinSize(minWidth = 64.dp), align = TextAlign.Center)
        IconButton(PixelIcon.PLUS, moreName, { onMore?.invoke() }, enabled = onMore != null)
    }
}

/** A line to write on. [hint] says what goes there, also to screen readers. */
@Composable
fun Field(
    value: String,
    onValueChange: (String) -> Unit,
    hint: String,
    modifier: Modifier = Modifier,
    icon: PixelIcon? = null,
    big: Boolean = false,
    lines: Int = 1,
    keyboard: KeyboardOptions = KeyboardOptions.Default,
    onDone: KeyboardActions = KeyboardActions.Default
) {
    val palette = Retro.palette
    val touch = remember { MutableInteractionSource() }
    val focused by touch.collectIsFocusedAsState()
    val style = (if (big) Retro.letters.field else Retro.letters.body).copy(color = palette.text)
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier
            .defaultMinSize(minHeight = if (big) 60.dp else 48.dp)
            .semantics { contentDescription = hint },
        singleLine = lines == 1,
        minLines = lines,
        maxLines = if (lines == 1) 1 else lines + 2,
        textStyle = style,
        keyboardOptions = keyboard,
        keyboardActions = onDone,
        interactionSource = touch,
        cursorBrush = SolidColor(palette.text)
    ) { input ->
        Row(
            Modifier
                .pixelBox(BoxColours(fill = palette.well, line = if (focused) palette.focus else palette.rim), if (big) Corners.LARGE else Corners.MEDIUM)
                .padding(horizontal = 16.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = if (lines == 1) Alignment.CenterVertically else Alignment.Top
        ) {
            if (icon != null) PixelIcon(icon, ink = palette.text)
            Box(Modifier.weight(1f)) {
                if (value.isEmpty()) {
                    if (lines == 1) LineHint(hint, style) else Words(hint, style = style, ink = palette.muted, maxLines = lines + 2)
                }
                input()
            }
        }
    }
}

/**
 * What is written is one line that scrolls, but the hint doesn't. On a narrow phone, or with big letters,
 * it takes two lines of smaller letters, three at most, close together: with two the field stays as high as
 * when it is written on.
 */
@Composable
private fun LineHint(hint: String, style: TextStyle) {
    val measurer = rememberTextMeasurer()
    val small = Retro.letters.body.run { copy(lineHeight = fontSize * 1.05f) }
    BoxWithConstraints {
        val fits = measurer.measure(hint, style).size.width <= constraints.maxWidth
        Words(hint, style = if (fits) style else small, ink = Retro.palette.muted, maxLines = 3)
    }
}

/** A square to tick. */
@Composable
fun Tick(on: Boolean, name: String, onChange: (Boolean) -> Unit, modifier: Modifier = Modifier) {
    val palette = Retro.palette
    val touch = remember { MutableInteractionSource() }
    Box(
        modifier
            .size(48.dp)
            .focusRing(touch)
            .ignoresDoubleTaps(name)
            .toggleable(on, touch, indication = null, role = Role.Checkbox, onValueChange = onChange)
            .semantics { contentDescription = name },
        contentAlignment = Alignment.Center
    ) {
        val colours = if (on) BoxColours(fill = palette.ok, line = palette.ink) else BoxColours(fill = palette.well, line = palette.rim)
        Box(Modifier.size(28.dp).pixelBox(colours, Corners.SMALL), contentAlignment = Alignment.Center) {
            if (on) PixelIcon(PixelIcon.CHECK, ink = palette.onOk, square = 1.5f)
        }
    }
}

/** Something that is happening, or a question, across the width of the screen. */
@Composable
fun Strip(warn: Boolean = false, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val palette = Retro.palette
    val colours = if (warn) BoxColours(fill = palette.warn, line = palette.ink) else BoxColours(fill = palette.well, line = palette.edge)
    Inked(if (warn) palette.onWarn else palette.text) {
        Row(
            modifier.fillMaxWidth().pixelBox(colours, Corners.MEDIUM).padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) { content() }
    }
}
