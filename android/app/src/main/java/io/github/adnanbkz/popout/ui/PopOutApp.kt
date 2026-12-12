package io.github.adnanbkz.popout.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.BarChart
import androidx.compose.material.icons.rounded.Pets
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Timer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.ui.components.rememberToday
import io.github.adnanbkz.popout.core.PresetRules
import io.github.adnanbkz.popout.core.SessionHonesty
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.service.AppRuntime
import io.github.adnanbkz.popout.service.FocusShieldVpnService
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.service.PermissionsHelper
import io.github.adnanbkz.popout.ui.screens.FocusScreen
import io.github.adnanbkz.popout.ui.screens.InsightsScreen
import io.github.adnanbkz.popout.ui.screens.PermissionActionRow
import io.github.adnanbkz.popout.ui.screens.PetsScreen
import io.github.adnanbkz.popout.ui.screens.PresetsScreen
import io.github.adnanbkz.popout.ui.screens.SettingsScreen
import io.github.adnanbkz.popout.ui.theme.LocalPopOutPalette
import io.github.adnanbkz.popout.ui.theme.PopOutTheme
import io.github.adnanbkz.popout.ui.theme.tr

private enum class NavTab(val labelKey: String, val icon: ImageVector) {
    FOCUS("nav_focus", Icons.Rounded.Timer),
    PRESETS("nav_presets", Icons.Rounded.Shield),
    PETS("nav_pets", Icons.Rounded.Pets),
    INSIGHTS("nav_insights", Icons.Rounded.BarChart),
    SETTINGS("nav_settings", Icons.Rounded.Settings)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PopOutApp(
    permissions: PermissionSnapshot,
    onRequestOverlayPermission: () -> Unit,
    onRequestUsagePermission: () -> Unit,
    onRequestNotificationPermission: () -> Unit,
    onRequestVpnPermission: () -> Unit,
    onPickCustomSprite: () -> Unit,
    onThemeDarkChanged: (Boolean) -> Unit
) {
    val context = LocalContext.current
    val persisted by AppRuntime.state.collectAsState()
    val session by AppRuntime.session.collectAsState()
    val overlayMsg by AppRuntime.overlayMessage.collectAsState()
    val shieldStatus by FocusShieldVpnService.status.collectAsState()

    var currentTab by rememberSaveable { mutableStateOf(NavTab.FOCUS) }
    var showPermissionsSheet by remember { mutableStateOf(false) }
    // Task and minutes waiting for the user's answer about Usage Access.
    var pendingStart by remember { mutableStateOf<Pair<String, Int>?>(null) }

    PopOutTheme(
        themeMode = persisted.settings.theme,
        lang = persisted.settings.lang
    ) {
        val palette = LocalPopOutPalette.current
        LaunchedEffect(palette.isDark) {
            onThemeDarkChanged(palette.isDark)
        }

        val pets = remember(persisted.customPets) { AppRuntime.allPets(persisted) }
        val activePet = remember(persisted.settings.petId, persisted.customPets) {
            AppRuntime.activePet(persisted)
        }
        val activePreset = remember(persisted.activePresetId, persisted.presets) {
            AppRuntime.activePreset(persisted)
        }
        // The running card shows the profile the session enforces, not the one selected for next time.
        val sessionPreset = remember(persisted.presets, persisted.activePresetId, session.presetId) {
            PresetRules.sessionPreset(persisted, session)
        }
        // Keyed on the date too, so "Today" and the streak roll over at midnight.
        val today = rememberToday()
        val insights = remember(persisted.stats, today) {
            FocusEngine.computeInsights(persisted.stats, today)
        }

        fun startSessionNow(task: String, mins: Int) {
            if (activePreset.blockMode == BlockMode.STRICT_SHIELD &&
                (activePreset.blockApps.isNotEmpty() || activePreset.blockIps.isNotEmpty()) &&
                !PermissionsHelper.isVpnPrepared(context)
            ) {
                onRequestVpnPermission()
            }
            AppRuntime.startFocusSession(context, task, mins)
        }

        fun handleTestFloatingPet() {
            if (!PermissionsHelper.hasOverlayPermission(context)) {
                showPermissionsSheet = true
            } else {
                AppRuntime.testFloatingPet(context)
            }
        }

        // Back from another tab returns to Focus first (works with Android's predictive back);
        // from Focus it leaves the app as usual.
        BackHandler(enabled = currentTab != NavTab.FOCUS) { currentTab = NavTab.FOCUS }

        Scaffold(
            containerColor = palette.bg,
            bottomBar = {
                NavigationBar(
                    containerColor = palette.surface,
                    tonalElevation = 0.dp
                ) {
                    NavTab.entries.forEach { tab ->
                        val selected = tab == currentTab
                        NavigationBarItem(
                            selected = selected,
                            onClick = { currentTab = tab },
                            icon = {
                                Icon(
                                    imageVector = tab.icon,
                                    contentDescription = tr(tab.labelKey)
                                )
                            },
                            label = {
                                Text(
                                    text = tr(tab.labelKey),
                                    style = MaterialTheme.typography.labelSmall,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = palette.accent,
                                selectedTextColor = palette.accent,
                                indicatorColor = palette.accentContainer,
                                unselectedIconColor = palette.textMuted,
                                unselectedTextColor = palette.textMuted
                            )
                        )
                    }
                }
            }
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                when (currentTab) {
                    NavTab.FOCUS -> FocusScreen(
                        state = persisted,
                        session = session,
                        activePet = activePet,
                        activePreset = activePreset,
                        sessionPreset = sessionPreset,
                        insights = insights,
                        permissions = permissions,
                        shieldStatus = shieldStatus,
                        overlayMessage = overlayMsg,
                        onSelectPreset = AppRuntime::setActivePreset,
                        onStartSession = { task, mins ->
                            // Never start a "focus" session that silently can't see apps: ask first.
                            if (SessionHonesty.mustAskBeforeStart(PermissionsHelper.hasUsageStatsPermission(context))) {
                                pendingStart = task to mins
                            } else {
                                startSessionNow(task, mins)
                            }
                        },
                        onStopSession = { AppRuntime.stopFocusSession(context) },
                        onResetCompleted = AppRuntime::resetCompletedSession,
                        onStartBreak5m = AppRuntime::startBreak5m,
                        onEndBreak = AppRuntime::endBreak,
                        onTestFloatingPet = ::handleTestFloatingPet,
                        onOpenPermissions = { showPermissionsSheet = true },
                        onOpenUsageAccess = onRequestUsagePermission
                    )

                    NavTab.PRESETS -> PresetsScreen(
                        state = persisted,
                        activePreset = activePreset,
                        canDeleteActive = PresetRules.canDelete(persisted, activePreset.id, session),
                        onSelectPreset = AppRuntime::setActivePreset,
                        onUpdatePreset = AppRuntime::updatePreset,
                        onCreatePreset = { name, iconKey, accentHex ->
                            AppRuntime.createPreset(name, iconKey, accentHex)
                        },
                        onDeletePreset = AppRuntime::deletePreset,
                        onRequestVpnConsent = onRequestVpnPermission
                    )

                    NavTab.PETS -> PetsScreen(
                        state = persisted,
                        pets = pets,
                        activePet = activePet,
                        onSelectPet = AppRuntime::setPet,
                        onSetFloatingEnabled = { enabled ->
                            if (enabled && !PermissionsHelper.hasOverlayPermission(context)) {
                                showPermissionsSheet = true
                            }
                            AppRuntime.setFloatingPetEnabled(enabled)
                        },
                        onSetFloatingSize = AppRuntime::setFloatingPetSize,
                        onSetShowTimer = { show ->
                            AppRuntime.updateSettings { it.copy(floatingPetShowTimer = show) }
                        },
                        onTestFloatingPet = ::handleTestFloatingPet,
                        onImportSprite = onPickCustomSprite
                    )

                    NavTab.INSIGHTS -> InsightsScreen(insights = insights)

                    NavTab.SETTINGS -> SettingsScreen(
                        state = persisted,
                        permissions = permissions,
                        onSetLanguage = AppRuntime::setLanguage,
                        onSetTheme = AppRuntime::setTheme,
                        onUpdateSettings = AppRuntime::updateSettings,
                        onRequestOverlayPermission = onRequestOverlayPermission,
                        onRequestUsagePermission = onRequestUsagePermission,
                        onRequestNotificationPermission = onRequestNotificationPermission,
                        onRequestVpnPermission = onRequestVpnPermission,
                        onEmergencyRestore = { AppRuntime.emergencyRestoreShield(context) }
                    )
                }
            }
        }

        pendingStart?.let { (task, mins) ->
            AlertDialog(
                onDismissRequest = { pendingStart = null },
                containerColor = palette.surface,
                title = {
                    Text(
                        text = tr("usage_gate_title"),
                        style = MaterialTheme.typography.titleLarge,
                        color = palette.textPrimary
                    )
                },
                text = {
                    Text(
                        text = tr("usage_gate_body"),
                        style = MaterialTheme.typography.bodyMedium,
                        color = palette.textSecondary
                    )
                },
                confirmButton = {
                    TextButton(onClick = {
                        pendingStart = null
                        onRequestUsagePermission()
                    }) {
                        Text(tr("usage_gate_allow"), color = palette.accent)
                    }
                },
                dismissButton = {
                    TextButton(onClick = {
                        pendingStart = null
                        startSessionNow(task, mins)
                    }) {
                        Text(tr("usage_gate_timer_only"), color = palette.textSecondary)
                    }
                }
            )
        }

        if (showPermissionsSheet) {
            val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
            ModalBottomSheet(
                onDismissRequest = { showPermissionsSheet = false },
                sheetState = sheetState,
                containerColor = palette.surface
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp)
                        .padding(bottom = 28.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = tr("settings_permissions"),
                        style = MaterialTheme.typography.titleLarge,
                        color = palette.textPrimary
                    )
                    PermissionActionRow(
                        label = tr("perm_overlay"),
                        granted = permissions.overlay,
                        onGrant = onRequestOverlayPermission
                    )
                    PermissionActionRow(
                        label = tr("perm_usage"),
                        granted = permissions.usageStats,
                        onGrant = onRequestUsagePermission
                    )
                    PermissionActionRow(
                        label = tr("perm_notif"),
                        granted = permissions.notifications,
                        onGrant = onRequestNotificationPermission
                    )
                    PermissionActionRow(
                        label = tr("perm_vpn"),
                        granted = permissions.vpnPrepared,
                        onGrant = onRequestVpnPermission
                    )
                }
            }
        }
    }
}
