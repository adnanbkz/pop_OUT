package io.github.adnanbkz.popout.ui.kit

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * The pet's place above and a panel below; side by side when the screen is wide and low. The panel
 * takes what it needs, up to a limit, and scrolls inside it. The bars of the phone at the bottom and
 * the keyboard are up to whoever shows it.
 */
@Composable
fun Stage(scene: @Composable (Modifier, topInset: Dp) -> Unit, panel: @Composable ColumnScope.() -> Unit) {
    val inset = WindowInsets.statusBars.union(WindowInsets.displayCutout).asPaddingValues().calculateTopPadding()
    val palette = Retro.palette
    BoxWithConstraints(Modifier.fillMaxSize().background(palette.card)) {
        if (maxWidth > maxHeight && maxHeight < 560.dp) {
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
            val most = maxHeight * 0.64f
            Column(Modifier.fillMaxSize()) {
                scene(Modifier.weight(1f).fillMaxWidth(), inset)
                Column(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(max = most)
                        .drawBehind { drawRect(palette.ink, size = Size(size.width, square().toFloat())) }
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 20.dp)
                        .padding(top = 20.dp, bottom = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    content = panel
                )
            }
        }
    }
}
