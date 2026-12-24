package io.github.adnanbkz.popout.ui

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import io.github.adnanbkz.popout.core.SensitivePermission
import io.github.adnanbkz.popout.ui.kit.ButtonKind
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.PixelButton
import io.github.adnanbkz.popout.ui.kit.PixelDialog
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.tr

/** What a permission is for, before Android asks for it. */
@Composable
fun DisclosureDialog(permission: SensitivePermission, onContinue: () -> Unit, onNotNow: () -> Unit) {
    PixelDialog(
        title = tr(permission.titleKey),
        onClose = onNotNow,
        buttons = {
            PixelButton(tr("discloseContinue"), onContinue, Modifier.fillMaxWidth(), kind = ButtonKind.MAIN)
            PixelButton(tr("notNow"), onNotNow, Modifier.fillMaxWidth())
        }
    ) {
        Words(tr(permission.bodyKey))
        Words(tr(permission.localKey))
        Hint(tr(permission.revokeKey))
    }
}

/** Start was pressed and pop_OUT can't see which app is open: a plain clock has to be a choice. */
@Composable
fun StartGate(onAllow: () -> Unit, onJustClock: () -> Unit, onClose: () -> Unit) {
    PixelDialog(
        title = tr("gateTitle"),
        onClose = onClose,
        buttons = {
            PixelButton(tr("gateAllow"), onAllow, Modifier.fillMaxWidth(), kind = ButtonKind.MAIN)
            PixelButton(tr("gateTimer"), onJustClock, Modifier.fillMaxWidth())
        }
    ) {
        Words(tr(SensitivePermission.USAGE_ACCESS.bodyKey))
        Words(tr(SensitivePermission.USAGE_ACCESS.localKey))
        Hint(tr(SensitivePermission.USAGE_ACCESS.revokeKey))
    }
}
