package io.github.adnanbkz.popout.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.Confirmations
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Keys that press a focused button: Enter, the D-pad centre, Space. */
private val PressKeys = setOf(Key.Enter, Key.NumPadEnter, Key.DirectionCenter, Key.Spacebar)

/** The press in progress, from a finger or a key. */
private class Hold {
    var pressed = false
    var confirmed = false
    var job: Job? = null
}

/**
 * A button that acts only after being held for [Confirmations.HOLD_TO_END_MS]. A quick tap
 * shows [hint] instead, so a stray touch can't end a session. The fill only animates while a
 * finger is down. Keyboards, D-pads and switch access can focus it and hold Enter (or the D-pad
 * centre) the same way. Screen readers get a normal action, since their double-tap is already
 * deliberate.
 */
@Composable
fun HoldToConfirmButton(
    label: String,
    hint: String,
    icon: ImageVector,
    containerColor: Color,
    contentColor: Color,
    hapticsEnabled: Boolean,
    onConfirm: () -> Unit,
    modifier: Modifier = Modifier
) {
    val haptics = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val confirm by rememberUpdatedState(onConfirm)
    val haptic by rememberUpdatedState(hapticsEnabled)
    var progress by remember { mutableFloatStateOf(0f) }
    var showHint by remember { mutableStateOf(false) }
    var focused by remember { mutableStateOf(false) }
    val hold = remember { Hold() }

    LaunchedEffect(showHint) {
        if (showHint) {
            delay(2_000)
            showHint = false
        }
    }

    fun startHold() {
        // A held key repeats its key-down; only the first one starts the hold.
        if (hold.pressed) return
        hold.pressed = true
        hold.confirmed = false
        if (haptic) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        hold.job = scope.launch {
            val start = withFrameMillis { it }
            while (!hold.confirmed) {
                val held = withFrameMillis { it } - start
                progress = Confirmations.holdProgress(held)
                if (Confirmations.holdConfirmed(held)) {
                    hold.confirmed = true
                    if (haptic) haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                    confirm()
                }
            }
        }
    }

    fun releaseHold() {
        if (!hold.pressed) return
        hold.pressed = false
        hold.job?.cancel()
        hold.job = null
        if (!hold.confirmed) showHint = true
        progress = 0f
    }

    Box(
        modifier = modifier
            .clip(CircleShape)
            .background(containerColor)
            // Shows where keyboard or D-pad focus is.
            .border(2.dp, if (focused) contentColor else Color.Transparent, CircleShape)
            .drawBehind {
                if (progress > 0f) {
                    val w = size.width * progress
                    val x = if (layoutDirection == LayoutDirection.Rtl) size.width - w else 0f
                    drawRect(Color.Black.copy(alpha = 0.22f), topLeft = Offset(x, 0f), size = Size(w, size.height))
                }
            }
            .pointerInput(Unit) {
                awaitEachGesture {
                    awaitFirstDown().consume()
                    startHold()
                    waitForUpOrCancellation()
                    releaseHold()
                }
            }
            .onKeyEvent { event ->
                if (event.key !in PressKeys) return@onKeyEvent false
                when (event.type) {
                    KeyEventType.KeyDown -> startHold()
                    KeyEventType.KeyUp -> releaseHold()
                    else -> return@onKeyEvent false
                }
                true
            }
            .onFocusChanged {
                focused = it.isFocused
                // Focus moved away mid-hold: the key-up won't come here, so stop now.
                if (!it.isFocused) releaseHold()
            }
            .focusable()
            .semantics(mergeDescendants = true) {
                role = Role.Button
                onClick(label = label) {
                    confirm()
                    true
                }
            },
        contentAlignment = Alignment.Center
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, contentDescription = null, tint = contentColor, modifier = Modifier.size(18.dp))
            Spacer(modifier = Modifier.width(6.dp))
            Text(
                text = if (showHint) hint else label,
                style = MaterialTheme.typography.labelLarge,
                color = contentColor,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}
