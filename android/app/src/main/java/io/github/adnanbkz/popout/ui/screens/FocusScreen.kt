package io.github.adnanbkz.popout.ui.screens

import android.os.SystemClock
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Coffee
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Security
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.Timer
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import kotlinx.coroutines.delay
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import io.github.adnanbkz.popout.core.CompanionBrain
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.InsightsSummary
import io.github.adnanbkz.popout.core.SessionHonesty
import io.github.adnanbkz.popout.core.ShieldMode
import io.github.adnanbkz.popout.core.SpriteCadence
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Mood
import io.github.adnanbkz.popout.model.OverlayMessage
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.PetDescriptor
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.model.ShieldRuntimeStatus
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.ui.components.AppIconBadge
import io.github.adnanbkz.popout.ui.components.ChronometerRing
import io.github.adnanbkz.popout.ui.components.HoldToConfirmButton
import io.github.adnanbkz.popout.ui.components.PetSpriteView
import io.github.adnanbkz.popout.ui.components.presetIconVector
import io.github.adnanbkz.popout.ui.theme.LocalLang
import io.github.adnanbkz.popout.ui.theme.LocalPopOutPalette
import io.github.adnanbkz.popout.ui.theme.tr

@Composable
fun FocusScreen(
    state: PersistedState,
    session: FocusSession,
    activePet: PetDescriptor,
    activePreset: Preset,
    sessionPreset: Preset,
    insights: InsightsSummary,
    permissions: PermissionSnapshot,
    shieldStatus: ShieldRuntimeStatus,
    overlayMessage: OverlayMessage?,
    onSelectPreset: (String) -> Unit,
    onStartSession: (task: String, durationMin: Int) -> Unit,
    onStopSession: () -> Unit,
    onResetCompleted: () -> Unit,
    onStartBreak5m: () -> Unit,
    onEndBreak: () -> Unit,
    onTestFloatingPet: () -> Unit,
    onOpenPermissions: () -> Unit,
    onOpenUsageAccess: () -> Unit,
    shieldReturnApp: String? = null,
    onShieldReturnSeen: () -> Unit = {}
) {
    val palette = LocalPopOutPalette.current
    val lang = LocalLang.current
    val haptics = LocalHapticFeedback.current
    val scroll = rememberScrollState()

    var taskInput by rememberSaveable { mutableStateOf("") }
    var selectedMinutes by rememberSaveable { mutableIntStateOf(25) }
    var patCount by remember { mutableIntStateOf(0) }
    var petGreeting by remember { mutableStateOf<String?>(null) }

    val allCorePermsReady = permissions.overlay && permissions.usageStats && permissions.notifications

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(scroll)
            .padding(horizontal = 20.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Top header row: Wordmark + Permission status pill
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    modifier = Modifier
                        .size(10.dp)
                        .clip(CircleShape)
                        .background(palette.accent)
                )
                Text(
                    text = tr("app_name"),
                    style = MaterialTheme.typography.headlineMedium,
                    color = palette.textPrimary,
                    modifier = Modifier.semantics { heading() }
                )
            }

            Surface(
                shape = CircleShape,
                color = if (allCorePermsReady) palette.accentContainer else palette.surfaceElevated,
                border = BorderStroke(
                    1.dp,
                    if (allCorePermsReady) palette.accent.copy(alpha = 0.4f) else palette.warning.copy(alpha = 0.55f)
                ),
                modifier = Modifier
                    .heightIn(min = 48.dp)
                    .clip(CircleShape)
                    .clickable(onClickLabel = tr("settings_permissions"), role = Role.Button) { onOpenPermissions() }
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(
                        imageVector = if (allCorePermsReady) Icons.Rounded.CheckCircle else Icons.Rounded.Tune,
                        contentDescription = null,
                        tint = if (allCorePermsReady) palette.accent else palette.warning,
                        modifier = Modifier.size(15.dp)
                    )
                    Text(
                        text = if (allCorePermsReady) tr("perm_ready") else tr("perm_setup"),
                        style = MaterialTheme.typography.labelMedium,
                        color = if (allCorePermsReady) palette.accent else palette.textPrimary
                    )
                }
            }
        }

        when {
            session.active -> {
                if (shieldReturnApp != null) {
                    ShieldReturnCard(appLabel = shieldReturnApp, onDismiss = onShieldReturnSeen)
                }
                RunningFocusContent(
                    session = session,
                    activePet = activePet,
                    preset = sessionPreset,
                    shieldStatus = shieldStatus,
                    overlayMessage = overlayMessage,
                    hapticsEnabled = state.settings.hapticsEnabled,
                    idlePauseSec = state.settings.idlePauseSec,
                    canDrawOverlays = permissions.overlay,
                    onOpenUsageAccess = onOpenUsageAccess,
                    // Hold-to-end gives its own haptic feedback.
                    onStop = onStopSession,
                    onStartBreak5m = onStartBreak5m,
                    onEndBreak = onEndBreak
                )
            }

            session.completed && session.completedSummary != null -> {
                CompletedFocusCard(
                    session = session,
                    activePet = activePet,
                    onNewSession = onResetCompleted
                )
            }

            else -> {
                // Pet Sanctuary Hero Card
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = palette.surface,
                    border = BorderStroke(1.dp, palette.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Surface(
                                shape = CircleShape,
                                color = palette.surfaceElevated
                            ) {
                                Text(
                                    text = activePet.name,
                                    style = MaterialTheme.typography.labelLarge,
                                    color = palette.textPrimary,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp)
                                )
                            }

                            Surface(
                                shape = CircleShape,
                                color = palette.surfaceElevated,
                                border = BorderStroke(1.dp, palette.border),
                                modifier = Modifier
                                    .heightIn(min = 48.dp)
                                    .clip(CircleShape)
                                    .clickable(role = Role.Button) {
                                        if (state.settings.hapticsEnabled) {
                                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        }
                                        onTestFloatingPet()
                                    }
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.AutoMirrored.Rounded.OpenInNew,
                                        contentDescription = null,
                                        tint = palette.accent,
                                        modifier = Modifier.size(14.dp)
                                    )
                                    Text(
                                        text = tr("focus_test_pet"),
                                        style = MaterialTheme.typography.labelMedium,
                                        color = palette.textPrimary
                                    )
                                }
                            }
                        }

                        PetSpriteView(
                            pet = activePet,
                            mood = Mood.IDLE,
                            size = 124.dp,
                            patTrigger = patCount,
                            contentDescription = activePet.name,
                            patLabel = tr("a11y_pat_pet"),
                            onPat = {
                                if (state.settings.hapticsEnabled) {
                                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                }
                                patCount += 1
                                val line = CompanionBrain.react(
                                    lang = lang,
                                    kind = CompanionBrain.EventKind.PAT,
                                    task = taskInput,
                                    pet = activePet.name,
                                    variantSeed = patCount
                                )
                                petGreeting = line.body
                            }
                        )

                        Text(
                            text = petGreeting ?: tr("focus_pat_hint"),
                            style = MaterialTheme.typography.labelMedium,
                            color = if (petGreeting != null) palette.accent else palette.textMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                // 3-KPI Momentum Row (Tabular numerals)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    MomentumTile(
                        label = tr("focus_today"),
                        value = FocusEngine.formatCompactMinutes(insights.todayFocusedSec, tr("focus_minutes")),
                        modifier = Modifier.weight(1f)
                    )
                    MomentumTile(
                        label = tr("focus_streak"),
                        value = "${insights.streakDays}${tr("focus_days")}",
                        modifier = Modifier.weight(1f)
                    )
                    MomentumTile(
                        label = tr("focus_sessions"),
                        value = insights.todaySessions.toString(),
                        modifier = Modifier.weight(1f)
                    )
                }

                // Task input
                OutlinedTextField(
                    value = taskInput,
                    onValueChange = { taskInput = it.take(80) },
                    placeholder = {
                        Text(
                            text = tr("focus_task_placeholder"),
                            color = palette.textMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = palette.accent,
                        unfocusedBorderColor = palette.border,
                        focusedContainerColor = palette.surface,
                        unfocusedContainerColor = palette.surface,
                        focusedTextColor = palette.textPrimary,
                        unfocusedTextColor = palette.textPrimary
                    ),
                    modifier = Modifier.fillMaxWidth()
                )

                // Visual Profile Bento Strip (2-col grid, mini real app icons, zero paragraphs)
                val rows = remember(state.presets) { state.presets.chunked(2) }
                Column(
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    // One choice among the profiles, announced as "1 of 4, selected".
                    modifier = Modifier.selectableGroup()
                ) {
                    rows.forEach { pair ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            pair.forEach { preset ->
                                PresetBentoTile(
                                    preset = preset,
                                    selected = preset.id == activePreset.id,
                                    onClick = {
                                        if (state.settings.hapticsEnabled) {
                                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        }
                                        onSelectPreset(preset.id)
                                    },
                                    modifier = Modifier.weight(1f)
                                )
                            }
                            if (pair.size == 1) {
                                Spacer(modifier = Modifier.weight(1f))
                            }
                        }
                    }
                }

                // Duration Pill Selector
                val durations = listOf(15, 25, 45, 60, 90)
                LazyRow(
                    modifier = Modifier
                        .fillMaxWidth()
                        .selectableGroup(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    contentPadding = PaddingValues(vertical = 2.dp)
                ) {
                    items(durations) { mins ->
                        val active = mins == selectedMinutes
                        Surface(
                            shape = CircleShape,
                            color = if (active) palette.accent else palette.surface,
                            border = BorderStroke(1.dp, if (active) palette.accent else palette.border),
                            modifier = Modifier
                                .height(48.dp)
                                .clip(CircleShape)
                                .selectable(selected = active, role = Role.RadioButton) {
                                    if (state.settings.hapticsEnabled) {
                                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    }
                                    selectedMinutes = mins
                                }
                        ) {
                            Box(
                                modifier = Modifier.padding(horizontal = 18.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = "$mins ${tr("focus_minutes")}",
                                    style = MaterialTheme.typography.labelLarge.copy(
                                        fontFeatureSettings = "tnum"
                                    ),
                                    color = if (active) palette.onAccent else palette.textPrimary
                                )
                            }
                        }
                    }
                }

                // Primary CTA (locked single accent, pill shape, >= 54dp)
                Button(
                    onClick = {
                        if (state.settings.hapticsEnabled) {
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                        }
                        onStartSession(taskInput, selectedMinutes)
                    },
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = palette.accent,
                        contentColor = palette.onAccent
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(54.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.PlayArrow,
                        contentDescription = null,
                        modifier = Modifier.size(22.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = tr("focus_start"),
                        style = MaterialTheme.typography.titleMedium
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(8.dp))
    }
}

@Composable
private fun MomentumTile(
    label: String,
    value: String,
    modifier: Modifier = Modifier
) {
    val palette = LocalPopOutPalette.current
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = palette.surface,
        border = BorderStroke(1.dp, palette.border),
        modifier = modifier
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = palette.textMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = value,
                style = MaterialTheme.typography.titleLarge.copy(
                    fontFeatureSettings = "tnum",
                    fontWeight = FontWeight.Bold
                ),
                color = palette.textPrimary,
                maxLines = 1
            )
        }
    }
}

