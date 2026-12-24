package io.github.adnanbkz.popout.ui.pets

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.pets.Pet
import io.github.adnanbkz.popout.core.pets.PetGroup
import io.github.adnanbkz.popout.core.pets.PetSearch
import io.github.adnanbkz.popout.ui.AppActions
import io.github.adnanbkz.popout.ui.kit.AskFirst
import io.github.adnanbkz.popout.ui.kit.BoxColours
import io.github.adnanbkz.popout.ui.kit.ButtonKind
import io.github.adnanbkz.popout.ui.kit.Chip
import io.github.adnanbkz.popout.ui.kit.Corners
import io.github.adnanbkz.popout.ui.kit.Field
import io.github.adnanbkz.popout.ui.kit.GROUND
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.PET_CELL
import io.github.adnanbkz.popout.ui.kit.PetActor
import io.github.adnanbkz.popout.ui.kit.PetFace
import io.github.adnanbkz.popout.ui.kit.PetView
import io.github.adnanbkz.popout.ui.kit.PixelButton
import io.github.adnanbkz.popout.ui.kit.PixelDialog
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.Place
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Title
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.focusRing
import io.github.adnanbkz.popout.ui.kit.ignoresDoubleTaps
import io.github.adnanbkz.popout.ui.kit.pixelBox
import io.github.adnanbkz.popout.ui.kit.rememberPetActor
import io.github.adnanbkz.popout.ui.kit.squares
import io.github.adnanbkz.popout.ui.kit.tr

/** The pet that is with you, and the shelf with all the others. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PetsScreen(pets: List<Pet>, mine: Pet, facesPerRow: Int, actions: AppActions) {
    var query by rememberSaveable { mutableStateOf("") }
    var group by rememberSaveable { mutableStateOf(PetGroup.ALL) }
    var openId by rememberSaveable { mutableStateOf<String?>(null) }
    var bringing by rememberSaveable { mutableStateOf(false) }
    val lang = Retro.lang
    val found = remember(pets, group, query, lang) { PetSearch.find(pets, group, query, lang) }
    val top = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
    val writing = WindowInsets.isImeVisible

    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val density = LocalDensity.current
        // Bigger letters need wider cells, or the names are cut.
        val least = LEAST_FACE * density.fontScale.coerceAtLeast(1f)
        val columns = ((maxWidth - MARGIN * 2 + GAP) / (least + GAP)).toInt().coerceAtLeast(2)
        val face = (maxWidth - MARGIN * 2 - GAP * (columns - 1)) / columns
        // The biggest whole squares that fit in a cell.
        val square = with(density) { ((face.toPx() - 8.dp.toPx()) / PET_CELL).toInt().coerceAtLeast(1) / this.density }

        val grid = rememberLazyGridState()
        // The keyboard leaves half a screen: it goes to the search and what it finds.
        val above = with(density) { top.roundToPx() }
        LaunchedEffect(writing) { if (writing) grid.animateScrollToItem(1, -above) }
        LazyVerticalGrid(
            columns = GridCells.Fixed(columns),
            state = grid,
            // With one pet found there is nothing to scroll, and the search would come back down.
            contentPadding = PaddingValues(start = SIDES, end = SIDES, bottom = if (writing) maxHeight else 20.dp),
            verticalArrangement = Arrangement.spacedBy(GAP)
        ) {
            item(span = { GridItemSpan(maxLineSpan) }, key = "mine") {
                Column {
                    val actor = rememberPetActor()
                    PetPlace(mine, actor, Modifier.toTheEdges(SIDES).height(PLACE_HEIGHT + top))
                    Column(Modifier.padding(horizontal = MARGIN - SIDES).padding(top = 14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        PetWords(mine)
                        PetPlay(mine, actor)
                        WithYou()
                    }
                }
            }
            item(span = { GridItemSpan(maxLineSpan) }, key = "search") {
                Column(Modifier.padding(horizontal = MARGIN - SIDES).padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Field(
                        query, { query = it }, tr("petsSearch", "n" to pets.size),
                        Modifier.fillMaxWidth(), icon = PixelIcon.SEARCH
                    )
                    if (!writing) PixelButton(tr("petBring"), { bringing = true }, icon = PixelIcon.PLUS)
                    Groups(group, pets.any { it.isMine }) { group = it }
                }
            }
            items(found, key = { it.id }, contentType = { "face" }) { pet ->
                FaceCell(pet, facesPerRow, square, chosen = pet.id == mine.id) { openId = pet.id }
            }
            if (found.isEmpty()) {
                item(span = { GridItemSpan(maxLineSpan) }, key = "none") {
                    Hint(tr("petsNone"), Modifier.padding(MARGIN - SIDES))
                }
            }
        }
        // Once the place has gone up, the names must not run under the phone's own clock.
        val scrolled by remember { derivedStateOf { grid.firstVisibleItemIndex > 0 || grid.firstVisibleItemScrollOffset > 0 } }
        if (scrolled) Box(Modifier.fillMaxWidth().height(top).background(Retro.palette.card))
    }

    pets.firstOrNull { it.id == openId }?.let { pet ->
        PetCard(pet, isMine = pet.id == mine.id, actions) { openId = null }
    }
    if (bringing) BringDialog(actions) { bringing = false }
}

@Composable
private fun Groups(group: PetGroup, hasMine: Boolean, onChoose: (PetGroup) -> Unit) {
    val name = tr("petsGroups")
    Row(
        Modifier.horizontalScroll(rememberScrollState()).semantics { contentDescription = name },
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        PetGroup.entries.filter { it != PetGroup.MINE || hasMine }.forEach {
            Chip(tr(it.key), it == group, { onChoose(it) })
        }
    }
}

@Composable
private fun FaceCell(pet: Pet, facesPerRow: Int, square: Float, chosen: Boolean, onClick: () -> Unit) {
    val palette = Retro.palette
    val touch = remember { MutableInteractionSource() }
    Column(
        Modifier
            .padding(horizontal = GAP / 4)
            .focusRing(touch)
            // The longest names are nearly as wide as the box: its corners are small, and below the letters.
            .pixelBox(if (chosen) BoxColours(fill = palette.well, line = palette.ink) else BoxColours(fill = palette.card), Corners.MEDIUM)
            .ignoresDoubleTaps(pet.id)
            .clickable(touch, indication = null, role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) { selected = chosen }
            .padding(top = 6.dp, bottom = 9.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        PetFace(pet, facesPerRow, square)
        Words(pet.name, Modifier.padding(horizontal = 4.dp), maxLines = 1, align = TextAlign.Center)
    }
}

/** A pet standing in the place of the theme. */
@Composable
private fun PetPlace(pet: Pet, actor: PetActor, modifier: Modifier) {
    LaunchedEffect(pet) { actor.live(pet) }
    Place(CARD_SQUARE, modifier) {
        PetView(pet, actor, CARD_SQUARE, Modifier.padding(bottom = with(LocalDensity.current) { squares(GROUND / 2, CARD_SQUARE) }))
    }
}

