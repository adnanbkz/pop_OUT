package io.github.adnanbkz.popout.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.SensitivePermission
import io.github.adnanbkz.popout.model.Mood
import io.github.adnanbkz.popout.model.PetDescriptor
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.ui.components.PermissionDisclosureText
import io.github.adnanbkz.popout.ui.components.PetSpriteView
import io.github.adnanbkz.popout.ui.components.presetIconVector
import io.github.adnanbkz.popout.ui.theme.LocalPopOutPalette
import io.github.adnanbkz.popout.ui.theme.tr
import kotlinx.coroutines.launch

private const val ONBOARDING_PAGES = 3

/**
 * First run: what pop_OUT does, each permission with its full explanation and its own Allow
 * button (the explanation is on screen, so the button opens Android's screen directly), then a
 * pet and a profile. Every step can be skipped; without Usage Access sessions run as the clearly
 * labelled timer-only mode. Permission states refresh when the user comes back from Android's
 * settings (MainActivity re-checks them on resume).
 */
@Composable
fun OnboardingScreen(
    permissions: PermissionSnapshot,
    pets: List<PetDescriptor>,
    activePet: PetDescriptor,
    presets: List<Preset>,
    activePreset: Preset,
    onAllowUsage: () -> Unit,
    onAllowOverlay: () -> Unit,
    onAllowNotifications: () -> Unit,
    onSelectPet: (String) -> Unit,
    onSelectPreset: (String) -> Unit,
    onFinish: () -> Unit
) {
    val palette = LocalPopOutPalette.current
    val pager = rememberPagerState { ONBOARDING_PAGES }
    val scope = rememberCoroutineScope()
    val last = pager.currentPage == ONBOARDING_PAGES - 1

    // Back steps through the pages before leaving the app.
    BackHandler(enabled = pager.currentPage > 0) {
        scope.launch { pager.animateScrollToPage(pager.currentPage - 1) }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(palette.bg)
            .safeDrawingPadding()
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.End
        ) {
            if (!last) {
                TextButton(onClick = onFinish) {
                    Text(tr("onb_skip"), color = palette.textSecondary)
                }
            } else {
                Spacer(modifier = Modifier.height(48.dp))
            }
        }

        HorizontalPager(
            state = pager,
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            verticalAlignment = Alignment.Top
        ) { page ->
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 24.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                when (page) {
                    0 -> IntroPage(activePet)
                    1 -> PermissionsPage(permissions, onAllowUsage, onAllowOverlay, onAllowNotifications)
                    else -> PickPage(pets, activePet, presets, activePreset, onSelectPet, onSelectPreset)
                }
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 24.dp, vertical = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            val stepText = tr("onb_step")
                .replace("{n}", (pager.currentPage + 1).toString())
                .replace("{total}", ONBOARDING_PAGES.toString())
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.semantics { contentDescription = stepText }
            ) {
                repeat(ONBOARDING_PAGES) { i ->
                    Box(
                        modifier = Modifier
                            .size(width = if (i == pager.currentPage) 22.dp else 8.dp, height = 8.dp)
                            .clip(CircleShape)
                            .background(if (i == pager.currentPage) palette.accent else palette.border)
                    )
                }
            }
            Button(
                onClick = {
                    if (last) onFinish() else scope.launch { pager.animateScrollToPage(pager.currentPage + 1) }
                },
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(
                    containerColor = palette.accent,
                    contentColor = palette.onAccent
                ),
                modifier = Modifier.heightIn(min = 52.dp)
            ) {
                Text(
                    text = if (last) tr("onb_start") else tr("onb_next"),
                    style = MaterialTheme.typography.titleMedium
                )
            }
        }
    }
}

@Composable
private fun PageTitle(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.headlineMedium.copy(fontWeight = FontWeight.Bold),
        color = LocalPopOutPalette.current.textPrimary,
        modifier = Modifier.semantics { heading() }
    )
}

@Composable
private fun IntroPage(pet: PetDescriptor) {
    val palette = LocalPopOutPalette.current
    Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        PetSpriteView(pet = pet, mood = Mood.HAPPY, size = 148.dp)
    }
    PageTitle(tr("onb_intro_title"))
    listOf("onb_intro_1", "onb_intro_2", "onb_intro_3").forEachIndexed { i, key ->
        Row(
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(26.dp)
                    .clip(CircleShape)
                    .background(palette.accentContainer),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = (i + 1).toString(),
                    style = MaterialTheme.typography.labelLarge,
                    color = palette.accent
                )
            }
            Text(
                text = tr(key),
                style = MaterialTheme.typography.bodyLarge,
                color = palette.textPrimary
            )
        }
    }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Icon(Icons.Rounded.Lock, contentDescription = null, tint = palette.textMuted, modifier = Modifier.size(16.dp))
        Text(
            text = tr("onb_intro_local"),
            style = MaterialTheme.typography.bodySmall,
            color = palette.textSecondary
        )
    }
}

