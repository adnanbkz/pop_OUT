package io.github.adnanbkz.popout.ui.screens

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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AppBlocking
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Dns
import androidx.compose.material.icons.rounded.GppGood
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.ShieldPlanner
import io.github.adnanbkz.popout.core.ShieldValidator
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.InstalledAppInfo
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.service.AppRuntime
import io.github.adnanbkz.popout.service.PermissionsHelper
import io.github.adnanbkz.popout.ui.components.AppIconBadge
import io.github.adnanbkz.popout.ui.components.presetIconVector
import io.github.adnanbkz.popout.ui.theme.LocalLang
import io.github.adnanbkz.popout.ui.theme.LocalPopOutPalette
import io.github.adnanbkz.popout.ui.theme.tr
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private enum class AppListTarget { ALLOW, DISTRACT, BLOCK }

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun PresetsScreen(
    state: PersistedState,
    activePreset: Preset,
    canDeleteActive: Boolean,
    canDrawOverlays: Boolean,
    onRequestOverlay: () -> Unit,
    onSelectPreset: (String) -> Unit,
    onUpdatePreset: (String, (Preset) -> Preset) -> Unit,
    onCreatePreset: (name: String, iconKey: String, accentHex: Long) -> Unit,
    onDeletePreset: (String) -> Unit,
    onRequestVpnConsent: () -> Unit
) {
    val palette = LocalPopOutPalette.current
    val lang = LocalLang.current
    val context = LocalContext.current
    val haptics = LocalHapticFeedback.current
    val scroll = rememberScrollState()

    var pickerTarget by remember { mutableStateOf<AppListTarget?>(null) }
    var showIpDialog by remember { mutableStateOf(false) }
    var showSafetyDialog by remember { mutableStateOf(false) }
    var showNewProfileDialog by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }

    var installedApps by remember { mutableStateOf<List<InstalledAppInfo>>(emptyList()) }
    LaunchedEffect(Unit) {
        installedApps = withContext(Dispatchers.IO) {
            PermissionsHelper.loadInstalledLauncherApps(context)
        }
    }

    val labelLookup = remember(installedApps) {
        installedApps.associate { it.packageName.lowercase() to it.label }
    }

    fun resolveLabel(pkg: String): String =
        labelLookup[pkg.lowercase()] ?: AppCatalog.labelFor(pkg)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(scroll)
            .padding(horizontal = 20.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        // Screen Title + Delete custom profile action
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = tr("nav_presets"),
                style = MaterialTheme.typography.headlineMedium,
                color = palette.textPrimary,
                modifier = Modifier.semantics { heading() }
            )
            // The profile a running session uses can't be deleted (it would change the rules mid-session).
            if (canDeleteActive && activePreset.id.startsWith("custom_")) {
                IconButton(onClick = { confirmDelete = true }) {
                    Icon(
                        imageVector = Icons.Rounded.DeleteOutline,
                        contentDescription = tr("presets_delete"),
                        tint = palette.danger
                    )
                }
            }
        }

        if (confirmDelete) {
            AlertDialog(
                onDismissRequest = { confirmDelete = false },
                containerColor = palette.surface,
                title = {
                    Text(
                        text = tr("presets_delete_confirm_title").replace("{name}", localizedPresetName(activePreset)),
                        color = palette.textPrimary
                    )
                },
                text = {
                    Text(
                        text = tr("presets_delete_confirm_body"),
                        style = MaterialTheme.typography.bodyMedium,
                        color = palette.textSecondary
                    )
                },
                confirmButton = {
                    TextButton(onClick = {
                        confirmDelete = false
                        onDeletePreset(activePreset.id)
                    }) {
                        Text(tr("presets_delete"), color = palette.danger)
                    }
                },
                dismissButton = {
                    TextButton(onClick = { confirmDelete = false }) {
                        Text(tr("cancel"), color = palette.textSecondary)
                    }
                }
            )
        }

        // Horizontal Profile Switcher Strip + "+" New Profile Pill
        LazyRow(
            modifier = Modifier
                .fillMaxWidth()
                .selectableGroup(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(vertical = 2.dp)
        ) {
            items(state.presets, key = { it.id }) { preset ->
                val selected = preset.id == activePreset.id
                Surface(
                    shape = CircleShape,
                    color = if (selected) palette.accent else palette.surface,
                    border = BorderStroke(1.dp, if (selected) palette.accent else palette.border),
                    modifier = Modifier
                        .height(48.dp)
                        .clip(CircleShape)
                        .selectable(selected = selected, role = Role.RadioButton) {
                            if (state.settings.hapticsEnabled) {
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            }
                            onSelectPreset(preset.id)
                        }
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(7.dp)
                    ) {
                        Icon(
                            imageVector = presetIconVector(preset.iconKey),
                            contentDescription = null,
                            tint = if (selected) palette.onAccent else palette.textSecondary,
                            modifier = Modifier.size(17.dp)
                        )
                        Text(
                            text = localizedPresetName(preset),
                            style = MaterialTheme.typography.labelLarge,
                            color = if (selected) palette.onAccent else palette.textPrimary
                        )
                    }
                }
            }

            item {
                Surface(
                    shape = CircleShape,
                    color = palette.surfaceElevated,
                    border = BorderStroke(1.dp, palette.border),
                    modifier = Modifier
                        .size(48.dp)
                        .clip(CircleShape)
                        .clickable(role = Role.Button) { showNewProfileDialog = true }
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = tr("presets_add_profile"),
                            tint = palette.accent,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
            }
        }

        // ULTRA-VISUAL FOCUS SHIELD SELECTOR (3 Centered Icon-Orb Tiles, ZERO paragraphs underneath!)
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = tr("presets_shield_title"),
                    style = MaterialTheme.typography.titleMedium,
                    color = palette.textPrimary
                )
                // Default IconButton size: a 48dp touch target.
                IconButton(onClick = { showSafetyDialog = true }) {
                    Icon(
                        imageVector = Icons.Rounded.Info,
                        contentDescription = tr("shield_safety_title"),
                        tint = palette.textMuted,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .selectableGroup(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                ShieldOrbTile(
                    icon = Icons.Rounded.NotificationsActive,
                    label = tr("shield_gentle"),
                    selected = activePreset.blockMode == BlockMode.GENTLE,
                    onClick = {
                        if (state.settings.hapticsEnabled) {
                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        }
                        onUpdatePreset(activePreset.id) { it.copy(blockMode = BlockMode.GENTLE) }
                    },
                    modifier = Modifier.weight(1f)
                )
                ShieldOrbTile(
                    icon = Icons.Rounded.AppBlocking,
                    label = tr("shield_soft_app"),
                    selected = activePreset.blockMode == BlockMode.SOFT_APP,
                    onClick = {
                        if (state.settings.hapticsEnabled) {
                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        }
                        onUpdatePreset(activePreset.id) { it.copy(blockMode = BlockMode.SOFT_APP) }
                        // App Shield can't bring the user back without this permission.
                        if (!canDrawOverlays) onRequestOverlay()
                    },
                    modifier = Modifier.weight(1f)
                )
                ShieldOrbTile(
                    icon = Icons.Rounded.Shield,
                    label = tr("shield_strict"),
                    selected = activePreset.blockMode == BlockMode.STRICT_SHIELD,
                    onClick = {
                        if (state.settings.hapticsEnabled) {
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                        }
                        onUpdatePreset(activePreset.id) { it.copy(blockMode = BlockMode.STRICT_SHIELD) }
                        if (PermissionsHelper.hasVpnConsent(context)) {
                            AppRuntime.turnOnNetworkShield(context, activePreset.id)
                        } else {
                            onRequestVpnConsent()
                        }
                    },
                    modifier = Modifier.weight(1f)
                )
            }
        }

        // Without overlay permission App Shield falls back to a notification; say so, with the fix.
        if (activePreset.blockMode != BlockMode.GENTLE && !canDrawOverlays) {
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = palette.warning.copy(alpha = 0.12f),
                border = BorderStroke(1.dp, palette.warning.copy(alpha = 0.45f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(start = 14.dp, top = 10.dp, bottom = 10.dp, end = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.WarningAmber,
                        contentDescription = null,
                        tint = palette.warning,
                        modifier = Modifier.size(20.dp)
                    )
                    Text(
                        text = tr("shield_needs_overlay"),
                        style = MaterialTheme.typography.bodySmall,
                        color = palette.textPrimary,
                        modifier = Modifier.weight(1f)
                    )
                    TextButton(onClick = onRequestOverlay) {
                        Text(text = tr("perm_grant"), color = palette.accent)
                    }
                }
            }
        }

        // Visual Launchpad App Grids (3 columns with real Android app icons)
        VisualAppGridSection(
            title = tr("presets_allow_apps"),
            icon = Icons.Rounded.GppGood,
            tint = palette.accent,
            packages = activePreset.allowApps,
            resolveLabel = ::resolveLabel,
            // With the honest default only these apps move the timer, so an empty list says so.
            emptyHint = if (activePreset.countOtherApps) tr("presets_empty_apps") else tr("presets_allow_empty_strict"),
            onAdd = { pickerTarget = AppListTarget.ALLOW },
            onRemove = { pkg ->
                onUpdatePreset(activePreset.id) { it.copy(allowApps = it.allowApps - pkg) }
            }
        )

        CountOtherAppsRow(
            checked = activePreset.countOtherApps,
            onCheckedChange = { on ->
                onUpdatePreset(activePreset.id) { it.copy(countOtherApps = on) }
            }
        )

        VisualAppGridSection(
            title = tr("presets_distract_apps"),
            icon = Icons.Rounded.WarningAmber,
            tint = palette.warning,
            packages = activePreset.distractApps,
            resolveLabel = ::resolveLabel,
            onAdd = { pickerTarget = AppListTarget.DISTRACT },
            onRemove = { pkg ->
                onUpdatePreset(activePreset.id) { it.copy(distractApps = it.distractApps - pkg) }
            }
        )

        VisualAppGridSection(
            title = tr("presets_block_apps"),
            icon = Icons.Rounded.AppBlocking,
            tint = palette.danger,
            packages = activePreset.blockApps,
            resolveLabel = ::resolveLabel,
            onAdd = { pickerTarget = AppListTarget.BLOCK },
            onRemove = { pkg ->
                onUpdatePreset(activePreset.id) { it.copy(blockApps = it.blockApps - pkg) }
            }
        )

        // Blocked Public IPs / CIDR Chips Section (zero-INTERNET local VPN blackhole).
        // Say plainly when the list does nothing, instead of letting the user assume it works.
        // Same installed-app check as Full Shield: if none of the blocked apps are on the phone,
        // the shield does block the IPs. Re-checked when the app list reloads (screen re-opened).
        val ipsIgnored = remember(activePreset.blockMode, activePreset.blockApps, activePreset.blockIps, installedApps) {
            ShieldPlanner.ipsIgnored(activePreset) { PermissionsHelper.isPackageInstalled(context, it) }
        }
        val ipNote = when {
            activePreset.blockIps.isEmpty() -> null
            activePreset.blockMode != BlockMode.STRICT_SHIELD -> tr("presets_ips_need_full_shield")
            ipsIgnored -> tr("shield_ips_ignored")
            else -> null
        }
        TokenChipSection(
            title = tr("presets_block_ips"),
            icon = Icons.Rounded.Dns,
            tint = palette.danger,
            items = activePreset.blockIps,
            emptyHint = tr("presets_empty_ips"),
            note = ipNote,
            onAdd = { showIpDialog = true },
            onRemove = { ip ->
                onUpdatePreset(activePreset.id) { it.copy(blockIps = it.blockIps - ip) }
            }
        )

        Spacer(modifier = Modifier.height(10.dp))
    }

    // Visual App Picker ModalBottomSheet
    pickerTarget?.let { target ->
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        val currentList = when (target) {
            AppListTarget.ALLOW -> activePreset.allowApps
            AppListTarget.DISTRACT -> activePreset.distractApps
            AppListTarget.BLOCK -> activePreset.blockApps
        }
        var search by remember { mutableStateOf("") }
        var showInstalledTab by remember { mutableStateOf(installedApps.isNotEmpty()) }
        var customError by remember { mutableStateOf<String?>(null) }

        ModalBottomSheet(
            onDismissRequest = { pickerTarget = null },
            sheetState = sheetState,
            containerColor = palette.surface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = tr("presets_add_app"),
                    style = MaterialTheme.typography.titleLarge,
                    color = palette.textPrimary
                )

                OutlinedTextField(
                    value = search,
                    onValueChange = {
                        search = it
                        customError = null
                    },
                    placeholder = { Text(tr("presets_search"), color = palette.textMuted) },
                    leadingIcon = {
                        Icon(Icons.Rounded.Search, contentDescription = null, tint = palette.textMuted)
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = palette.accent,
                        unfocusedBorderColor = palette.border,
                        focusedTextColor = palette.textPrimary,
                        unfocusedTextColor = palette.textPrimary
                    ),
                    modifier = Modifier.fillMaxWidth()
                )

                if (customError != null) {
                    Text(
                        text = customError!!,
                        style = MaterialTheme.typography.labelMedium,
                        color = palette.danger
                    )
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = showInstalledTab,
                        onClick = { showInstalledTab = true },
                        label = { Text(tr("presets_installed")) }
                    )
                    FilterChip(
                        selected = !showInstalledTab,
                        onClick = { showInstalledTab = false },
                        label = { Text(tr("presets_popular")) }
                    )
                }

                val q = search.trim().lowercase()
                val candidates: List<Pair<String, String>> = remember(showInstalledTab, installedApps, q) {
                    val base = if (showInstalledTab && installedApps.isNotEmpty()) {
                        installedApps.map { it.packageName to it.label }
                    } else {
                        AppCatalog.popularApps.map { it.packageName to it.name }
                    }
                    if (q.isEmpty()) base
                    else base.filter { (pkg, lbl) ->
                        lbl.lowercase().contains(q) || pkg.lowercase().contains(q)
                    }
                }

                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 360.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(candidates, key = { it.first }) { (pkg, label) ->
                        val isAdded = currentList.any { it.equals(pkg, ignoreCase = true) }
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = if (isAdded) palette.accentContainer else palette.surfaceElevated,
                            border = BorderStroke(
                                1.dp,
                                if (isAdded) palette.accent else palette.border
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                // Adds or removes the app, so it reads as a checkbox: "YouTube, checked".
                                .toggleable(value = isAdded, role = Role.Checkbox) {
                                    if (target == AppListTarget.BLOCK && ShieldValidator.isProtectedPackage(pkg)) {
                                        customError = I18n.t(lang, "err_protected_pkg")
                                        return@toggleable
                                    }
                                    customError = null
                                    onUpdatePreset(activePreset.id) { p ->
                                        when (target) {
                                            AppListTarget.ALLOW -> p.copy(
                                                allowApps = toggleItem(p.allowApps, pkg)
                                            )
                                            AppListTarget.DISTRACT -> p.copy(
                                                distractApps = toggleItem(p.distractApps, pkg)
                                            )
                                            AppListTarget.BLOCK -> p.copy(
                                                blockApps = toggleItem(p.blockApps, pkg)
                                            )
                                        }
                                    }
                                }
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                AppIconBadge(packageName = pkg, size = 38.dp)
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = label,
                                        style = MaterialTheme.typography.titleMedium,
                                        color = palette.textPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = pkg,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = palette.textMuted,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                                Icon(
                                    imageVector = if (isAdded) Icons.Rounded.CheckCircle else Icons.Rounded.Add,
                                    contentDescription = null,
                                    tint = if (isAdded) palette.accent else palette.textMuted,
                                    modifier = Modifier.size(22.dp)
                                )
                            }
                        }
                    }

                    // Allow adding a typed custom package ID if user entered one with a dot
                    if (q.contains('.') && candidates.none { it.first.equals(q, ignoreCase = true) }) {
                        item {
                            Button(
                                onClick = {
                                    if (target == AppListTarget.BLOCK && ShieldValidator.isProtectedPackage(q)) {
                                        customError = I18n.t(lang, "err_protected_pkg")
                                    } else {
                                        onUpdatePreset(activePreset.id) { p ->
                                            when (target) {
                                                AppListTarget.ALLOW -> p.copy(allowApps = (p.allowApps + q).distinct())
                                                AppListTarget.DISTRACT -> p.copy(distractApps = (p.distractApps + q).distinct())
                                                AppListTarget.BLOCK -> p.copy(blockApps = (p.blockApps + q).distinct())
                                            }
                                        }
                                        pickerTarget = null
                                    }
                                },
                                shape = CircleShape,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text("${tr("presets_custom_pkg")}: $q")
                            }
                        }
                    }
                }
            }
        }
    }

    // Add Public IP / CIDR Dialog with strict ShieldValidator check
    if (showIpDialog) {
        ValidatedInputDialog(
            title = tr("presets_add_ip"),
            hint = tr("presets_ip_hint"),
            onDismiss = { showIpDialog = false },
            onValidateAndSubmit = { raw ->
                val valid = ShieldValidator.validatePublicIpOrCidr(raw)
                    ?: return@ValidatedInputDialog I18n.t(lang, "err_invalid_ip")
                if (activePreset.blockIps.any { it.equals(valid.canonical, ignoreCase = true) }) {
                    return@ValidatedInputDialog I18n.t(lang, "err_duplicate")
                }
                onUpdatePreset(activePreset.id) { it.copy(blockIps = it.blockIps + valid.canonical) }
                showIpDialog = false
                null
            }
        )
    }

    // Safety Guarantees Info Dialog
    if (showSafetyDialog) {
        AlertDialog(
            onDismissRequest = { showSafetyDialog = false },
            containerColor = palette.surface,
            title = {
                Text(
                    text = tr("shield_safety_title"),
                    style = MaterialTheme.typography.titleLarge,
                    color = palette.textPrimary
                )
            },
            text = {
                Text(
                    text = tr("shield_safety_body"),
                    style = MaterialTheme.typography.bodyMedium,
                    color = palette.textSecondary
                )
            },
            confirmButton = {
                TextButton(onClick = { showSafetyDialog = false }) {
                    Text(tr("done"), color = palette.accent)
                }
            }
        )
    }

    // Create Custom Profile Dialog
    if (showNewProfileDialog) {
        var profileName by remember { mutableStateOf("") }
        var iconKey by remember { mutableStateOf("code") }
        val icons = listOf("code", "work", "study", "writing", "bolt")
        AlertDialog(
            onDismissRequest = { showNewProfileDialog = false },
            containerColor = palette.surface,
            title = {
                Text(tr("presets_add_profile"), color = palette.textPrimary)
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    OutlinedTextField(
                        value = profileName,
                        onValueChange = { profileName = it.take(20) },
                        placeholder = { Text(tr("presets_profile_name"), color = palette.textMuted) },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    )
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.selectableGroup()
                    ) {
                        icons.forEach { key ->
                            val picked = iconKey == key
                            Surface(
                                shape = CircleShape,
                                color = if (picked) palette.accentContainer else palette.surfaceElevated,
                                border = BorderStroke(1.dp, if (picked) palette.accent else palette.border),
                                modifier = Modifier
                                    .size(48.dp)
                                    .clip(CircleShape)
                                    .selectable(selected = picked, role = Role.RadioButton) { iconKey = key }
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        imageVector = presetIconVector(key),
                                        contentDescription = presetIconLabel(key),
                                        tint = if (picked) palette.accent else palette.textSecondary,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        if (profileName.isNotBlank()) {
                            onCreatePreset(profileName, iconKey, 0xFF22C58B)
                            showNewProfileDialog = false
                        }
                    },
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = palette.accent,
                        contentColor = palette.onAccent
                    )
                ) {
                    Text(tr("add"))
                }
            },
            dismissButton = {
                TextButton(onClick = { showNewProfileDialog = false }) {
                    Text(tr("cancel"), color = palette.textSecondary)
                }
            }
        )
    }
}

