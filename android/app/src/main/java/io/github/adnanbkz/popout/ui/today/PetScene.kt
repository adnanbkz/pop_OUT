package io.github.adnanbkz.popout.ui.today

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.coerceAtLeast
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.pets.Pet
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.PetMessage
import io.github.adnanbkz.popout.ui.kit.BUBBLE_HIGH
import io.github.adnanbkz.popout.ui.kit.BUBBLE_SIDES
import io.github.adnanbkz.popout.ui.kit.Bubble
import io.github.adnanbkz.popout.ui.kit.BubbleTail
import io.github.adnanbkz.popout.ui.kit.GROUND
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.Letters
import io.github.adnanbkz.popout.ui.kit.PET_CELL
import io.github.adnanbkz.popout.ui.kit.PetView
import io.github.adnanbkz.popout.ui.kit.Place
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.needsHeight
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

/** How high the words of the scene are, known before anything is drawn. */
private class Heights(density: Density, private val letters: Letters, private val measurer: TextMeasurer, width: Dp) : Density by density {
    private val inside = Constraints(maxWidth = (minOf(width - SIDES * 2, BUBBLE_WIDTH) - BUBBLE_SIDES * 2).coerceAtLeast(0.dp).roundToPx())

    private fun high(line: String, style: TextStyle = letters.body): Dp =
        measurer.measure(line, style, constraints = inside).size.height.toDp()

    /**
     * What a clock takes next to the pet with its time bigger than the rest of the words. The pet gets
     * smaller for it, but not less than the least: with very big letters the time is as big as the rest.
     */
    val clockWide: Dp get() = measurer.measure("00:00", letters.heading).size.width.toDp() + CLOCK_SIDES * 2 + CLOCK_END

    /** What a clock on the wall takes of it. */
    val wall: Dp get() = CLOCK_AROUND + high("0", letters.number) + high("0", letters.label)

    /** A bubble with these words, its tail included. */
    fun bubble(text: String, about: String? = null): Dp =
        high(text) + (about?.let { high(it) } ?: 0.dp) + BUBBLE_HIGH * 2 + squares(BubbleTail.HEIGHT - 1)

    /** What is kept for it: never less than two lines, or everything would move with every short word. */
    fun room(text: String, about: String? = null): Dp = maxOf(bubble("\n"), bubble(text, about))
}

/** How big the squares of the place are, and whether the clock [stands] next to the pet. */
private class Fit(var square: Float = MOST_SQUARE, var stands: Boolean = false)

/**
 * The pet in its place, saying something, as big as the words leave room for. [clock] hangs on the
 * wall; where the scene is too short for a clock with a bubble under it (a phone on its side, very big
 * letters) it stands next to the pet, in the room it is told, so that neither covers the other. The
 * bubble never goes over [topInset], where the phone has its own clock: with the smallest pet and
 * still no room, its words scroll, and where not even a line of them fits (the keyboard open on a
 * small phone) there is no bubble.
 */
@Composable
fun PetScene(
    pet: Pet,
    part: PetPart,
    message: PetMessage?,
    topInset: Dp,
    onPat: () -> Unit,
    modifier: Modifier = Modifier,
    clock: (@Composable (room: Dp?) -> Unit)? = null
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

    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val letters = Retro.letters
    val text = message?.text ?: words
    val about = message?.about
    val least = modifier.needsHeight { width ->
        with(density) {
            val bubble = Heights(density, letters, measurer, width.toDp()).room(text, about)
            (topInset + AIR + bubble + squares(STANDS, LEAST_SQUARE)).roundToPx()
        }
    }
    BoxWithConstraints(least) {
        // Kept while the scene is the same: with a shorter line the whole room would jump nearer.
        val fit = remember(constraints, density, letters, topInset, clock != null) { Fit() }
        val heights = Heights(density, letters, measurer, maxWidth)
        val wall = if (clock == null) 0.dp else heights.wall
        // The pet gets what the wall and the words leave.
        fun room(wall: Dp, bubble: Dp): Dp = maxHeight - topInset - AIR - wall - bubble

        val said = heights.room(text, about)
        if (clock != null && (room(wall, heights.room("")) < STANDS.dp * 2.5f || room(wall, said) < STANDS.dp * LEAST_SQUARE)) fit.stands = true
        // Whole pixels, rounded down: rounded up, the bubble would touch what is over it.
        val high = room(if (fit.stands) 0.dp else wall, said) / STANDS
        val wide = if (fit.stands) (maxWidth / 2 - heights.clockWide) / PET_HALF else high
        val pixels = with(density) { minOf(high, wide).toPx().toInt() }
        fit.square = minOf(fit.square, (pixels / density.density).coerceIn(LEAST_SQUARE, MOST_SQUARE))
        val square = fit.square
        val nextToPet = if (fit.stands) maxWidth / 2 - with(density) { squares(PET_HALF, square) } - CLOCK_END else null
        val overPet = (maxHeight - topInset - AIR - with(density) { squares(STANDS, square) }).coerceAtLeast(0.dp)
        val speaks = text.isNotEmpty() && overPet >= heights.bubble("")
        Place(square, Modifier.fillMaxSize()) {
            if (clock != null) {
                val place = if (nextToPet != null) {
                    Modifier.align(Alignment.BottomEnd).padding(bottom = with(density) { squares(GROUND / 2, square) })
                } else {
                    Modifier.align(Alignment.TopEnd).padding(top = topInset + 10.dp)
                }
                Box(place.padding(end = CLOCK_END)) { clock(nextToPet) }
            }
            Column(
                Modifier.padding(horizontal = SIDES).padding(bottom = with(density) { squares(GROUND, square) }),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Bottom
            ) {
                if (speaks) {
                    val nearer = with(density) { squares(ABOVE_HEAD, square) }
                    Bubble(
                        Modifier.widthIn(max = BUBBLE_WIDTH).heightIn(max = overPet).offset(y = nearer)
                            .semantics { liveRegion = LiveRegionMode.Polite }
                    ) {
                        // New words are read from their beginning.
                        val scroll = remember(text) { ScrollState(0) }
                        Column(Modifier.verticalScroll(scroll), horizontalAlignment = Alignment.CenterHorizontally) {
                            about?.let { Hint(it, align = TextAlign.Center) }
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

/** From the middle of a pet to its side: of its cell it takes about 30 squares, the rest is for its jumps. */
private const val PET_HALF = 16

/** From the bottom of the scene to where the bubble begins, in squares. */
private const val STANDS = GROUND + PET_CELL - ABOVE_HEAD

private const val LEAST_SQUARE = 1.5f
private const val MOST_SQUARE = 4.5f
private val SIDES = 16.dp
private val BUBBLE_WIDTH = 340.dp

private val CLOCK_END = 12.dp

/** The gap over the clock and what its box adds to its two lines. */
private val CLOCK_AROUND = 26.dp

/** Between the bubble and what is over it. */
private val AIR = 8.dp
