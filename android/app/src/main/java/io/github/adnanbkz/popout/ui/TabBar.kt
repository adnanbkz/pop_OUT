package io.github.adnanbkz.popout.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.focusRing
import io.github.adnanbkz.popout.ui.kit.ignoresDoubleTaps
import io.github.adnanbkz.popout.ui.kit.tr

enum class Tab(val key: String, val icon: PixelIcon) {
    TODAY("navHome", PixelIcon.HOME),
    PETS("navPets", PixelIcon.PAW),
    PROFILES("navPresets", PixelIcon.APP),
    DIARY("navDiary", PixelIcon.DIARY),
    SETTINGS("navSettings", PixelIcon.GEAR)
}

@Composable
fun TabBar(current: Tab, onChoose: (Tab) -> Unit, modifier: Modifier = Modifier) {
    val palette = Retro.palette
    val name = tr("navMain")
    // With very big letters five names don't fit side by side: only the current one is written.
    val roomy = LocalDensity.current.fontScale < 1.3f
    // Each gets as much room as its name needs: five equal parts would cut "Compagnons" short.
    val measurer = rememberTextMeasurer()
    val letters = Retro.letters.label
    val least = with(LocalDensity.current) { 56.dp.toPx() }
    Row(
        modifier
            .fillMaxWidth()
            .background(palette.bar)
            .navigationBarsPadding()
            .padding(horizontal = 4.dp)
            .selectableGroup()
            .semantics { contentDescription = name },
        verticalAlignment = Alignment.CenterVertically
    ) {
        Tab.entries.forEach { tab ->
            val here = tab == current
            val label = tr(tab.key)
            val ink = if (here) palette.brand else palette.onBarSoft
            val touch = remember { MutableInteractionSource() }
            Column(
                Modifier
                    .weight(if (roomy) measurer.measure(label, letters).size.width.toFloat().coerceAtLeast(least) else if (here) 1.8f else 1f)
                    .defaultMinSize(minHeight = 60.dp)
                    .focusRing(touch)
                    .ignoresDoubleTaps()
                    .selectable(here, touch, indication = null, role = Role.Tab) { onChoose(tab) }
                    .semantics(mergeDescendants = true) { if (!roomy && !here) contentDescription = label }
                    .padding(vertical = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically)
            ) {
                PixelIcon(tab.icon, ink = ink)
                if (roomy || here) Words(label, style = letters, ink = ink, align = TextAlign.Center, maxLines = 1)
            }
        }
    }
}
