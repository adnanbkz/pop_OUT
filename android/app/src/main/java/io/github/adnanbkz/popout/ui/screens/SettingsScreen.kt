package io.github.adnanbkz.popout.ui.screens

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.RestartAlt
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.AlertDialog
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.core.net.toUri
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.Settings
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.core.Confirmations
import io.github.adnanbkz.popout.ui.theme.LocalPopOutPalette
import io.github.adnanbkz.popout.ui.theme.paletteFor
import io.github.adnanbkz.popout.ui.theme.tr
import kotlin.math.roundToInt

/** Where "Delete focus history" stands: it reads "deleted" only after the disk has it. */
private enum class HistoryDeletion { IDLE, WORKING, DONE, FAILED }

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SettingsScreen(
    state: PersistedState,
    permissions: PermissionSnapshot,
    onSetLanguage: (Lang?) -> Unit,
    onSetTheme: (AppThemeMode) -> Unit,
    onUpdateSettings: ((Settings) -> Settings) -> Unit,
    onRequestOverlayPermission: () -> Unit,
    onRequestUsagePermission: () -> Unit,
    onRequestNotificationPermission: () -> Unit,
    onRequestVpnPermission: () -> Unit,
    onEmergencyRestore: () -> Unit,
    // Deletes the history and calls back with whether the deletion reached the disk.
    onDeleteHistory: (done: (Boolean) -> Unit) -> Unit,
    sessionActive: Boolean = false
) {
    val palette = LocalPopOutPalette.current
    val context = LocalContext.current
    val scroll = rememberScrollState()
    var restoredBanner by remember { mutableStateOf(false) }
    var confirmRestore by remember { mutableStateOf(false) }
    var confirmDeleteHistory by remember { mutableStateOf(false) }
    var historyDeletion by remember { mutableStateOf(HistoryDeletion.IDLE) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(scroll)
            .padding(horizontal = 20.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text(
            text = tr("nav_settings"),
            style = MaterialTheme.typography.headlineMedium,
            color = palette.textPrimary,
            modifier = Modifier.semantics { heading() }
        )

        // "Device language" (the default) plus the 5 languages: EN, ZH, ES, AR (RTL), FR.
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = palette.surface,
            border = BorderStroke(1.dp, palette.border),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = tr("settings_language"),
                    style = MaterialTheme.typography.titleMedium,
                    color = palette.textPrimary,
                    modifier = Modifier.semantics { heading() }
                )
                val choices: List<Pair<Lang?, String>> =
                    listOf<Pair<Lang?, String>>(null to tr("settings_lang_device")) + Lang.entries.map { it to it.nativeName }
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.selectableGroup()
                ) {
                    choices.forEach { (lang, label) ->
                        val active = if (lang == null) state.settings.langAuto else !state.settings.langAuto && state.settings.lang == lang
                        Surface(
                            shape = CircleShape,
                            color = if (active) palette.accent else palette.surfaceElevated,
                            border = BorderStroke(1.dp, if (active) palette.accent else palette.border),
                            modifier = Modifier
                                .heightIn(min = 48.dp)
                                .clip(CircleShape)
                                .selectable(selected = active, role = Role.RadioButton) { onSetLanguage(lang) }
                        ) {
                            Box(
                                modifier = Modifier.padding(horizontal = 16.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = label,
                                    style = MaterialTheme.typography.labelLarge,
                                    color = if (active) palette.onAccent else palette.textPrimary
                                )
                            }
                        }
                    }
                }
                if (state.settings.langAuto) {
                    // Says which language "Device language" turned out to be.
                    Text(
                        text = tr("settings_lang_device_hint").replace("{lang}", state.settings.lang.nativeName),
                        style = MaterialTheme.typography.labelMedium,
                        color = palette.textMuted
                    )
                }
            }
        }

        // 5 Visual Theme Cards
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = palette.surface,
            border = BorderStroke(1.dp, palette.border),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = tr("settings_theme"),
                    style = MaterialTheme.typography.titleMedium,
                    color = palette.textPrimary
                )
                val themeItems = listOf(
                    AppThemeMode.AUTO to "theme_auto",
                    AppThemeMode.OBSIDIAN to "theme_obsidian",
                    AppThemeMode.PAPER to "theme_paper",
                    AppThemeMode.FOREST to "theme_forest",
                    AppThemeMode.SAKURA to "theme_sakura"
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.selectableGroup()
                ) {
                    themeItems.forEach { (mode, labelKey) ->
                        val active = state.settings.theme == mode
                        val preview = paletteFor(mode, systemDark = true)
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = if (active) palette.accentContainer else palette.surfaceElevated,
                            border = BorderStroke(
                                width = if (active) 1.5.dp else 1.dp,
                                color = if (active) palette.accent else palette.border
                            ),
                            modifier = Modifier
                                .heightIn(min = 48.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .selectable(selected = active, role = Role.RadioButton) { onSetTheme(mode) }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 15.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(18.dp)
                                        .clip(CircleShape)
                                        .background(preview.bg)
                                        .padding(3.dp)
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxSize()
                                            .clip(CircleShape)
                                            .background(preview.accent)
                                    )
                                }
                                Text(
                                    text = tr(labelKey),
                                    style = MaterialTheme.typography.labelLarge,
                                    color = palette.textPrimary
                                )
                            }
                        }
                    }
                }
            }
        }

        // Android Permissions Hub
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = palette.surface,
            border = BorderStroke(1.dp, palette.border),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(
                    text = tr("settings_permissions"),
                    style = MaterialTheme.typography.titleMedium,
                    color = palette.textPrimary
                )
                PermissionActionRow(
                    label = tr("perm_overlay"),
                    hint = tr("perm_overlay_hint"),
                    granted = permissions.overlay,
                    onGrant = onRequestOverlayPermission
                )
                PermissionActionRow(
                    label = tr("perm_usage"),
                    hint = tr("perm_usage_hint"),
                    granted = permissions.usageStats,
                    onGrant = onRequestUsagePermission
                )
                PermissionActionRow(
                    label = tr("perm_notif"),
                    hint = tr("perm_notif_hint"),
                    granted = permissions.notifications,
                    onGrant = onRequestNotificationPermission
                )
                PermissionActionRow(
                    label = tr("perm_vpn"),
                    hint = tr("perm_vpn_hint"),
                    granted = permissions.vpnPrepared,
                    onGrant = onRequestVpnPermission
                )
            }
        }

        // Timing & Haptics Controls (Native Material 3 Sliders & Switch)
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = palette.surface,
            border = BorderStroke(1.dp, palette.border),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = tr("settings_behavior"),
                    style = MaterialTheme.typography.titleMedium,
                    color = palette.textPrimary
                )

                TimingSliderRow(
                    label = tr("settings_grace"),
                    value = state.settings.graceSec,
                    range = 3f..30f,
                    unit = tr("sec_short"),
                    onChanged = { v -> onUpdateSettings { it.copy(graceSec = v) } }
                )
                TimingSliderRow(
                    label = tr("settings_repeat"),
                    value = state.settings.repeatSec,
                    range = 20f..180f,
                    unit = tr("sec_short"),
                    onChanged = { v -> onUpdateSettings { it.copy(repeatSec = v) } }
                )
                TimingSliderRow(
                    label = tr("settings_idle"),
                    value = state.settings.idlePauseSec,
                    range = 60f..300f,
                    unit = tr("sec_short"),
                    onChanged = { v -> onUpdateSettings { it.copy(idlePauseSec = v) } }
                )

                // The whole row toggles, so the switch is read with its name.
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .toggleable(
                            value = state.settings.hapticsEnabled,
                            role = Role.Switch,
                            onValueChange = { enabled -> onUpdateSettings { it.copy(hapticsEnabled = enabled) } }
                        ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = tr("settings_haptics"),
                        style = MaterialTheme.typography.bodyMedium,
                        color = palette.textPrimary,
                        modifier = Modifier.weight(1f)
                    )
                    Switch(
                        checked = state.settings.hapticsEnabled,
                        onCheckedChange = null,
                        colors = SwitchDefaults.colors(
                            checkedThumbColor = palette.onAccent,
                            checkedTrackColor = palette.accent
                        )
                    )
                }

                // For people bothered by motion: the pet keeps still everywhere, including the overlay.
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .toggleable(
                            value = state.settings.calmPet,
                            role = Role.Switch,
                            onValueChange = { calm -> onUpdateSettings { it.copy(calmPet = calm) } }
                        ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = tr("settings_calm_pet"),
                            style = MaterialTheme.typography.bodyMedium,
                            color = palette.textPrimary
                        )
                        Text(
                            text = tr("settings_calm_pet_hint"),
                            style = MaterialTheme.typography.bodySmall,
                            color = palette.textMuted
                        )
                    }
                    Switch(
                        checked = state.settings.calmPet,
                        onCheckedChange = null,
                        colors = SwitchDefaults.colors(
                            checkedThumbColor = palette.onAccent,
                            checkedTrackColor = palette.accent
                        )
                    )
                }
            }
        }

        // What pop_OUT keeps and doesn't, in plain words, with the full policy one tap away.
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = palette.surface,
            border = BorderStroke(1.dp, palette.border),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Lock,
                        contentDescription = null,
                        tint = palette.accent,
                        modifier = Modifier.size(18.dp)
                    )
                    Text(
                        text = tr("settings_privacy_title"),
                        style = MaterialTheme.typography.titleMedium,
                        color = palette.textPrimary
                    )
                }
                Text(
                    text = tr("settings_privacy_body"),
                    style = MaterialTheme.typography.bodyMedium,
                    color = palette.textSecondary
                )
                TextButton(
                    onClick = { openPrivacyPolicy(context) },
                    contentPadding = PaddingValues(horizontal = 0.dp, vertical = 4.dp)
                ) {
                    Text(text = tr("settings_privacy_full"), color = palette.accent)
                    Spacer(modifier = Modifier.width(4.dp))
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.OpenInNew,
                        contentDescription = null,
                        tint = palette.accent,
                        modifier = Modifier.size(14.dp)
                    )
                }
                // Asks first: this can't be undone. Says "deleted" only once the disk has it.
                val canDelete = historyDeletion == HistoryDeletion.IDLE || historyDeletion == HistoryDeletion.FAILED
                TextButton(
                    onClick = { confirmDeleteHistory = true },
                    enabled = canDelete,
                    contentPadding = PaddingValues(horizontal = 0.dp, vertical = 4.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.DeleteOutline,
                        contentDescription = null,
                        tint = if (canDelete) palette.danger else palette.textMuted,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = tr(if (historyDeletion == HistoryDeletion.DONE) "history_deleted" else "settings_delete_history"),
                        color = if (canDelete) palette.danger else palette.textMuted
                    )
                }
                if (historyDeletion == HistoryDeletion.FAILED) {
                    Text(
                        text = tr("history_delete_failed"),
                        style = MaterialTheme.typography.bodyMedium,
                        color = palette.danger,
                        // Read out by TalkBack as soon as it appears.
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }
                    )
                }
            }
        }

        if (confirmDeleteHistory) {
            AlertDialog(
                onDismissRequest = { confirmDeleteHistory = false },
                containerColor = palette.surface,
                title = { Text(tr("delete_history_title"), color = palette.textPrimary) },
                text = {
                    Text(
                        text = tr("delete_history_body"),
                        style = MaterialTheme.typography.bodyMedium,
                        color = palette.textSecondary
                    )
                },
                confirmButton = {
                    TextButton(onClick = {
                        confirmDeleteHistory = false
                        historyDeletion = HistoryDeletion.WORKING
                        onDeleteHistory { ok ->
                            historyDeletion = if (ok) HistoryDeletion.DONE else HistoryDeletion.FAILED
                        }
                    }) {
                        Text(tr("delete_history_confirm"), color = palette.danger)
                    }
                },
                dismissButton = {
                    TextButton(onClick = { confirmDeleteHistory = false }) {
                        Text(tr("cancel"), color = palette.textSecondary)
                    }
                }
            )
        }

        // Emergency Shield Restore
        OutlinedButton(
            onClick = {
                if (Confirmations.restoreNeedsConfirm(sessionActive)) {
                    confirmRestore = true
                } else {
                    onEmergencyRestore()
                    restoredBanner = true
                }
            },
            shape = CircleShape,
            border = BorderStroke(1.dp, palette.danger.copy(alpha = 0.65f)),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = palette.danger),
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp)
        ) {
            Icon(Icons.Rounded.RestartAlt, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = if (restoredBanner) tr("settings_restored") else tr("settings_emergency_restore"),
                style = MaterialTheme.typography.labelLarge
            )
        }

        if (confirmRestore) {
            AlertDialog(
                onDismissRequest = { confirmRestore = false },
                containerColor = palette.surface,
                title = { Text(tr("settings_restore_confirm_title"), color = palette.textPrimary) },
                text = {
                    Text(
                        text = tr("settings_restore_confirm_body"),
                        style = MaterialTheme.typography.bodyMedium,
                        color = palette.textSecondary
                    )
                },
                confirmButton = {
                    TextButton(onClick = {
                        confirmRestore = false
                        onEmergencyRestore()
                        restoredBanner = true
                    }) {
                        Text(tr("settings_emergency_restore"), color = palette.danger)
                    }
                },
                dismissButton = {
                    TextButton(onClick = { confirmRestore = false }) {
                        Text(tr("cancel"), color = palette.textSecondary)
                    }
                }
            )
        }

        // 100% Local Offline Privacy Badge
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 4.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = Icons.Rounded.Lock,
                contentDescription = null,
                tint = palette.textMuted,
                modifier = Modifier.size(14.dp)
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(
                text = tr("settings_privacy_badge"),
                style = MaterialTheme.typography.labelMedium,
                color = palette.textMuted
            )
        }

        Spacer(modifier = Modifier.height(10.dp))
    }
}

