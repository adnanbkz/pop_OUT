package io.github.adnanbkz.popout.ui.today

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.PresetRules
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.ui.AppActions
import io.github.adnanbkz.popout.ui.kit.AppIcon
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.focusRing
import io.github.adnanbkz.popout.ui.kit.ignoresDoubleTaps
import io.github.adnanbkz.popout.ui.kit.rememberInstalledApps
import io.github.adnanbkz.popout.ui.kit.tr

/** The apps of the task that are on this phone, one tap away. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun WorkApps(preset: Preset, actions: AppActions) {
    val installed = rememberInstalledApps() ?: return
    val mine = remember(installed, preset) {
        installed.filter { PresetRules.isGood(preset, it.packageName) }.take(MOST)
    }
    if (mine.isEmpty()) return
    Column {
        Hint(tr("goToApps"))
        FlowRow {
            mine.forEach { app ->
                val name = tr("openApp", "name" to app.label)
                val touch = remember { MutableInteractionSource() }
                Box(
                    Modifier
                        .size(56.dp)
                        .focusRing(touch)
                        .ignoresDoubleTaps(app.packageName)
                        .clickable(touch, indication = null, role = Role.Button) { actions.openApp(app.packageName) }
                        .semantics { contentDescription = name },
                    contentAlignment = Alignment.Center
                ) { AppIcon(app.packageName, side = 40.dp) }
            }
        }
    }
}

private const val MOST = 12
