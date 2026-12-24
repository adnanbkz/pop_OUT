package io.github.adnanbkz.popout.ui.onboarding

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.pets.Pet
import io.github.adnanbkz.popout.core.voice.PetEvent
import io.github.adnanbkz.popout.model.PetMessage
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.ui.AppActions
import io.github.adnanbkz.popout.ui.kit.BoxColours
import io.github.adnanbkz.popout.ui.kit.ButtonKind
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.PetFace
import io.github.adnanbkz.popout.ui.kit.PixelButton
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Stage
import io.github.adnanbkz.popout.ui.kit.Title
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.focusRing
import io.github.adnanbkz.popout.ui.kit.ignoresDoubleTaps
import io.github.adnanbkz.popout.ui.kit.pixelBox
import io.github.adnanbkz.popout.ui.kit.tr
import io.github.adnanbkz.popout.ui.settings.PermissionRows
import io.github.adnanbkz.popout.ui.today.PetPart
import io.github.adnanbkz.popout.ui.today.PetScene

private const val STEPS = 3

/** The first time: who this is, what it needs from the phone, and which pet comes along. */
@Composable
fun Onboarding(
    pets: List<Pet>,
    pet: Pet,
    facesPerRow: Int,
    message: PetMessage?,
    permissions: PermissionSnapshot,
    actions: AppActions,
    onDone: () -> Unit
) {
    var step by rememberSaveable { mutableIntStateOf(1) }
    // The pet itself tells what each step is about.
    val says = when (step) {
        1 -> tr("onbHello", "name" to pet.name)
        2 -> tr("onbPermsHint")
        else -> tr("onbPetTitle")
    }
    val part = PetPart("$step", pose = "idle", once = if (step == 1) "wave" else null) { says }
    BackHandler(enabled = step > 1) { step-- }
    Stage(scene = { modifier, inset -> PetScene(pet, part, message, inset, { actions.petSays(PetEvent.Pat) }, modifier) }) {
        val told = tr("stepOf", "n" to step, "total" to STEPS)
        Hint(told)
        when (step) {
            1 -> {
                Title(tr("onbHello1"))
                Words(tr("onbHello2"))
                Hint(tr("privacyHint"))
            }
            2 -> {
                Title(tr("onbPermsTitle"))
                PermissionRows(permissions, actions, network = false)
            }
            else -> ChoosePet(pets, pet, facesPerRow, actions)
        }
        // "Next" is another button on each step, although it stays where it was: a double tap doesn't skip one.
        key(step) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (step == 1) {
                    PixelButton(tr("onbSkip"), onDone, Modifier.weight(1f), kind = ButtonKind.PLAIN)
                } else {
                    PixelButton(tr("back"), { step-- }, Modifier.weight(1f))
                }
                PixelButton(
                    tr(if (step < STEPS) "next" else "onbGo"), { if (step < STEPS) step++ else onDone() },
                    Modifier.weight(1f), kind = ButtonKind.MAIN
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ColumnScope.ChoosePet(pets: List<Pet>, mine: Pet, facesPerRow: Int, actions: AppActions) {
    Words(tr("onbPetHint", "n" to pets.size))
    val few = remember(pets) { pets.filterNot { it.isMine }.groupBy { it.kind }.values.map { it.first() }.take(FEW) }
    FlowRow(
        Modifier.fillMaxWidth().selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        few.forEach { pet -> Choice(pet, pet.id == mine.id, facesPerRow) { actions.choosePet(pet.id) } }
    }
}

@Composable
private fun Choice(pet: Pet, chosen: Boolean, facesPerRow: Int, onClick: () -> Unit) {
    val palette = Retro.palette
    val touch = remember { MutableInteractionSource() }
    Column(
        Modifier
            .focusRing(touch)
            .pixelBox(BoxColours(fill = if (chosen) palette.well else palette.card, line = if (chosen) palette.ink else palette.edge))
            .ignoresDoubleTaps(pet.id)
            .clickable(touch, indication = null, role = Role.RadioButton, onClick = onClick)
            .semantics(mergeDescendants = true) { selected = chosen }
            .padding(horizontal = 5.dp, vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        // Over the picture: beside the name, the check would push it onto the line of the box. At the foot,
        // because the corners at the top are round.
        Box {
            PetFace(pet, facesPerRow, 1.5f)
            if (chosen) PixelIcon(PixelIcon.CHECK, Modifier.align(Alignment.BottomEnd), ink = palette.okInk, square = 1.5f)
        }
        Words(pet.name, style = Retro.letters.label, maxLines = 1)
    }
}

private const val FEW = 8
