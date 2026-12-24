package io.github.adnanbkz.popout.ui.kit

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.unit.dp

/** The last thing that was pressed: what it was, when the finger left it, and where on the screen. */
internal class LastTap {
    private var what: Any? = null
    private var atMs = 0L
    private var place = Offset.Zero

    /** How many there have been, to know what has come up since the last one. */
    var count = 0
        private set

    fun keep(what: Any, atMs: Long, place: Offset) {
        this.what = what
        this.atMs = atMs
        this.place = place
        count += 1
    }

    /** Whether a finger that comes down now on [what], which is there [since] that tap, is still on its way from something else. */
    fun wasOnAnother(what: Any, since: Int, atMs: Long, place: Offset, near: Float): Boolean =
        this.what != null && this.what !== what && since == count &&
            atMs - this.atMs in 0..QUICK_MS && (place - this.place).getDistance() <= near
}

/** Where something that can be pressed is, and since which tap. */
private class Here(var since: Int) {
    var coordinates: LayoutCoordinates? = null
        private set
    private var corner = Offset.Unspecified

    fun isAt(coordinates: LayoutCoordinates, taps: Int) {
        this.coordinates = coordinates
        val now = coordinates.localToScreen(Offset.Zero)
        if (now == corner) return
        corner = now
        since = taps
    }
}

internal val LocalLastTap = staticCompositionLocalOf { LastTap() }

/** Two taps closer than this are one double tap, as Android has it. */
private const val QUICK_MS = 300L

/** And in the same place: no further apart than a button is wide. */
private val NEAR = 48.dp

/**
 * For everything that can be pressed, before what presses it. Many people tap twice without thinking, and
 * the second tap falls on what has come up under the finger meanwhile, which nobody has read: that one
 * doesn't count. The same button can be pressed as fast as anybody likes, and so can the one beside it if
 * it was already there. [name] tells it from the one that takes its place, like the next app on a list
 * when one is removed.
 */
@Composable
fun Modifier.ignoresDoubleTaps(name: Any? = null): Modifier {
    val last = LocalLastTap.current
    val here = remember { Here(last.count) }
    val me = remember(name) { Any().also { here.since = last.count } }
    return onGloballyPositioned { here.isAt(it, last.count) }.pointerInput(me, last) {
        awaitEachGesture {
            // Before the button itself sees the finger.
            val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
            val place = here.coordinates?.takeIf { it.isAttached }?.localToScreen(down.position) ?: return@awaitEachGesture
            if (last.wasOnAnother(me, here.since, down.uptimeMillis, place, NEAR.toPx())) {
                down.consume()
                return@awaitEachGesture
            }
            val up = waitForUpOrCancellation(PointerEventPass.Initial) ?: return@awaitEachGesture
            last.keep(me, up.uptimeMillis, place)
        }
    }
}
