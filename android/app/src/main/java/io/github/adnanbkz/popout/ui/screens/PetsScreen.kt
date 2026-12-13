package io.github.adnanbkz.popout.ui.screens

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.AddPhotoAlternate
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.model.Mood
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.PetDescriptor
import io.github.adnanbkz.popout.model.PetSize
import io.github.adnanbkz.popout.model.PetStyle
import io.github.adnanbkz.popout.ui.components.PetSpriteView
import io.github.adnanbkz.popout.ui.theme.LocalPopOutPalette
import io.github.adnanbkz.popout.ui.theme.tr

@Composable
fun PetsScreen(
    state: PersistedState,
    pets: List<PetDescriptor>,
    activePet: PetDescriptor,
    onSelectPet: (String) -> Unit,
    onSetFloatingEnabled: (Boolean) -> Unit,
    onSetFloatingSize: (PetSize) -> Unit,
    onSetShowTimer: (Boolean) -> Unit,
    onTestFloatingPet: () -> Unit,
    onImportSprite: () -> Unit
) {
    val palette = LocalPopOutPalette.current
    val haptics = LocalHapticFeedback.current
    val clipboard = LocalClipboardManager.current
    val scroll = rememberScrollState()

    var previewMood by remember { mutableStateOf(Mood.IDLE) }
    var styleFilter by remember { mutableStateOf<PetStyle?>(null) }
    var copiedPrompt by remember { mutableStateOf(false) }

    val filteredPets = remember(pets, styleFilter) {
        if (styleFilter == null) pets
        else pets.filter { !it.isBuiltIn || it.style == styleFilter }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(scroll)
            .padding(horizontal = 20.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text(
            text = tr("nav_pets"),
            style = MaterialTheme.typography.headlineMedium,
            color = palette.textPrimary,
            modifier = Modifier.semantics { heading() }
        )

        // Interactive 5-Mood Stage Card
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = palette.surface,
            border = BorderStroke(1.dp, palette.border),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                PetSpriteView(
                    pet = activePet,
                    mood = previewMood,
                    size = 136.dp
                )
                Text(
                    text = "${activePet.name} · ${tr(activePet.taglineKey)}",
                    style = MaterialTheme.typography.titleMedium,
                    color = palette.textPrimary
                )

                val moods = listOf(
                    Mood.IDLE to "mood_idle",
                    Mood.HAPPY to "mood_happy",
                    Mood.ALERT to "mood_alert",
                    Mood.ANNOYED to "mood_annoyed",
                    Mood.CELEBRATE to "mood_celebrate"
                )
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    contentPadding = PaddingValues(horizontal = 2.dp),
                    modifier = Modifier.selectableGroup()
                ) {
                    items(moods) { (m, labelKey) ->
                        val active = previewMood == m
                        Surface(
                            shape = CircleShape,
                            color = if (active) palette.accent else palette.surfaceElevated,
                            modifier = Modifier
                                .height(48.dp)
                                .clip(CircleShape)
                                .selectable(selected = active, role = Role.RadioButton) {
                                    if (state.settings.hapticsEnabled) {
                                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    }
                                    previewMood = m
                                }
                        ) {
                            Box(
                                modifier = Modifier.padding(horizontal = 12.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = tr(labelKey),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (active) palette.onAccent else palette.textSecondary
                                )
                            }
                        }
                    }
                }
            }
        }

        // Companion Art Style Filter Pills (All / Cozy / Pixel 16-bit / Studio 2D)
        val styleOptions = listOf(
            null to "pet_style_all",
            PetStyle.COZY to "pet_style_cozy",
            PetStyle.PIXEL to "pet_style_pixel",
            PetStyle.STUDIO to "pet_style_studio"
        )
        LazyRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(vertical = 2.dp),
            modifier = Modifier.selectableGroup()
        ) {
            items(styleOptions) { (style, key) ->
                val active = styleFilter == style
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
                            styleFilter = style
                        }
                ) {
                    Box(
                        modifier = Modifier.padding(horizontal = 14.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = tr(key),
                            style = MaterialTheme.typography.labelLarge,
                            color = if (active) palette.onAccent else palette.textPrimary
                        )
                    }
                }
            }
        }

        // Companion Selector Grid (2-col visual cards)
        val rows = filteredPets.chunked(2)
        Column(
            verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.selectableGroup()
        ) {
            rows.forEach { rowPets ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    rowPets.forEach { pet ->
                        val selected = pet.id == activePet.id
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = if (selected) palette.accentContainer else palette.surface,
                            border = BorderStroke(
                                width = if (selected) 1.5.dp else 1.dp,
                                color = if (selected) palette.accent else palette.border
                            ),
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(16.dp))
                                .selectable(selected = selected, role = Role.RadioButton) {
                                    if (state.settings.hapticsEnabled) {
                                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    }
                                    onSelectPet(pet.id)
                                }
                        ) {
                            Box(modifier = Modifier.padding(12.dp)) {
                                if (selected) {
                                    Icon(
                                        imageVector = Icons.Rounded.CheckCircle,
                                        contentDescription = null,
                                        tint = palette.accent,
                                        modifier = Modifier
                                            .align(Alignment.TopEnd)
                                            .size(18.dp)
                                    )
                                }
                                Column(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    PetSpriteView(
                                        pet = pet,
                                        mood = if (selected) Mood.HAPPY else Mood.IDLE,
                                        size = 80.dp
                                    )
                                    Text(
                                        text = pet.name,
                                        style = MaterialTheme.typography.titleMedium,
                                        color = palette.textPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = tr(pet.taglineKey),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = palette.textMuted,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }
                    }
                    if (rowPets.size == 1) Spacer(modifier = Modifier.weight(1f))
                }
            }
        }

        // Draggable Floating Overlay Pet Controls (native Material 3 Switch controls)
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = palette.surface,
            border = BorderStroke(1.dp, palette.border),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                // The whole row toggles, so the switch is read with its name ("Floating Overlay Pet, on").
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .toggleable(
                            value = state.settings.floatingPetEnabled,
                            role = Role.Switch,
                            onValueChange = onSetFloatingEnabled
                        ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = tr("pets_floating_title"),
                        style = MaterialTheme.typography.titleMedium,
                        color = palette.textPrimary,
                        modifier = Modifier.weight(1f)
                    )
                    Switch(
                        checked = state.settings.floatingPetEnabled,
                        onCheckedChange = null,
                        colors = SwitchDefaults.colors(
                            checkedThumbColor = palette.onAccent,
                            checkedTrackColor = palette.accent
                        )
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = tr("pets_size"),
                        style = MaterialTheme.typography.bodyMedium,
                        color = palette.textSecondary
                    )
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.selectableGroup()
                    ) {
                        PetSize.entries.forEach { sz ->
                            val picked = state.settings.floatingPetSize == sz
                            // "S" alone means nothing read aloud; say "Small".
                            val sizeName = tr("a11y_size_${sz.id.lowercase()}")
                            Surface(
                                shape = CircleShape,
                                color = if (picked) palette.accent else palette.surfaceElevated,
                                modifier = Modifier
                                    .size(48.dp)
                                    .clip(CircleShape)
                                    .selectable(selected = picked, role = Role.RadioButton) { onSetFloatingSize(sz) }
                                    .clearAndSetSemantics {
                                        contentDescription = sizeName
                                        selected = picked
                                        role = Role.RadioButton
                                        onClick { onSetFloatingSize(sz); true }
                                    }
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Text(
                                        text = sz.id,
                                        style = MaterialTheme.typography.labelLarge,
                                        color = if (picked) palette.onAccent else palette.textPrimary
                                    )
                                }
                            }
                        }
                    }
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .toggleable(
                            value = state.settings.floatingPetShowTimer,
                            role = Role.Switch,
                            onValueChange = onSetShowTimer
                        ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = tr("pets_show_timer"),
                        style = MaterialTheme.typography.bodyMedium,
                        color = palette.textSecondary,
                        modifier = Modifier.weight(1f)
                    )
                    Switch(
                        checked = state.settings.floatingPetShowTimer,
                        onCheckedChange = null,
                        colors = SwitchDefaults.colors(
                            checkedThumbColor = palette.onAccent,
                            checkedTrackColor = palette.accent
                        )
                    )
                }

                Button(
                    onClick = onTestFloatingPet,
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = palette.accent,
                        contentColor = palette.onAccent
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp)
                ) {
                    Icon(Icons.AutoMirrored.Rounded.OpenInNew, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(tr("focus_test_pet"), style = MaterialTheme.typography.labelLarge)
                }
            }
        }

        // Custom 4x5 Sprite Import & Prompt Helper
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            FilledTonalButton(
                onClick = onImportSprite,
                shape = CircleShape,
                modifier = Modifier
                    .weight(1f)
                    .height(48.dp)
            ) {
                Icon(Icons.Rounded.AddPhotoAlternate, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = tr("pets_import"),
                    style = MaterialTheme.typography.labelLarge,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            FilledTonalButton(
                onClick = {
                    clipboard.setText(AnnotatedString(AppCatalog.SPRITE_AI_PROMPT))
                    copiedPrompt = true
                },
                shape = CircleShape,
                modifier = Modifier
                    .weight(1f)
                    .height(48.dp)
            ) {
                Icon(Icons.Rounded.ContentCopy, contentDescription = null, modifier = Modifier.size(17.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = if (copiedPrompt) tr("pets_copied") else tr("pets_copy_prompt"),
                    style = MaterialTheme.typography.labelLarge,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }

        Spacer(modifier = Modifier.height(10.dp))
    }
}