@Composable
private fun PresetBentoTile(
    preset: Preset,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val palette = LocalPopOutPalette.current
    val previewApps = remember(preset.allowApps, preset.blockApps) {
        (preset.allowApps.take(2) + preset.blockApps.take(1)).distinct().take(3)
    }

    Surface(
        shape = RoundedCornerShape(16.dp),
        color = if (selected) palette.accentContainer else palette.surface,
        border = BorderStroke(
            width = if (selected) 1.5.dp else 1.dp,
            color = if (selected) palette.accent else palette.border
        ),
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .selectable(selected = selected, role = Role.RadioButton, onClick = onClick)
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(CircleShape)
                        .background(
                            if (selected) palette.accent.copy(alpha = 0.2f)
                            else palette.surfaceElevated
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = presetIconVector(preset.iconKey),
                        contentDescription = null,
                        tint = if (selected) palette.accent else palette.textSecondary,
                        modifier = Modifier.size(18.dp)
                    )
                }

                if (preset.blockMode != BlockMode.GENTLE) {
                    Icon(
                        imageVector = Icons.Rounded.Security,
                        contentDescription = null,
                        tint = if (selected) palette.accent else palette.textMuted,
                        modifier = Modifier.size(16.dp)
                    )
                }
            }

            Text(
                text = localizedPresetName(preset),
                style = MaterialTheme.typography.titleMedium,
                color = palette.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )

            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                previewApps.forEach { pkg ->
                    AppIconBadge(packageName = pkg, size = 22.dp)
                }
            }
        }
    }
}

