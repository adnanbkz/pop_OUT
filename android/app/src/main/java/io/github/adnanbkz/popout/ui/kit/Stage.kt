package io.github.adnanbkz.popout.ui.kit

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.ParentDataModifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt

/** How many pixels high the pet's place has to be, at a width, for everything in it to be seen. */
private class NeedsHeight(val at: (width: Int) -> Int) : ParentDataModifier {
    override fun Density.modifyParentData(parentData: Any?): Any = this@NeedsHeight
}

/** For the scene of a [Stage]: the panel leaves it at least this height, while the panel has enough itself. */
internal fun Modifier.needsHeight(at: (width: Int) -> Int): Modifier = this then NeedsHeight(at)

/** Wide and low, as a phone on its side: there the pet and the panel stand side by side. */
@Composable
private fun onItsSide(): Boolean {
    // Not by the room there is: the keyboard leaves a small phone wider than high, and with the other
    // layout the field being written in would be thrown away, and the keyboard with it.
    val window = LocalWindowInfo.current.containerSize
    return window.width > window.height && window.height < with(LocalDensity.current) { LOW.toPx() }
}

/**
 * The pet's place above and a panel below; side by side when the window [is on its side][onItsSide]. The panel
 * takes what it needs, up to a limit, and scrolls inside it. The limit is lower when the scene
 * [needsHeight]: what doesn't fit in the panel can be scrolled to, and what doesn't fit in the scene
 * would be under the phone's own clock. The bars of the phone at the bottom and the keyboard are up
 * to whoever shows it.
 */
@Composable
fun Stage(scene: @Composable (Modifier, topInset: Dp) -> Unit, panel: @Composable ColumnScope.() -> Unit) {
    val inset = WindowInsets.statusBars.union(WindowInsets.displayCutout).asPaddingValues().calculateTopPadding()
    val palette = Retro.palette
    Box(Modifier.fillMaxSize().background(palette.card)) {
        if (onItsSide()) {
            Row(Modifier.fillMaxSize()) {
                scene(Modifier.weight(0.42f).fillMaxHeight(), inset)
                Column(
                    Modifier
                        .weight(0.58f)
                        .fillMaxHeight()
                        .verticalScroll(rememberScrollState())
                        .padding(top = inset)
                        .padding(horizontal = 20.dp, vertical = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    content = panel
                )
            }
        } else {
            Layout(content = {
                scene(Modifier, inset)
                Column(
                    Modifier
                        .drawBehind { drawRect(palette.ink, size = Size(size.width, square().toFloat())) }
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 20.dp)
                        .padding(top = 20.dp, bottom = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    content = panel
                )
            }) { (above, below), room ->
                val width = room.maxWidth
                val height = room.maxHeight
                val most = (height * PANEL_MOST).roundToInt()
                val needed = (above.parentData as? NeedsHeight)?.at(width) ?: 0
                val left = (height - needed).coerceIn(minOf(PANEL_LEAST.roundToPx(), most), most)
                val panelBox = below.measure(Constraints(minWidth = width, maxWidth = width, maxHeight = left))
                val sceneBox = above.measure(Constraints.fixed(width, height - panelBox.height))
                layout(width, height) {
                    sceneBox.place(0, 0)
                    panelBox.place(0, sceneBox.height)
                }
            }
        }
    }
}

/** Windows lower than this have no room for the pet over the panel. */
private val LOW = 640.dp

/** Of the height of the screen. */
private const val PANEL_MOST = 0.64f

/** A title and a couple of buttons: less than this is not a panel any more. */
private val PANEL_LEAST = 240.dp
