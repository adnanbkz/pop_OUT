package io.github.adnanbkz.popout.ui.kit

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

/** A box over the screen. [content] scrolls when it doesn't fit; [buttons] are always in sight. */
@Composable
fun PixelDialog(
    title: String,
    onClose: () -> Unit,
    canClose: Boolean = true,
    /** False when [content] scrolls by itself, like a long list. */
    scrolls: Boolean = true,
    buttons: @Composable ColumnScope.() -> Unit,
    content: @Composable ColumnScope.() -> Unit
) {
    Dialog(
        onDismissRequest = onClose,
        properties = DialogProperties(
            dismissOnBackPress = canClose, dismissOnClickOutside = canClose, usePlatformDefaultWidth = false
        )
    ) {
        // The window of a dialog starts from the phone's own colours, so the look is said again.
        Inked(Retro.palette.text) {
            Column(
                Modifier
                    .padding(horizontal = 16.dp, vertical = 24.dp)
                    .imePadding()
                    .widthIn(max = 520.dp)
                    .fillMaxWidth()
                    .card()
                    .padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Title(title, style = Retro.letters.heading)
                Column(
                    Modifier.weight(1f, fill = false).then(if (scrolls) Modifier.verticalScroll(rememberScrollState()) else Modifier),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    content = content
                )
                Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp), content = buttons)
            }
        }
    }
}

/** Asks before something that can't be undone. */
@Composable
fun AskFirst(title: String, text: String, yes: String, no: String, onYes: () -> Unit, onNo: () -> Unit) {
    PixelDialog(
        title = title,
        onClose = onNo,
        buttons = {
            PixelButton(yes, onYes, Modifier.fillMaxWidth(), kind = ButtonKind.STOP)
            PixelButton(no, onNo, Modifier.fillMaxWidth())
        }
    ) { Words(text) }
}