@Composable
private fun RunningFocusContent(
    session: FocusSession,
    activePet: PetDescriptor,
    preset: Preset,
    shieldStatus: ShieldRuntimeStatus,
    overlayMessage: OverlayMessage?,
    hapticsEnabled: Boolean,
    idlePauseSec: Int,
    canDrawOverlays: Boolean,
    onOpenUsageAccess: () -> Unit,
    onStop: () -> Unit,
    onStartBreak5m: () -> Unit,
    onEndBreak: () -> Unit
) {
    val palette = LocalPopOutPalette.current
    val haptics = LocalHapticFeedback.current
    // UI-only display clock while FocusScreen is onscreen (zero OS/UsageStats/disk calls).
    // It uses the same monotonic clock as the engine, so the display and the banked time agree.
    var nowElapsed by remember { mutableLongStateOf(SystemClock.elapsedRealtime()) }
    val lifecycleOwner = LocalLifecycleOwner.current
    LaunchedEffect(session.active, session.lastTickElapsedMs, session.focusCarryMs, lifecycleOwner) {
        if (!session.active) return@LaunchedEffect
        // Ticks only while pop_OUT is on screen, and exactly when the shown second changes.
        val secondAnchor = session.lastTickElapsedMs - session.focusCarryMs
        lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                val now = SystemClock.elapsedRealtime()
                nowElapsed = now
                delay(SpriteCadence.msToNextSecond(now, secondAnchor))
            }
        }
    }
    val onBreak = session.isOnBreak(nowElapsed)
    // Tracking and on an app that doesn't count (outside the profile, a distraction, blocked).
    val paused = !onBreak && session.tracking && !FocusEngine.earnsCredit(session.currentCategory, preset)
    // While pop_OUT is on screen the user is on task, so the seconds since the service's last
    // check are shown right away (the next check banks exactly these). Never beyond the idle
    // pause, which is the most the engine would credit.
    val extrapolatedDeltaSec = if (!onBreak && !paused) {
        ((nowElapsed - session.lastTickElapsedMs + session.focusCarryMs) / 1000L).toInt()
            .coerceIn(0, idlePauseSec)
    } else {
        0
    }
    val displayFocused = (session.focusedSec + extrapolatedDeltaSec).coerceAtMost(session.durationSec)
    val remaining = (session.durationSec - displayFocused).coerceAtLeast(0)
    val progress = if (session.durationSec > 0) displayFocused.toFloat() / session.durationSec else 0f
    val petMood = when {
        overlayMessage != null && (System.currentTimeMillis() - overlayMessage.createdAtMs) < 8_000L -> overlayMessage.mood
        session.currentCategory == AppCategory.BLOCKED -> Mood.ANNOYED
        session.currentCategory == AppCategory.DISTRACT -> Mood.ALERT
        else -> Mood.IDLE
    }

    // Main Chronometer Hero Card
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = palette.surface,
        border = BorderStroke(1.dp, palette.border),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(shape = CircleShape, color = palette.surfaceElevated) {
                    Text(
                        text = localizedPresetName(preset),
                        style = MaterialTheme.typography.labelLarge,
                        color = palette.textPrimary,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                    )
                }

                // Only claim protection that really works; without Usage Access say it's a plain timer.
                val shieldOn = SessionHonesty.shieldOn(
                    session = session,
                    preset = preset,
                    canDrawOverlays = canDrawOverlays,
                    vpnActive = shieldStatus.vpnActive,
                    onBreak = onBreak
                )
                if (!session.tracking && !shieldOn) {
                    Surface(shape = CircleShape, color = palette.warning.copy(alpha = 0.16f)) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Timer,
                                contentDescription = null,
                                tint = palette.warning,
                                modifier = Modifier.size(14.dp)
                            )
                            Text(
                                text = tr("focus_timer_only"),
                                style = MaterialTheme.typography.labelMedium,
                                color = palette.warning
                            )
                        }
                    }
                } else if (shieldOn) {
                    Surface(shape = CircleShape, color = palette.accentContainer) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Security,
                                contentDescription = null,
                                tint = palette.accent,
                                modifier = Modifier.size(14.dp)
                            )
                            Text(
                                text = tr("focus_shield_on"),
                                style = MaterialTheme.typography.labelMedium,
                                color = palette.accent
                            )
                        }
                    }
                }
            }

            ChronometerRing(
                progress = progress,
                size = 244.dp,
                accentColor = if (onBreak) palette.warning else palette.accent
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    PetSpriteView(
                        pet = activePet,
                        mood = petMood,
                        size = 76.dp
                    )
                    Text(
                        text = FocusEngine.formatDurationMmSs(remaining),
                        style = MaterialTheme.typography.displayLarge.copy(
                            fontSize = 38.sp,
                            fontFeatureSettings = "tnum"
                        ),
                        color = palette.textPrimary
                    )
                    Text(
                        text = when {
                            onBreak -> tr("focus_on_break")
                            paused -> tr("focus_paused")
                            else -> tr("focus_remaining")
                        },
                        style = MaterialTheme.typography.labelMedium,
                        color = if (onBreak || paused) palette.warning else palette.textMuted
                    )
                }
            }

            if (session.task.isNotBlank()) {
                Text(
                    text = session.task,
                    style = MaterialTheme.typography.titleMedium,
                    color = palette.textPrimary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }

            // What Full Shield is really doing, including a profile IP list it doesn't use.
            shieldStatusText(shieldStatus)?.let { line ->
                Text(
                    text = line,
                    style = MaterialTheme.typography.labelMedium,
                    color = palette.textSecondary
                )
            }
            if (shieldStatus.vpnActive && shieldStatus.ignoredIpsCount > 0) {
                Text(
                    text = tr("shield_ips_ignored"),
                    style = MaterialTheme.typography.bodySmall,
                    color = palette.textMuted
                )
            }
        }
    }

    if (!session.tracking) {
        TimerOnlyCard(onOpenUsageAccess = onOpenUsageAccess)
    } else {
        // Live App Radar Card
        Surface(
            shape = RoundedCornerShape(16.dp),
            color = palette.surface,
            border = BorderStroke(1.dp, palette.border),
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                val activePkg = session.currentPkg
                if (!activePkg.isNullOrBlank()) {
                    AppIconBadge(packageName = activePkg, size = 38.dp)
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = tr("focus_radar_active"),
                        style = MaterialTheme.typography.labelSmall,
                        color = palette.textMuted
                    )
                    Text(
                        text = session.currentAppLabel ?: tr("focus_radar_self"),
                        style = MaterialTheme.typography.titleMedium,
                        color = palette.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                val (catLabel, catColor) = when (session.currentCategory) {
                    AppCategory.ALLOW, AppCategory.SELF -> tr("focus_cat_allow") to palette.accent
                    AppCategory.DISTRACT -> tr("focus_cat_distract") to palette.warning
                    AppCategory.BLOCKED -> tr("focus_cat_blocked") to palette.danger
                    // Outside the profile: counts only when the profile says so, else it pauses.
                    AppCategory.NEUTRAL -> if (preset.countOtherApps) {
                        tr("focus_cat_neutral") to palette.textSecondary
                    } else {
                        tr("focus_cat_not_counted") to palette.textSecondary
                    }
                }
                Surface(
                    shape = CircleShape,
                    color = catColor.copy(alpha = 0.16f)
                ) {
                    Text(
                        text = catLabel,
                        style = MaterialTheme.typography.labelMedium,
                        color = catColor,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                    )
                }
            }
        }
    }

    // Action Controls Row
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        FilledTonalButton(
            onClick = {
                if (hapticsEnabled) {
                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                }
                if (onBreak) onEndBreak() else onStartBreak5m()
            },
            shape = CircleShape,
            modifier = Modifier
                .weight(1f)
                .height(52.dp)
        ) {
            Icon(
                imageVector = if (onBreak) Icons.Rounded.PlayArrow else Icons.Rounded.Coffee,
                contentDescription = null,
                modifier = Modifier.size(18.dp)
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(
                text = if (onBreak) tr("focus_end_break") else tr("focus_break_5m"),
                style = MaterialTheme.typography.labelLarge
            )
        }

        // Ending can't be undone (the session is recorded as it stands), so it needs a hold.
        HoldToConfirmButton(
            label = tr("focus_stop"),
            hint = tr("focus_hold_to_end"),
            icon = Icons.Rounded.Stop,
            containerColor = palette.danger,
            contentColor = Color.White,
            hapticsEnabled = hapticsEnabled,
            onConfirm = onStop,
            modifier = Modifier
                .weight(1f)
                .height(52.dp)
        )
    }
}

