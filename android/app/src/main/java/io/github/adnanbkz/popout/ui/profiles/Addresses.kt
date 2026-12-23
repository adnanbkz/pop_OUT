package io.github.adnanbkz.popout.ui.profiles

import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import io.github.adnanbkz.popout.core.ShieldPlanner
import io.github.adnanbkz.popout.core.ShieldValidator
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.service.PermissionsHelper
import io.github.adnanbkz.popout.ui.kit.ButtonKind
import io.github.adnanbkz.popout.ui.kit.Field
import io.github.adnanbkz.popout.ui.kit.IconButton
import io.github.adnanbkz.popout.ui.kit.Part
import io.github.adnanbkz.popout.ui.kit.PixelButton
import io.github.adnanbkz.popout.ui.kit.PixelDialog
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Strip
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.tr

/** The internet addresses the network block cuts, for people who know which ones they want. */
@Composable
internal fun Addresses(preset: Preset, edit: ((Preset) -> Preset) -> Unit) {
    val context = LocalContext.current
    var adding by rememberSaveable { mutableStateOf(false) }
    // Asks the phone the same question as the VPN does, so this says what will really happen.
    val unused = remember(preset) { ShieldPlanner.ipsIgnored(preset) { PermissionsHelper.isPackageInstalled(context, it) } }
    Part(tr("addressesTitle"), hint = tr("addressesHint")) {
        if (unused) {
            Strip(warn = true) {
                PixelIcon(PixelIcon.INFO)
                Words(tr("addressesUnused"))
            }
        }
        preset.blockIps.forEach { address ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Words(address, Modifier.weight(1f))
                IconButton(
                    PixelIcon.CLOSE, tr("removeItem", "name" to address), { edit { it.copy(blockIps = it.blockIps - address) } },
                    kind = ButtonKind.PLAIN, ink = Retro.palette.muted
                )
            }
        }
        PixelButton(tr("addAddressTitle"), { adding = true }, icon = PixelIcon.PLUS, tiny = true)
    }
    if (adding) AddAddress(preset, onClose = { adding = false }) { address -> edit { it.copy(blockIps = it.blockIps + address) } }
}

@Composable
private fun AddAddress(preset: Preset, onClose: () -> Unit, onAdd: (String) -> Unit) {
    var text by rememberSaveable { mutableStateOf("") }
    var problem by rememberSaveable { mutableStateOf<String?>(null) }
    PixelDialog(
        title = tr("addAddressTitle"),
        onClose = onClose,
        buttons = {
            PixelButton(
                tr("add"),
                {
                    val address = ShieldValidator.validatePublicIpOrCidr(text)?.canonical
                    when (address) {
                        null -> problem = "errAddress"
                        in preset.blockIps -> problem = "errDuplicate"
                        else -> {
                            onAdd(address)
                            onClose()
                        }
                    }
                },
                Modifier.fillMaxWidth(), kind = ButtonKind.MAIN, enabled = text.isNotBlank()
            )
            PixelButton(tr("notNow"), onClose, Modifier.fillMaxWidth(), kind = ButtonKind.PLAIN)
        }
    ) {
        Field(
            text,
            {
                text = it.take(64)
                problem = null
            },
            tr("addAddressField"), Modifier.fillMaxWidth(),
            keyboard = KeyboardOptions(keyboardType = KeyboardType.Uri, autoCorrectEnabled = false)
        )
        problem?.let {
            Strip(warn = true) {
                PixelIcon(PixelIcon.WARN)
                Words(tr(it))
            }
        }
    }
}
