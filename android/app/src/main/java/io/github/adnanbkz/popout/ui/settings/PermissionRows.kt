package io.github.adnanbkz.popout.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.SensitivePermission
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.ui.AppActions
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.PixelButton
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.tr

/** Each permission, what it is for and whether pop_OUT has it. The app works without any of them. */
@Composable
fun PermissionRows(permissions: PermissionSnapshot, actions: AppActions, network: Boolean = true) {
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        PermissionRow("permUsage", permissions.usageStats) { actions.ask(SensitivePermission.USAGE_ACCESS) }
        PermissionRow("permOverlay", permissions.overlay) { actions.ask(SensitivePermission.OVERLAY) }
        PermissionRow("permNotif", permissions.notifications, actions::askNotifications)
        // Few people need this one, so the intro leaves it for the profile that asks for it.
        if (network) PermissionRow("permVpn", permissions.vpnAllowed) { actions.ask(SensitivePermission.VPN) }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PermissionRow(key: String, given: Boolean, onAsk: () -> Unit) {
    val name = tr(key)
    FlowRow(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
        itemVerticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.widthIn(min = 180.dp).weight(1f)) {
            Words(name)
            Hint(tr("${key}Hint"))
        }
        if (given) {
            Row(
                Modifier.padding(vertical = 8.dp).semantics(mergeDescendants = true) {},
                horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically
            ) {
                PixelIcon(PixelIcon.CHECK, ink = Retro.palette.okInk)
                Words(tr("allowed"))
            }
        } else {
            val allow = tr("allow")
            PixelButton(allow, onAsk, tiny = true, description = "$allow: $name")
        }
    }
}