/** Shown instead of the app radar when pop_OUT can't see apps: says so plainly and offers the fix. */
@Composable
private fun TimerOnlyCard(onOpenUsageAccess: () -> Unit) {
    val palette = LocalPopOutPalette.current
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = palette.surface,
        border = BorderStroke(1.dp, palette.warning.copy(alpha = 0.45f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(
                    imageVector = Icons.Rounded.Timer,
                    contentDescription = null,
                    tint = palette.warning,
                    modifier = Modifier.size(18.dp)
                )
                Text(
                    text = tr("focus_timer_only"),
                    style = MaterialTheme.typography.titleMedium,
                    color = palette.textPrimary
                )
            }
            Text(
                text = tr("focus_timer_only_body"),
                style = MaterialTheme.typography.bodyMedium,
                color = palette.textSecondary
            )
            FilledTonalButton(
                onClick = onOpenUsageAccess,
                shape = CircleShape,
                modifier = Modifier.heightIn(min = 48.dp)
            ) {
                Text(text = tr("focus_enable_usage"), style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}

@Composable
private fun CompletedFocusCard(
    session: FocusSession,
    activePet: PetDescriptor,
    onNewSession: () -> Unit
) {
    val palette = LocalPopOutPalette.current
    val sum = session.completedSummary ?: return

    Surface(
        shape = RoundedCornerShape(20.dp),
        color = palette.surface,
        border = BorderStroke(1.dp, palette.accent.copy(alpha = 0.5f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            PetSpriteView(
                pet = activePet,
                mood = Mood.CELEBRATE,
                size = 132.dp
            )
            Text(
                text = if (sum.reachedGoal) tr("focus_done_title") else tr("focus_done_early"),
                style = MaterialTheme.typography.headlineMedium,
                color = palette.textPrimary
            )
            if (sum.untrackedSec > 0) {
                // Time counted without seeing apps is labelled, so the stats stay honest.
                Surface(shape = CircleShape, color = palette.warning.copy(alpha = 0.16f)) {
                    Text(
                        text = tr("focus_timer_only"),
                        style = MaterialTheme.typography.labelMedium,
                        color = palette.warning,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                    )
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                MomentumTile(
                    label = tr("insights_total"),
                    value = FocusEngine.formatCompactMinutes(sum.focusedSec, tr("focus_minutes")),
                    modifier = Modifier.weight(1f)
                )
                MomentumTile(
                    label = tr("insights_blocks"),
                    value = sum.blockedCount.toString(),
                    modifier = Modifier.weight(1f)
                )
            }
            Button(
                onClick = onNewSession,
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(
                    containerColor = palette.accent,
                    contentColor = palette.onAccent
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
            ) {
                Text(text = tr("focus_new_session"), style = MaterialTheme.typography.titleMedium)
            }
        }
    }
}

@Composable
fun localizedPresetName(preset: Preset): String = when (preset.id) {
    "code" -> tr("preset_code")
    "work" -> tr("preset_work")
    "study" -> tr("preset_study")
    "writing" -> tr("preset_writing")
    else -> preset.name
}

@Composable
private fun shieldStatusText(status: ShieldRuntimeStatus): String? {
    if (!status.vpnActive) return null
    return when (status.mode) {
        ShieldMode.APPS -> tr("shield_status_apps").replace("{n}", status.blockedAppsCount.toString())
        ShieldMode.IPS -> tr("shield_status_ips").replace("{n}", status.blockedIpsCount.toString())
        ShieldMode.OFF -> null
    }
}

/** Shown when App Shield brought the user back, so the jump to pop_OUT never feels random. */
@Composable
private fun ShieldReturnCard(appLabel: String, onDismiss: () -> Unit) {
    val palette = LocalPopOutPalette.current
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = palette.surface,
        border = BorderStroke(1.dp, palette.danger.copy(alpha = 0.5f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 14.dp, top = 12.dp, bottom = 12.dp, end = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Icon(
                imageVector = Icons.Rounded.Security,
                contentDescription = null,
                tint = palette.danger,
                modifier = Modifier.size(22.dp)
            )
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    text = tr("shield_return_title"),
                    style = MaterialTheme.typography.titleMedium,
                    color = palette.textPrimary
                )
                Text(
                    text = tr("shield_return_body").replace("{app}", appLabel.ifBlank { tr("focus_cat_blocked") }),
                    style = MaterialTheme.typography.bodySmall,
                    color = palette.textSecondary
                )
            }
            TextButton(onClick = onDismiss) {
                Text(text = tr("overlay_got_it"), color = palette.accent)
            }
        }
    }
}