/**
 * Centered glowing vector icon-orb tile — strictly ZERO prose underneath!
 */
@Composable
private fun ShieldOrbTile(
    icon: ImageVector,
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val palette = LocalPopOutPalette.current
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = if (selected) palette.accentContainer else palette.surface,
        border = BorderStroke(
            width = if (selected) 1.5.dp else 1.dp,
            color = if (selected) palette.accent else palette.border
        ),
        modifier = modifier
            .height(98.dp)
            .clip(RoundedCornerShape(16.dp))
            .selectable(selected = selected, role = Role.RadioButton, onClick = onClick)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 8.dp, vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Box(
                modifier = Modifier
                    .size(42.dp)
                    .clip(CircleShape)
                    .background(
                        if (selected) palette.accent.copy(alpha = 0.22f)
                        else palette.surfaceElevated
                    ),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = icon,
                    // The label is right below; saying it twice only slows screen-reader users down.
                    contentDescription = null,
                    tint = if (selected) palette.accent else palette.textSecondary,
                    modifier = Modifier.size(22.dp)
                )
            }
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelLarge,
                color = if (selected) palette.textPrimary else palette.textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center
            )
        }
    }
}

/** Per-profile choice between the honest default and the old lenient rule (see Preset.countOtherApps). */
@Composable
private fun CountOtherAppsRow(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    val palette = LocalPopOutPalette.current
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = palette.surface,
        border = BorderStroke(1.dp, palette.border),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .toggleable(value = checked, role = Role.Switch, onValueChange = onCheckedChange)
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = tr("presets_count_other_title"),
                    style = MaterialTheme.typography.titleMedium,
                    color = palette.textPrimary
                )
                Text(
                    text = if (checked) tr("presets_count_other_on") else tr("presets_count_other_off"),
                    style = MaterialTheme.typography.bodySmall,
                    color = palette.textSecondary
                )
            }
            Switch(
                checked = checked,
                // The whole row toggles, so the switch itself stays a plain indicator.
                onCheckedChange = null,
                colors = SwitchDefaults.colors(
                    checkedThumbColor = palette.onAccent,
                    checkedTrackColor = palette.accent
                )
            )
        }
    }
}