@Composable
private fun PetWords(pet: Pet) {
    Column {
        Title(pet.name)
        Hint(pet.species[Retro.lang]?.ifEmpty { null } ?: tr("petMine"))
        pet.bio[Retro.lang]?.takeIf { it.isNotEmpty() }?.let { Words(it, Modifier.padding(top = 6.dp)) }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PetPlay(pet: Pet, actor: PetActor) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        PixelButton(tr("petPat"), { actor.pat(pet) }, icon = PixelIcon.HEART, tiny = true)
        PixelButton(tr("petFeed"), { actor.act(pet, "eat") }, tiny = true)
        if (pet.signature != null) PixelButton(tr("petTrick"), { actor.act(pet, Pet.SIGNATURE) }, icon = PixelIcon.STAR, tiny = true)
    }
}

@Composable
private fun WithYou() {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        PixelIcon(PixelIcon.CHECK, ink = Retro.palette.okInk)
        Words(tr("petWithYou"))
    }
}

/** A closer look at a pet, before taking it along. */
@Composable
private fun PetCard(pet: Pet, isMine: Boolean, actions: AppActions, onClose: () -> Unit) {
    var removing by rememberSaveable { mutableStateOf(false) }
    if (removing) {
        AskFirst(
            title = tr("petRemoveTitle", "name" to pet.name), text = tr("petRemoveText"),
            yes = tr("petRemoveYes"), no = tr("keepIt"),
            onYes = {
                removing = false
                onClose()
                actions.removePet(pet.id)
            },
            onNo = { removing = false }
        )
        return
    }
    val actor = rememberPetActor()
    PixelDialog(
        title = pet.name,
        onClose = onClose,
        buttons = {
            if (isMine) {
                WithYou()
            } else {
                PixelButton(
                    tr("petChoose"),
                    {
                        actions.choosePet(pet.id)
                        onClose()
                    },
                    Modifier.fillMaxWidth(), kind = ButtonKind.MAIN, big = true
                )
            }
            PixelButton(tr("close"), onClose, Modifier.fillMaxWidth(), kind = ButtonKind.PLAIN)
        }
    ) {
        PetPlace(pet, actor, Modifier.fillMaxWidth().height(PLACE_HEIGHT))
        Hint(pet.species[Retro.lang]?.ifEmpty { null } ?: tr("petMine"))
        pet.bio[Retro.lang]?.takeIf { it.isNotEmpty() }?.let { Words(it) }
        PetPlay(pet, actor)
        if (pet.isMine) PixelButton(tr("petRemoveYes"), { removing = true }, kind = ButtonKind.PLAIN, icon = PixelIcon.TRASH, tiny = true)
    }
}

/** As wide as the screen, inside a list that leaves [sides] free. */
private fun Modifier.toTheEdges(sides: Dp) = layout { measurable, constraints ->
    val extra = sides.roundToPx()
    val wide = constraints.maxWidth + 2 * extra
    val placeable = measurable.measure(constraints.copy(minWidth = wide, maxWidth = wide))
    layout(constraints.maxWidth, placeable.height) { placeable.place(-extra, 0) }
}

private val MARGIN = 20.dp
private val GAP = 8.dp

/** What the grid leaves free; each face leaves the other half of a gap. */
private val SIDES = MARGIN - GAP / 2
private val LEAST_FACE = 84.dp
private val PLACE_HEIGHT = 216.dp
private const val CARD_SQUARE = 3.5f
