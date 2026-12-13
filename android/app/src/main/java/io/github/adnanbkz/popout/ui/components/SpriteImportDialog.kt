package io.github.adnanbkz.popout.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogProperties
import io.github.adnanbkz.popout.core.SpriteImportRules
import io.github.adnanbkz.popout.core.SpriteKind
import io.github.adnanbkz.popout.core.SpriteSampling
import io.github.adnanbkz.popout.service.SpriteImportState
import io.github.adnanbkz.popout.ui.theme.LocalPopOutPalette
import io.github.adnanbkz.popout.ui.theme.tr

/**
 * Shows a picked picture as it will look before it becomes a pet: the first frame, the whole
 * sheet, whether it animates, and a name. Nothing is saved until "Save".
 */
@Composable
fun SpriteImportDialog(
    state: SpriteImportState,
    defaultName: String,
    onSave: (String) -> Unit,
    onCancel: () -> Unit
) {
    val palette = LocalPopOutPalette.current
    var name by rememberSaveable { mutableStateOf(defaultName) }
    val title: @Composable () -> Unit = {
        Text(tr("sprite_import_title"), style = MaterialTheme.typography.titleLarge, color = palette.textPrimary)
    }
    val busy: @Composable () -> Unit = {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            CircularProgressIndicator(color = palette.accent, modifier = Modifier.size(28.dp))
            Text(tr("sprite_working"), color = palette.textSecondary)
        }
    }
    when (state) {
        SpriteImportState.Working -> AlertDialog(
            onDismissRequest = onCancel,
            containerColor = palette.surface,
            title = title,
            text = busy,
            confirmButton = {
                TextButton(onClick = onCancel) { Text(tr("cancel"), color = palette.textSecondary) }
            }
        )

        // No Cancel, and Back or a tap outside does nothing: the save finishes in a moment.
        SpriteImportState.Saving -> AlertDialog(
            onDismissRequest = {},
            properties = DialogProperties(dismissOnBackPress = false, dismissOnClickOutside = false),
            containerColor = palette.surface,
            title = title,
            text = busy,
            confirmButton = {}
        )

        is SpriteImportState.Failed -> AlertDialog(
            onDismissRequest = onCancel,
            containerColor = palette.surface,
            title = title,
            text = { Text(tr(state.reasonKey), color = palette.textSecondary) },
            confirmButton = {
                TextButton(onClick = onCancel) { Text(tr("ok"), color = palette.accent) }
            }
        )

        is SpriteImportState.Preview -> {
            val sheet = remember(state.sheet) { state.sheet.asImageBitmap() }
            AlertDialog(
                onDismissRequest = onCancel,
                containerColor = palette.surface,
                title = title,
                text = {
                    Column(
                        modifier = Modifier.verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            val preview = tr("sprite_preview")
                            Box(
                                modifier = Modifier
                                    .size(112.dp)
                                    .clip(RoundedCornerShape(16.dp))
                                    .semantics { contentDescription = preview }
                            ) {
                                SheetFrame(sheet, Modifier.size(112.dp))
                            }
                            if (state.kind == SpriteKind.SHEET) {
                                // The whole sheet, so a wrongly sliced picture is easy to spot.
                                Canvas(
                                    modifier = Modifier
                                        .size(width = 64.dp, height = 80.dp)
                                        .clip(RoundedCornerShape(8.dp))
                                ) {
                                    drawImage(
                                        image = sheet,
                                        dstSize = IntSize(size.width.toInt(), size.height.toInt()),
                                        filterQuality = FilterQuality.Medium
                                    )
                                }
                            }
                        }
                        Text(
                            text = tr(if (state.kind == SpriteKind.SHEET) "sprite_sheet_found" else "sprite_still_found"),
                            style = MaterialTheme.typography.bodyMedium,
                            color = palette.textSecondary
                        )
                        OutlinedTextField(
                            value = name,
                            onValueChange = { name = it.take(SpriteImportRules.MAX_NAME) },
                            label = { Text(tr("sprite_name")) },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                            shape = RoundedCornerShape(12.dp),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = palette.accent,
                                unfocusedBorderColor = palette.border,
                                focusedTextColor = palette.textPrimary,
                                unfocusedTextColor = palette.textPrimary,
                                focusedLabelColor = palette.accent,
                                unfocusedLabelColor = palette.textMuted
                            ),
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                },
                confirmButton = {
                    TextButton(onClick = { onSave(name.ifBlank { defaultName }) }) {
                        Text(
                            tr(if (state.kind == SpriteKind.SHEET) "sprite_save" else "sprite_save_still"),
                            color = palette.accent
                        )
                    }
                },
                dismissButton = {
                    TextButton(onClick = onCancel) { Text(tr("cancel"), color = palette.textSecondary) }
                }
            )
        }
    }
}

/** The idle frame (top-left of the sheet), drawn the way the pet will appear. */
@Composable
private fun SheetFrame(sheet: ImageBitmap, modifier: Modifier) {
    Canvas(modifier = modifier) {
        val fw = sheet.width / SpriteSampling.COLS
        val fh = sheet.height / SpriteSampling.ROWS
        if (fw <= 0 || fh <= 0) return@Canvas
        drawImage(
            image = sheet,
            srcOffset = IntOffset.Zero,
            srcSize = IntSize(fw, fh),
            dstSize = IntSize(size.width.toInt(), size.height.toInt()),
            filterQuality = FilterQuality.Medium
        )
    }
}
