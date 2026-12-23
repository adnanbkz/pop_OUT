package io.github.adnanbkz.popout.ui.today

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.pets.Pet
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.PetMessage
import io.github.adnanbkz.popout.ui.kit.Bubble
import io.github.adnanbkz.popout.ui.kit.GROUND
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.PET_CELL
import io.github.adnanbkz.popout.ui.kit.PetView
import io.github.adnanbkz.popout.ui.kit.Place
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.rememberPetActor
import io.github.adnanbkz.popout.ui.kit.squares
import io.github.adnanbkz.popout.ui.kit.tr

/** What the pet does and says on a screen. A new [why] makes it choose new words. */
data class PetPart(
    val why: String,
    /** The clip it rests in. */
    val pose: String,
    /** Something to do once when [why] changes. */
    val once: String? = null,
    val words: () -> String
)

/** The answers that make sense inside the app: the rest are about the floating pet. */
val PetMessage.answersInApp: List<PetAnswer>
    get() = answers.filter { it != PetAnswer.OPEN_APP && it != PetAnswer.HIDE_PET && it != PetAnswer.BREAK }

/**
 * The pet in its place, saying something. [clock] hangs on the wall; where the scene is too short
 * for a clock with a bubble under it (a phone on its side, very big letters) it stands, small, next
 * to the pet, so that neither covers the other.
 */
@Composable
fun PetScene(
    pet: Pet,
    part: PetPart,
    message: PetMessage?,
    topInset: Dp,
    onPat: () -> Unit,
    modifier: Modifier = Modifier,
    clock: (@Composable (small: Boolean) -> Unit)? = null
) {
    val actor = rememberPetActor()
    var words by remember(part.why, pet.id, Retro.lang) { mutableStateOf(part.words()) }
    LaunchedEffect(pet, part.pose) { actor.live(pet, part.pose) }
    LaunchedEffect(pet, part.why) { part.once?.let { actor.act(pet, it) } }
    LaunchedEffect(message) {
        if (message == null) return@LaunchedEffect
        if (message.clip == "pat") actor.pat(pet) else actor.act(pet, message.clip)
        // What it just said stays in the bubble; a question goes once it is answered.
        if (message.answersInApp.isEmpty()) words = message.text
    }

    BoxWithConstraints(modifier) {
        val letters = LocalDensity.current.fontScale.coerceAtLeast(1f)
        val height = maxHeight - topInset
        val small = clock != null && height < CLOCK_ROOM * letters + (PET_CELL + GROUND).dp * 2.5f
        val room = (if (clock == null || small) BUBBLE_ROOM else CLOCK_ROOM) * letters
        val square = ((height - room) / (PET_CELL + GROUND)).value.coerceIn(1.5f, 4.5f)
        Place(square, Modifier.fillMaxSize()) {
            if (clock != null) {
                val place = if (small) {
                    Modifier.align(Alignment.BottomEnd).padding(bottom = with(LocalDensity.current) { squares(GROUND / 2, square) })
                } else {
                    Modifier.align(Alignment.TopEnd).padding(top = topInset + 10.dp)
                }
                Box(place.padding(end = 12.dp)) { clock(small) }
            }
            Column(
                Modifier.padding(horizontal = 16.dp).padding(bottom = with(LocalDensity.current) { squares(GROUND, square) }),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Bottom
            ) {
                val text = message?.text ?: words
                if (text.isNotEmpty()) {
                    val nearer = with(LocalDensity.current) { squares(ABOVE_HEAD, square) }
                    Bubble(Modifier.widthIn(max = 340.dp).offset(y = nearer).semantics { liveRegion = LiveRegionMode.Polite }) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            message?.about?.let { Hint(it, align = TextAlign.Center) }
                            Words(text, align = TextAlign.Center)
                        }
                    }
                }
                val name = tr("petInApp", "name" to pet.name)
                val touch = remember { MutableInteractionSource() }
                PetView(
                    pet, actor, square,
                    Modifier
                        .clickable(touch, indication = null, role = Role.Button, onClickLabel = tr("petPat"), onClick = onPat)
                        .semantics { contentDescription = name }
                )
            }
        }
    }
}

/** Pets leave this many empty squares over their heads, so the bubble can come down to them. */
private const val ABOVE_HEAD = 2

/** A bubble of two lines and a bit of air. */
private val BUBBLE_ROOM = 104.dp

/** The clock, and under it a bubble of three. */
private val CLOCK_ROOM = 172.dp
