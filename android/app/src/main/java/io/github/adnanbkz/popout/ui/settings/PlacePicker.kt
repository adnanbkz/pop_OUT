package io.github.adnanbkz.popout.ui.settings

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.ui.kit.BoxColours
import io.github.adnanbkz.popout.ui.kit.Palette
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.Place
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.SwitchRow
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.focusRing
import io.github.adnanbkz.popout.ui.kit.ignoresDoubleTaps
import io.github.adnanbkz.popout.ui.kit.pixelBox
import io.github.adnanbkz.popout.ui.kit.tr

private val PLACES = listOf(
    AppThemeMode.PAPER to "placePaper",
    AppThemeMode.OBSIDIAN to "placeObsidian",
    AppThemeMode.FOREST to "placeForest",
    AppThemeMode.SAKURA to "placeSakura",
    AppThemeMode.BUTTER to "placeButter",
    AppThemeMode.MATCHA to "placeMatcha"
)

/** Where the pet lives, which is also the colours of the app. */
@Composable
internal fun PlacePicker(theme: AppThemeMode, onChoose: (AppThemeMode) -> Unit) {
    val night = isSystemInDarkTheme()
    val here = if (theme != AppThemeMode.AUTO) theme else if (night) AppThemeMode.OBSIDIAN else AppThemeMode.PAPER
    // Fewer in a row when the letters are big, so that their names fit.
    val inRow = if (LocalDensity.current.fontScale >= 1.4f) 2 else 3
    Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        PLACES.chunked(inRow).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { (place, key) ->
                    PlaceChoice(place, tr(key), chosen = place == here, Modifier.weight(1f)) { onChoose(place) }
                }
            }
        }
    }
    SwitchRow(
        tr("placeAuto"), theme == AppThemeMode.AUTO, { onChoose(if (it) AppThemeMode.AUTO else here) },
        hint = tr("placeAutoHint")
    )
}

@Composable
private fun PlaceChoice(place: AppThemeMode, name: String, chosen: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val palette = Retro.palette
    val touch = remember { MutableInteractionSource() }
    Column(
        modifier
            .focusRing(touch)
            .ignoresDoubleTaps()
            .clickable(touch, indication = null, role = Role.RadioButton, onClick = onClick)
            .semantics(mergeDescendants = true) { selected = chosen },
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .pixelBox(if (chosen) BoxColours(fill = palette.brand, line = palette.ink) else BoxColours(fill = palette.edge))
                .padding(if (chosen) 9.dp else 6.dp)
        ) {
            Place(1f, Modifier.fillMaxWidth().height(if (chosen) 66.dp else 72.dp), Palette.of(place, systemDark = false))
        }
        Row(
            Modifier.padding(top = 2.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically
        ) {
            if (chosen) PixelIcon(PixelIcon.CHECK, ink = palette.okInk, square = 1.5f)
            Words(name, style = Retro.letters.label, align = TextAlign.Center)
        }
    }
}
