package io.github.adnanbkz.popout.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.ToggleOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.SensitivePermission
import io.github.adnanbkz.popout.ui.theme.LocalPopOutPalette
import io.github.adnanbkz.popout.ui.theme.tr

/**
 * The plain-words explanation for a sensitive permission: what pop_OUT reads or does, that it
 * stays on the phone, and how to turn it off. Used by the dialog below and by onboarding.
 */
@Composable
fun PermissionDisclosureText(permission: SensitivePermission) {
    val palette = LocalPopOutPalette.current
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(
            text = tr(permission.bodyKey),
            style = MaterialTheme.typography.bodyMedium,
            color = palette.textPrimary
        )
        DisclosureLine(Icons.Rounded.Lock, tr(permission.localKey))
        DisclosureLine(Icons.Rounded.ToggleOff, tr(permission.revokeKey))
    }
}

@Composable
private fun DisclosureLine(icon: ImageVector, text: String) {
    val palette = LocalPopOutPalette.current
    Row(
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Icon(icon, contentDescription = null, tint = palette.accent, modifier = Modifier.size(16.dp))
        Text(text = text, style = MaterialTheme.typography.bodySmall, color = palette.textSecondary)
    }
}

/**
 * Shown before Android's permission screen opens (see DisclosureGate). Android's own screens
 * don't say why pop_OUT asks, so this does, and nothing opens unless the user taps Continue.
 */
@Composable
fun PermissionDisclosureDialog(
    permission: SensitivePermission,
    onContinue: () -> Unit,
    onNotNow: () -> Unit,
    title: String = tr(permission.titleKey),
    continueLabel: String = tr("disclose_continue"),
    notNowLabel: String = tr("disclose_not_now")
) {
    val palette = LocalPopOutPalette.current
    AlertDialog(
        onDismissRequest = onNotNow,
        containerColor = palette.surface,
        title = {
            Text(
                text = title,
                style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.SemiBold),
                color = palette.textPrimary
            )
        },
        text = {
            Column(modifier = Modifier.verticalScroll(rememberScrollState())) {
                PermissionDisclosureText(permission)
            }
        },
        confirmButton = {
            TextButton(onClick = onContinue) {
                Text(continueLabel, color = palette.accent)
            }
        },
        dismissButton = {
            TextButton(onClick = onNotNow) {
                Text(notNowLabel, color = palette.textSecondary)
            }
        }
    )
}
