package io.github.adnanbkz.popout.ui.pets

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.SpriteImportRules
import io.github.adnanbkz.popout.core.SpriteKind
import io.github.adnanbkz.popout.core.pets.Pet
import io.github.adnanbkz.popout.core.pets.PetRequest
import io.github.adnanbkz.popout.data.PetPicture
import io.github.adnanbkz.popout.model.CustomPet
import io.github.adnanbkz.popout.service.SpriteImportState
import io.github.adnanbkz.popout.ui.AppActions
import io.github.adnanbkz.popout.ui.kit.ButtonKind
import io.github.adnanbkz.popout.ui.kit.Field
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.PetDrawing
import io.github.adnanbkz.popout.ui.kit.PixelButton
import io.github.adnanbkz.popout.ui.kit.PixelDialog
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.Place
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Title
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.rememberPetActor
import io.github.adnanbkz.popout.ui.kit.tr

/** How to bring your own pet: a request to copy for any image AI, and the picture that comes back. */
@Composable
internal fun BringDialog(actions: AppActions, onClose: () -> Unit) {
    val context = LocalContext.current
    var name by rememberSaveable { mutableStateOf("") }
    var looks by rememberSaveable { mutableStateOf("") }
    var copied by remember { mutableStateOf(false) }
    PixelDialog(
        title = tr("petBring"),
        onClose = onClose,
        buttons = { PixelButton(tr("close"), onClose, Modifier.fillMaxWidth(), kind = ButtonKind.PLAIN) }
    ) {
        Words(tr("bringIntro"))
        Title(tr("bringStep1"), style = Retro.letters.heading)
        Field(name, { name = it.take(SpriteImportRules.MAX_NAME); copied = false }, tr("bringName"), Modifier.fillMaxWidth())
        Field(looks, { looks = it.take(MAX_LOOKS); copied = false }, tr("bringLooks"), Modifier.fillMaxWidth(), lines = 3)
        PixelButton(
            if (copied) tr("bringCopied") else tr("bringCopy"),
            {
                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                clipboard.setPrimaryClip(ClipData.newPlainText("pop_OUT", PetRequest.text(name, looks)))
                copied = true
            },
            icon = if (copied) PixelIcon.CHECK else null
        )
        Title(tr("bringStep2"), style = Retro.letters.heading)
        Hint(tr("importHelp"))
        PixelButton(
            tr("bringPicture"),
            {
                actions.pickPicture()
                onClose()
            },
            kind = ButtonKind.MAIN
        )
    }
}

/** The picked picture, as the pet it would be. Nothing is saved until "Bring it". */
@Composable
fun ImportDialog(state: SpriteImportState, defaultName: String, onSave: (String) -> Unit, onCancel: () -> Unit) {
    val preview = state as? SpriteImportState.Preview
    var name by rememberSaveable(defaultName) { mutableStateOf(defaultName) }
    // While it is being saved there is no way back (see SpriteImportState.Saving).
    val saving = state is SpriteImportState.Saving
    PixelDialog(
        title = tr("petPreview"),
        onClose = onCancel,
        canClose = !saving,
        buttons = {
            if (preview != null) {
                PixelButton(tr("bringIt"), { onSave(name) }, Modifier.fillMaxWidth(), kind = ButtonKind.MAIN)
            }
            if (!saving) {
                PixelButton(tr(if (preview != null) "notNow" else "close"), onCancel, Modifier.fillMaxWidth())
            }
        }
    ) {
        when (state) {
            is SpriteImportState.Working, is SpriteImportState.Saving -> Words(tr("oneMoment"))
            is SpriteImportState.Failed -> Words(tr(state.reasonKey))
            is SpriteImportState.Preview -> {
                Preview(state)
                Words(tr(if (state.kind == SpriteKind.SHEET) "importSheet" else "importStill"))
                Field(name, { name = it.take(SpriteImportRules.MAX_NAME) }, tr("bringName"), Modifier.fillMaxWidth())
            }
        }
    }
}

@Composable
private fun Preview(state: SpriteImportState.Preview) {
    val pet = remember { Pet.imported(CustomPet("preview", "", ""), "") }
    val picture = remember(state.sheet) {
        PetPicture(state.sheet, SpriteImportRules.COLS, SpriteImportRules.ROWS, state.sharp)
    }
    val actor = rememberPetActor()
    LaunchedEffect(state.sheet) { actor.live(pet) }
    val name = tr("petPreview")
    Place(3f, Modifier.fillMaxWidth().height(180.dp)) {
        Box(Modifier.align(Alignment.BottomCenter).padding(bottom = 14.dp).semantics { contentDescription = name }) {
            PetDrawing(picture, actor, 3f)
        }
    }
}

private const val MAX_LOOKS = 300
