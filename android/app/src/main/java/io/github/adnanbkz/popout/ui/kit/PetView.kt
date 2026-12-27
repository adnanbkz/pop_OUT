package io.github.adnanbkz.popout.ui.kit

import android.view.HapticFeedbackConstants
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import io.github.adnanbkz.popout.core.SpriteImportRules
import io.github.adnanbkz.popout.core.pets.Pace
import io.github.adnanbkz.popout.core.pets.Pet
import io.github.adnanbkz.popout.core.pets.PetPlayer
import io.github.adnanbkz.popout.data.PetPicture
import io.github.adnanbkz.popout.data.PetPictures
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Squares on each side of a pet's drawing. */
const val PET_CELL = 48

/** A pet on a screen: what it is doing now, and how to ask it for something. */
@Stable
class PetActor internal constructor(scope: CoroutineScope) {
    internal var row by mutableIntStateOf(0)
    internal var column by mutableIntStateOf(0)

    /** Counts the times hearts were asked for. */
    internal var hearts by mutableLongStateOf(0L)

    internal val player = PetPlayer(
        schedule = { delayMs, step ->
            val job = scope.launch {
                delay(delayMs)
                step()
            }
            val cancel: () -> Unit = { job.cancel() }
            cancel
        },
        show = { nextRow, nextColumn ->
            row = nextRow
            column = nextColumn
        }
    )

    /** Rests in [pose], with its small habits. */
    fun live(pet: Pet, pose: String = "idle") = player.live(pet, pose, Pace.LIVELY)

    /** Does one thing and goes back to resting. */
    fun act(pet: Pet, clip: String, times: Int = 1) = player.play(pet, clip, back = true, times = times)

    fun pat(pet: Pet) {
        act(pet, "pat")
        hearts++
    }
}

@Composable
fun rememberPetActor(): PetActor {
    val scope = rememberCoroutineScope()
    val actor = remember { PetActor(scope) }
    val still = Retro.still
    LaunchedEffect(still) { actor.player.still = still }
    val owner = LocalLifecycleOwner.current
    // Nobody can see it with the app in the background or the screen off: it freezes until they can.
    DisposableEffect(owner) {
        val watch = LifecycleEventObserver { _, _ ->
            actor.player.hold(!owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED))
        }
        owner.lifecycle.addObserver(watch)
        onDispose {
            owner.lifecycle.removeObserver(watch)
            actor.player.stop()
        }
    }
    return actor
}

/** The pet, with squares of about [square] dp. */
@Composable
fun PetView(pet: Pet, actor: PetActor, square: Float, modifier: Modifier = Modifier) {
    PetDrawing(rememberPicture(pet), actor, square, modifier)
}

/** The drawings of [picture], as [actor] moves through them. */
@Composable
fun PetDrawing(picture: PetPicture?, actor: PetActor, square: Float, modifier: Modifier = Modifier) {
    val image = remember(picture) { picture?.bitmap?.asImageBitmap() }
    val side = with(LocalDensity.current) { squares(PET_CELL, square) }
    Box(modifier.size(side)) {
        Box(
            Modifier.matchParentSize().drawBehind {
                // The drawing of now is only read here, so a new one repaints this box and nothing else.
                if (picture != null && image != null) drawFrame(picture, image, actor.row, actor.column)
            }
        )
        Hearts(actor, Modifier.matchParentSize())
    }
}

private fun DrawScope.drawFrame(picture: PetPicture, image: ImageBitmap, row: Int, column: Int) {
    val box = SpriteImportRules.frameIn(size.width.roundToInt(), picture.frameWidth, picture.frameHeight, picture.sharp)
    drawImage(
        image = image,
        srcOffset = IntOffset(column * picture.frameWidth, row * picture.frameHeight),
        srcSize = IntSize(picture.frameWidth, picture.frameHeight),
        dstOffset = IntOffset(box.left, box.top),
        dstSize = IntSize(box.width, box.height),
        filterQuality = if (picture.sharp) FilterQuality.None else FilterQuality.Medium
    )
}

@Composable
private fun rememberPicture(pet: Pet): PetPicture? {
    val context = LocalContext.current.applicationContext
    var picture by remember(pet.sheet) { mutableStateOf(PetPictures.cached(pet.sheet)) }
    LaunchedEffect(pet.sheet) {
        if (picture == null) picture = withContext(Dispatchers.IO) { PetPictures.load(context, pet.sheet) }
    }
    return picture
}

private const val HEART_STEPS = 10
private const val HEART_STEP_MS = 90L
private val HEARTS_AT = listOf(0.3f, 0.7f, 0.5f)
private val heartColour = Color(0xFFF25C7A)

/** A few hearts go up after a caress, in steps, like everything here. */
@Composable
private fun Hearts(actor: PetActor, modifier: Modifier) {
    val still = Retro.still
    val view = LocalView.current
    val context = LocalContext.current
    var step by remember { mutableIntStateOf(HEART_STEPS) }
    LaunchedEffect(actor.hearts) {
        if (actor.hearts == 0L || still) return@LaunchedEffect
        view.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
        for (i in 0..HEART_STEPS) {
            step = i
            delay(HEART_STEP_MS)
        }
    }
    val icons = remember { Art.icons(context).asImageBitmap() }
    Box(
        modifier.drawBehind {
            if (step >= HEART_STEPS) return@drawBehind
            val p = square(2f)
            val side = PixelIcon.SIDE * p
            HEARTS_AT.forEachIndexed { i, at ->
                val mine = step - i
                if (mine !in 0 until HEART_STEPS - HEARTS_AT.size) return@forEachIndexed
                drawImage(
                    image = icons,
                    srcOffset = IntOffset(PixelIcon.HEART.ordinal * PixelIcon.SIDE, 0),
                    srcSize = IntSize(PixelIcon.SIDE, PixelIcon.SIDE),
                    dstOffset = IntOffset((size.width * at).toInt() - side / 2, (size.height / 3).toInt() - mine * 3 * p),
                    dstSize = IntSize(side, side),
                    colorFilter = ColorFilter.tint(heartColour),
                    filterQuality = FilterQuality.None
                )
            }
        }
    )
}

/** One drawing of the pet, standing. Ours are all in one small picture, so all of them open at once. */
@Composable
fun PetFace(pet: Pet, facesPerRow: Int, square: Float, modifier: Modifier = Modifier) {
    val side = with(LocalDensity.current) { squares(PET_CELL, square) }
    // A photo at 48 px says little: that one shows its own picture, like the ones people bring.
    if (pet.isMine || pet.sheet.photo) {
        val picture = rememberPicture(pet)
        val image = remember(picture) { picture?.bitmap?.asImageBitmap() }
        val row = remember(pet) { pet.clip("idle").row }
        Box(modifier.size(side).drawBehind { if (picture != null && image != null) drawFrame(picture, image, row, 0) })
        return
    }
    val context = LocalContext.current
    val faces = remember { Art.faces(context).asImageBitmap() }
    Box(
        modifier.size(side).drawBehind {
            drawImage(
                image = faces,
                srcOffset = IntOffset(pet.face % facesPerRow * PET_CELL, pet.face / facesPerRow * PET_CELL),
                srcSize = IntSize(PET_CELL, PET_CELL),
                dstSize = IntSize(size.width.roundToInt(), size.height.roundToInt()),
                filterQuality = FilterQuality.None
            )
        }
    )
}