@Composable
private fun PermissionsPage(
    permissions: PermissionSnapshot,
    onAllowUsage: () -> Unit,
    onAllowOverlay: () -> Unit,
    onAllowNotifications: () -> Unit
) {
    val palette = LocalPopOutPalette.current
    PageTitle(tr("onb_perms_title"))
    Text(
        text = tr("onb_perms_sub"),
        style = MaterialTheme.typography.bodyMedium,
        color = palette.textSecondary
    )
    OnboardingPermissionCard(
        title = tr(SensitivePermission.USAGE_ACCESS.titleKey),
        granted = permissions.usageStats,
        onAllow = onAllowUsage
    ) { PermissionDisclosureText(SensitivePermission.USAGE_ACCESS) }
    OnboardingPermissionCard(
        title = tr(SensitivePermission.OVERLAY.titleKey),
        granted = permissions.overlay,
        onAllow = onAllowOverlay
    ) { PermissionDisclosureText(SensitivePermission.OVERLAY) }
    OnboardingPermissionCard(
        title = tr("perm_notif"),
        granted = permissions.notifications,
        onAllow = onAllowNotifications
    ) {
        Text(
            text = tr("perm_notif_hint"),
            style = MaterialTheme.typography.bodyMedium,
            color = palette.textPrimary
        )
    }
    Row(
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Icon(Icons.Rounded.Shield, contentDescription = null, tint = palette.textMuted, modifier = Modifier.size(16.dp))
        Text(
            text = tr("onb_perms_vpn_note"),
            style = MaterialTheme.typography.bodySmall,
            color = palette.textSecondary
        )
    }
}

@Composable
private fun OnboardingPermissionCard(
    title: String,
    granted: Boolean,
    onAllow: () -> Unit,
    explanation: @Composable () -> Unit
) {
    val palette = LocalPopOutPalette.current
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = palette.surface,
        border = BorderStroke(1.dp, if (granted) palette.accent.copy(alpha = 0.5f) else palette.border),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleMedium,
                    color = palette.textPrimary,
                    modifier = Modifier.weight(1f)
                )
                if (granted) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Icon(
                            Icons.Rounded.CheckCircle,
                            contentDescription = null,
                            tint = palette.accent,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(tr("perm_granted"), style = MaterialTheme.typography.labelLarge, color = palette.accent)
                    }
                } else {
                    Button(
                        onClick = onAllow,
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = palette.accent,
                            contentColor = palette.onAccent
                        ),
                        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 6.dp)
                    ) {
                        Text(tr("onb_perm_allow"), style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
            explanation()
        }
    }
}

@Composable
private fun PickPage(
    pets: List<PetDescriptor>,
    activePet: PetDescriptor,
    presets: List<Preset>,
    activePreset: Preset,
    onSelectPet: (String) -> Unit,
    onSelectPreset: (String) -> Unit
) {
    val palette = LocalPopOutPalette.current
    PageTitle(tr("onb_pick_title"))
    Text(tr("onb_pick_pet"), style = MaterialTheme.typography.titleMedium, color = palette.textPrimary)
    LazyRow(
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        contentPadding = PaddingValues(vertical = 2.dp),
        modifier = Modifier.selectableGroup()
    ) {
        items(pets, key = { it.id }) { pet ->
            val selected = pet.id == activePet.id
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = if (selected) palette.accentContainer else palette.surface,
                border = BorderStroke(if (selected) 1.5.dp else 1.dp, if (selected) palette.accent else palette.border),
                modifier = Modifier
                    .width(104.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .selectable(selected = selected, role = Role.RadioButton) { onSelectPet(pet.id) }
            ) {
                Column(
                    modifier = Modifier.padding(vertical = 10.dp, horizontal = 6.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    PetSpriteView(pet = pet, mood = if (selected) Mood.HAPPY else Mood.IDLE, size = 64.dp)
                    Text(
                        text = pet.name,
                        style = MaterialTheme.typography.labelLarge,
                        color = palette.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center
                    )
                }
            }
        }
    }
    Text(tr("onb_pick_profile"), style = MaterialTheme.typography.titleMedium, color = palette.textPrimary)
    Column(
        verticalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.selectableGroup()
    ) {
        presets.forEach { preset ->
            val selected = preset.id == activePreset.id
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = if (selected) palette.accentContainer else palette.surface,
                border = BorderStroke(if (selected) 1.5.dp else 1.dp, if (selected) palette.accent else palette.border),
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .selectable(selected = selected, role = Role.RadioButton) { onSelectPreset(preset.id) }
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        imageVector = presetIconVector(preset.iconKey),
                        contentDescription = null,
                        tint = if (selected) palette.accent else palette.textSecondary,
                        modifier = Modifier.size(20.dp)
                    )
                    Text(
                        text = localizedPresetName(preset),
                        style = MaterialTheme.typography.titleMedium,
                        color = palette.textPrimary,
                        modifier = Modifier.weight(1f)
                    )
                    if (selected) {
                        Icon(
                            Icons.Rounded.CheckCircle,
                            contentDescription = null,
                            tint = palette.accent,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            }
        }
    }
    Text(
        text = tr("onb_pick_hint"),
        style = MaterialTheme.typography.bodySmall,
        color = palette.textSecondary
    )
}