@Composable
private fun VisualAppGridSection(
    title: String,
    icon: ImageVector,
    tint: Color,
    packages: List<String>,
    resolveLabel: (String) -> String,
    emptyHint: String? = null,
    onAdd: () -> Unit,
    onRemove: (String) -> Unit
) {
    val palette = LocalPopOutPalette.current
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = palette.surface,
        border = BorderStroke(1.dp, palette.border),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
                    Text(
                        text = title,
                        style = MaterialTheme.typography.titleMedium,
                        color = palette.textPrimary
                    )
                    Surface(shape = CircleShape, color = palette.surfaceElevated) {
                        Text(
                            text = packages.size.toString(),
                            style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = "tnum"),
                            color = palette.textSecondary,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                        )
                    }
                }

                AddToListButton(listTitle = title, onAdd = onAdd)
            }

            if (packages.isEmpty()) {
                Text(
                    text = emptyHint ?: tr("presets_empty_apps"),
                    style = MaterialTheme.typography.labelMedium,
                    color = palette.textMuted,
                    modifier = Modifier.padding(vertical = 4.dp)
                )
            } else {
                val rows = packages.chunked(3)
                val removeTemplate = tr("a11y_remove_item")
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    rows.forEach { rowPkgs ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            rowPkgs.forEach { pkg ->
                                val appLabel = resolveLabel(pkg)
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(14.dp))
                                        .background(palette.surfaceElevated)
                                ) {
                                    Column(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(top = 10.dp, bottom = 8.dp, start = 6.dp, end = 6.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        AppIconBadge(packageName = pkg, size = 40.dp)
                                        Text(
                                            text = appLabel,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = palette.textPrimary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            textAlign = TextAlign.Center
                                        )
                                    }

                                    // A 48dp touch target in the corner, drawn as the small round "x".
                                    Box(
                                        modifier = Modifier
                                            .align(Alignment.TopEnd)
                                            .size(48.dp)
                                            .clip(RoundedCornerShape(topEnd = 14.dp))
                                            .clickable(role = Role.Button) { onRemove(pkg) }
                                            .semantics { contentDescription = removeTemplate.replace("{app}", appLabel) }
                                            .padding(top = 6.dp, end = 6.dp),
                                        contentAlignment = Alignment.TopEnd
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(20.dp)
                                                .clip(CircleShape)
                                                .background(palette.surface),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Icon(
                                                imageVector = Icons.Rounded.Close,
                                                contentDescription = null,
                                                tint = palette.textMuted,
                                                modifier = Modifier.size(12.dp)
                                            )
                                        }
                                    }
                                }
                            }
                            repeat(3 - rowPkgs.size) {
                                Spacer(modifier = Modifier.weight(1f))
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TokenChipSection(
    title: String,
    icon: ImageVector,
    tint: Color,
    items: List<String>,
    emptyHint: String,
    note: String? = null,
    onAdd: () -> Unit,
    onRemove: (String) -> Unit
) {
    val palette = LocalPopOutPalette.current
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = palette.surface,
        border = BorderStroke(1.dp, palette.border),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
                    Text(
                        text = title,
                        style = MaterialTheme.typography.titleMedium,
                        color = palette.textPrimary
                    )
                    Surface(shape = CircleShape, color = palette.surfaceElevated) {
                        Text(
                            text = items.size.toString(),
                            style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = "tnum"),
                            color = palette.textSecondary,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                        )
                    }
                }

                AddToListButton(listTitle = title, onAdd = onAdd)
            }

            if (note != null) {
                Row(
                    verticalAlignment = Alignment.Top,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Info,
                        contentDescription = null,
                        tint = palette.warning,
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = note,
                        style = MaterialTheme.typography.bodySmall,
                        color = palette.textSecondary
                    )
                }
            }

            if (items.isEmpty()) {
                Text(
                    text = emptyHint,
                    style = MaterialTheme.typography.labelMedium,
                    color = palette.textMuted
                )
            } else {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    val removeTemplate = tr("a11y_remove_item")
                    items.forEach { token ->
                        Surface(
                            shape = CircleShape,
                            color = palette.surfaceElevated,
                            border = BorderStroke(1.dp, palette.border)
                        ) {
                            Row(
                                modifier = Modifier.padding(start = 14.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = token,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = palette.textPrimary
                                )
                                // The whole end of the chip is the remove target (48dp), not just the "x".
                                Box(
                                    modifier = Modifier
                                        .size(48.dp)
                                        .clip(CircleShape)
                                        .clickable(role = Role.Button) { onRemove(token) }
                                        .semantics { contentDescription = removeTemplate.replace("{app}", token) },
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.Close,
                                        contentDescription = null,
                                        tint = palette.textMuted,
                                        modifier = Modifier.size(16.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ValidatedInputDialog(
    title: String,
    hint: String,
    onDismiss: () -> Unit,
    onValidateAndSubmit: (String) -> String?
) {
    val palette = LocalPopOutPalette.current
    var text by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = palette.surface,
        title = { Text(title, color = palette.textPrimary) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = text,
                    onValueChange = {
                        text = it
                        error = null
                    },
                    placeholder = { Text(hint, color = palette.textMuted) },
                    isError = error != null,
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                )
                if (error != null) {
                    Text(
                        text = error!!,
                        style = MaterialTheme.typography.labelMedium,
                        color = palette.danger
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = { error = onValidateAndSubmit(text) },
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(
                    containerColor = palette.accent,
                    contentColor = palette.onAccent
                )
            ) {
                Text(tr("add"))
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(tr("cancel"), color = palette.textSecondary)
            }
        }
    )
}

/** The round "+" in a list header: 48dp to touch, and named after its list for screen readers. */
@Composable
private fun AddToListButton(listTitle: String, onAdd: () -> Unit) {
    val palette = LocalPopOutPalette.current
    val description = tr("a11y_add_to_list").replace("{list}", listTitle)
    Surface(
        shape = CircleShape,
        color = palette.accentContainer,
        modifier = Modifier
            .size(48.dp)
            .clip(CircleShape)
            .clickable(role = Role.Button, onClick = onAdd)
            .semantics { contentDescription = description }
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(
                imageVector = Icons.Rounded.Add,
                contentDescription = null,
                tint = palette.accent,
                modifier = Modifier.size(20.dp)
            )
        }
    }
}

@Composable
private fun presetIconLabel(key: String): String = when (key) {
    "code" -> tr("preset_code")
    "work" -> tr("preset_work")
    "study" -> tr("preset_study")
    "writing" -> tr("preset_writing")
    else -> tr("a11y_icon_bolt")
}

private fun toggleItem(list: List<String>, pkg: String): List<String> =
    if (list.any { it.equals(pkg, ignoreCase = true) }) {
        list.filterNot { it.equals(pkg, ignoreCase = true) }
    } else {
        list + pkg
    }