/**
 * The full policy lives in the repository next to the code, so anyone can check it against the code.
 * It opens in the browser; pop_OUT itself has no internet access.
 */
private const val PRIVACY_POLICY_URL = "https://github.com/adnanbkz/pop_OUT/blob/main/docs/PRIVACY.md"

private fun openPrivacyPolicy(context: Context) {
    try {
        context.startActivity(
            Intent(Intent.ACTION_VIEW, PRIVACY_POLICY_URL.toUri()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
    } catch (_: Exception) {
        // No browser on the device: the summary above is still there.
    }
}

@Composable
fun PermissionActionRow(
    label: String,
    granted: Boolean,
    onGrant: () -> Unit,
    hint: String? = null
) {
    val palette = LocalPopOutPalette.current
    // The whole row is the button (at least 48dp tall), not just the small "Enable" pill, and a
    // screen reader reads the permission, its purpose and its state in one go.
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(palette.surfaceElevated)
            .then(
                if (granted) {
                    // Nothing to do once granted, and no confusing "disabled" announcement.
                    Modifier.semantics(mergeDescendants = true) {}
                } else {
                    Modifier.clickable(role = Role.Button, onClickLabel = tr("perm_grant"), onClick = onGrant)
                }
            )
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(end = 10.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.bodyMedium,
                color = palette.textPrimary
            )
            if (hint != null) {
                Text(
                    text = hint,
                    style = MaterialTheme.typography.labelSmall,
                    color = palette.textMuted
                )
            }
        }
        Surface(
            shape = CircleShape,
            color = if (granted) palette.accentContainer else palette.accent
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp)
            ) {
                if (granted) {
                    Icon(
                        imageVector = Icons.Rounded.CheckCircle,
                        contentDescription = null,
                        tint = palette.accent,
                        modifier = Modifier.size(14.dp)
                    )
                }
                Text(
                    text = if (granted) tr("perm_granted") else tr("perm_grant"),
                    style = MaterialTheme.typography.labelMedium,
                    color = if (granted) palette.accent else palette.onAccent
                )
            }
        }
    }
}

@Composable
private fun TimingSliderRow(
    label: String,
    value: Int,
    range: ClosedFloatingPointRange<Float>,
    unit: String,
    onChanged: (Int) -> Unit
) {
    val palette = LocalPopOutPalette.current
    // While dragging, only this local value changes; the setting is saved once, when the finger lifts.
    var dragValue by remember(value) { mutableFloatStateOf(value.toFloat().coerceIn(range.start, range.endInclusive)) }
    Column {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(text = label, style = MaterialTheme.typography.bodyMedium, color = palette.textSecondary)
            Text(
                text = "${dragValue.roundToInt()}$unit",
                style = MaterialTheme.typography.labelLarge.copy(fontFeatureSettings = "tnum"),
                color = palette.accent
            )
        }
        Slider(
            modifier = Modifier.semantics { contentDescription = label },
            value = dragValue,
            onValueChange = { dragValue = it },
            onValueChangeFinished = {
                val rounded = dragValue.roundToInt()
                if (rounded != value) onChanged(rounded)
            },
            valueRange = range,
            colors = SliderDefaults.colors(
                thumbColor = palette.accent,
                activeTrackColor = palette.accent,
                inactiveTrackColor = palette.border
            )
        )
    }
}
