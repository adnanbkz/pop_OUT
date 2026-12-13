package io.github.adnanbkz.popout.ui.components

import android.content.Context
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.WorkOutline
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.SpriteCadence
import io.github.adnanbkz.popout.data.SpriteSheets
import io.github.adnanbkz.popout.data.SpriteSource
import io.github.adnanbkz.popout.model.Mood
import io.github.adnanbkz.popout.model.PetDescriptor
import io.github.adnanbkz.popout.service.AppRuntime
import io.github.adnanbkz.popout.service.PermissionsHelper
import io.github.adnanbkz.popout.ui.theme.LocalPopOutPalette
import io.github.adnanbkz.popout.ui.theme.LocalReducedMotion
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlinx.coroutines.withContext

/**
 * Android's animator duration scale (0 = animations off). Read again whenever the app comes back
 * to the screen, since it can only change in Android's settings.
 */
@Composable
fun rememberAnimatorScale(): Float {
    val context = LocalContext.current
    var scale by remember { mutableFloatStateOf(readAnimatorScale(context)) }
    LifecycleResumeEffect(Unit) {
        scale = readAnimatorScale(context)
        onPauseOrDispose { }
    }
    return scale
}

fun readAnimatorScale(context: Context): Float =
    android.provider.Settings.Global.getFloat(
        context.contentResolver,
        android.provider.Settings.Global.ANIMATOR_DURATION_SCALE,
        1f
    )

/**
 * The pet's sprite sheet, decoded off the main thread just big enough for [displaySize] and shared
 * with every other view of the same pet (see [SpriteSheets]). Null until it is ready.
 */
@Composable
fun rememberPetSpriteSheet(pet: PetDescriptor, displaySize: Dp): ImageBitmap? {
    val context = LocalContext.current.applicationContext
    val framePx = with(LocalDensity.current) { displaySize.roundToPx() }
    val source = remember(pet.id, pet.assetPath, pet.customFileName) {
        SpriteSource.of(pet, AppRuntime.customSpriteFile(pet))
    }
    val bitmap by produceState(initialValue = source?.let { SpriteSheets.cached(it, framePx) }, source, framePx) {
        if (source == null) {
            value = null
            return@produceState
        }
        value = SpriteSheets.cached(source, framePx)
            ?: withContext(Dispatchers.IO) { SpriteSheets.load(context, source, framePx) }
    }
    return remember(bitmap) { bitmap?.asImageBitmap() }
}

/**
 * Lightweight 4x5 pixel sprite animator capped at <= 10 FPS with spring tap-to-pat bounce
 * and rising vector hearts. Zero emoji, crisp pixel sampling.
 */
@Composable
fun PetSpriteView(
    pet: PetDescriptor,
    mood: Mood,
    modifier: Modifier = Modifier,
    size: Dp = 116.dp,
    patTrigger: Int = 0,
    onPat: (() -> Unit)? = null,
    /** What a screen reader says for a tappable pet (its name); decorative pets stay silent. */
    contentDescription: String? = null,
    /** The action a screen reader announces for a tap ("Pat"). */
    patLabel: String? = null
) {
    val sheet = rememberPetSpriteSheet(pet, size)
    val palette = LocalPopOutPalette.current
    var frameCol by remember(pet.id) { mutableIntStateOf(0) }
    val bounceAnim = remember { Animatable(0f) }
    val heartProgress = remember { Animatable(1f) }
    val scope = rememberCoroutineScope()

    val lifecycleOwner = LocalLifecycleOwner.current
    val reducedMotion = LocalReducedMotion.current
    LaunchedEffect(mood, pet.id, lifecycleOwner, reducedMotion) {
        // Animate only while the app is on screen: in the background this loop used to keep
        // waking the phone several times a second.
        lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                val wait = SpriteCadence.delayAfterFrame(mood, frameCol, reducedMotion) ?: break
                delay(wait)
                frameCol = (frameCol + 1) % 4
            }
        }
    }

    // A pat: bounce and rising hearts, or with reduced motion just the happy pose for a moment.
    fun playPat(scope: CoroutineScope) {
        if (reducedMotion) {
            scope.launch {
                heartProgress.snapTo(0f)
                delay(SpriteCadence.STILL_PAT_MS)
                heartProgress.snapTo(1f)
            }
            return
        }
        scope.launch {
            bounceAnim.snapTo(0f)
            bounceAnim.animateTo(1f, spring(Spring.DampingRatioMediumBouncy, Spring.StiffnessMedium))
            bounceAnim.animateTo(0f, spring(Spring.DampingRatioNoBouncy, Spring.StiffnessMediumLow))
        }
        scope.launch {
            heartProgress.snapTo(0f)
            heartProgress.animateTo(1f, tween(720))
        }
    }

    LaunchedEffect(patTrigger) {
        if (patTrigger > 0) playPat(this)
    }

    val clickableMod = if (onPat != null) {
        Modifier
            .semantics { if (contentDescription != null) this.contentDescription = contentDescription }
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClickLabel = patLabel,
                role = Role.Button
            ) {
                playPat(scope)
                onPat()
            }
    } else {
        Modifier
    }

    Canvas(modifier = modifier.size(size).then(clickableMod)) {
        val w = this.size.width
        val h = this.size.height
        val lift = bounceAnim.value * h * 0.085f

        // Ground shadow
        val shadowScale = 1f - bounceAnim.value * 0.16f
        val shadowW = w * 0.48f * shadowScale
        val shadowH = h * 0.085f
        drawOval(
            color = if (palette.isDark) Color.Black.copy(alpha = 0.42f) else Color.Black.copy(alpha = 0.11f),
            topLeft = Offset((w - shadowW) / 2f, h * 0.87f - shadowH / 2f),
            size = Size(shadowW, shadowH)
        )

        if (sheet != null) {
            val fw = sheet.width / 4
            val fh = sheet.height / 5
            if (fw > 0 && fh > 0) {
                val activeRow = if (heartProgress.value < 0.85f) Mood.HAPPY.rowIndex else mood.rowIndex
                val pad = (w * 0.05f).toInt()
                val dstSize = IntSize((w - pad * 2).toInt().coerceAtLeast(1), (h - pad * 2).toInt().coerceAtLeast(1))
                drawImage(
                    image = sheet,
                    srcOffset = IntOffset(frameCol * fw, activeRow * fh),
                    srcSize = IntSize(fw, fh),
                    dstOffset = IntOffset(pad, (pad - lift).toInt()),
                    dstSize = dstSize,
                    filterQuality = if (pet.pixelated) FilterQuality.None else FilterQuality.High
                )
            }
        }

        // Crisp rising vector hearts on pat
        val hp = heartProgress.value
        if (hp < 0.99f && !reducedMotion) {
            val alpha = (1f - hp).coerceIn(0f, 1f)
            val heartColor = Color(0xFFF43F5E).copy(alpha = alpha)
            drawVectorHeart(
                cx = w * 0.28f,
                cy = h * (0.34f - hp * 0.25f),
                r = w * 0.075f,
                color = heartColor
            )
            drawVectorHeart(
                cx = w * 0.72f,
                cy = h * (0.28f - hp * 0.28f),
                r = w * 0.062f,
                color = heartColor
            )
        }
    }
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawVectorHeart(
    cx: Float,
    cy: Float,
    r: Float,
    color: Color
) {
    val path = Path().apply {
        moveTo(cx, cy + r * 0.85f)
        cubicTo(cx - r * 1.4f, cy + r * 0.1f, cx - r * 1.0f, cy - r * 0.9f, cx, cy - r * 0.25f)
        cubicTo(cx + r * 1.0f, cy - r * 0.9f, cx + r * 1.4f, cy + r * 0.1f, cx, cy + r * 0.85f)
        close()
    }
    drawPath(path = path, color = color)
}

/**
 * 60-tick horological chronometer dial with swept progress arc.
 */
@Composable
fun ChronometerRing(
    progress: Float,
    modifier: Modifier = Modifier,
    size: Dp = 248.dp,
    accentColor: Color = LocalPopOutPalette.current.accent,
    content: @Composable () -> Unit
) {
    val palette = LocalPopOutPalette.current
    val clamped = progress.coerceIn(0f, 1f)

    Box(modifier = modifier.size(size), contentAlignment = Alignment.Center) {
        Canvas(modifier = Modifier.matchParentSize()) {
            val center = Offset(this.size.width / 2f, this.size.height / 2f)
            val outerR = this.size.minDimension / 2f - 6.dp.toPx()

            // 60 radial horological ticks
            for (i in 0 until 60) {
                val angleRad = ((i * 6f) - 90f) * (PI / 180.0)
                val isMajor = i % 5 == 0
                val tickLen = if (isMajor) 10.dp.toPx() else 5.dp.toPx()
                val innerR = outerR - tickLen
                val tickProgress = i / 60f
                val active = tickProgress <= clamped && clamped > 0f
                val tickColor = when {
                    active -> accentColor.copy(alpha = if (isMajor) 0.95f else 0.55f)
                    isMajor -> palette.border.copy(alpha = 0.9f)
                    else -> palette.border.copy(alpha = 0.45f)
                }
                drawLine(
                    color = tickColor,
                    start = Offset(
                        center.x + (innerR * cos(angleRad)).toFloat(),
                        center.y + (innerR * sin(angleRad)).toFloat()
                    ),
                    end = Offset(
                        center.x + (outerR * cos(angleRad)).toFloat(),
                        center.y + (outerR * sin(angleRad)).toFloat()
                    ),
                    strokeWidth = if (isMajor) 2.dp.toPx() else 1.2.dp.toPx(),
                    cap = StrokeCap.Round
                )
            }

            // Inner swept track & active arc
            val arcR = outerR - 17.dp.toPx()
            val arcStroke = 6.dp.toPx()
            val topLeft = Offset(center.x - arcR, center.y - arcR)
            val arcSize = Size(arcR * 2f, arcR * 2f)

            drawArc(
                color = palette.border.copy(alpha = 0.45f),
                startAngle = -90f,
                sweepAngle = 360f,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(width = arcStroke, cap = StrokeCap.Round)
            )

            if (clamped > 0.002f) {
                drawArc(
                    color = accentColor,
                    startAngle = -90f,
                    sweepAngle = 360f * clamped,
                    useCenter = false,
                    topLeft = topLeft,
                    size = arcSize,
                    style = Stroke(width = arcStroke, cap = StrokeCap.Round)
                )
            }
        }
        content()
    }
}

/**
 * Renders the REAL installed Android app icon via PackageManager when installed on the device,
 * falling back cleanly to a curated brand-color monogram tile for catalog apps not installed.
 */
@Composable
fun AppIconBadge(
    packageName: String,
    modifier: Modifier = Modifier,
    size: Dp = 40.dp,
    /** The app's name for screen readers; null (the usual case) when its name is already shown next to it. */
    contentDescription: String? = null
) {
    val context = LocalContext.current
    val palette = LocalPopOutPalette.current
    val realIcon = remember(packageName) {
        PermissionsHelper.loadAppIconBitmap(context, packageName, sizePx = 96)
    }

    if (realIcon != null) {
        Image(
            bitmap = realIcon,
            contentDescription = contentDescription,
            modifier = modifier
                .size(size)
                .clip(RoundedCornerShape(11.dp))
        )
    } else {
        val cat = AppCatalog.find(packageName)
        val bg = cat?.let { Color(it.badgeColorHex) } ?: palette.surfaceElevated
        val monogram = cat?.monogram ?: AppCatalog.labelFor(packageName).take(2).uppercase()
        Box(
            modifier = modifier
                .size(size)
                .clip(RoundedCornerShape(11.dp))
                .background(bg)
                // The monogram ("GH", ">_") means nothing read aloud; say the app's name or nothing.
                .clearAndSetSemantics {
                    if (contentDescription != null) this.contentDescription = contentDescription
                },
            contentAlignment = Alignment.Center
        ) {
            Text(
                text = monogram,
                color = Color.White,
                fontSize = (size.value * 0.34f).sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1
            )
        }
    }
}

fun presetIconVector(iconKey: String): ImageVector = when (iconKey.lowercase()) {
    "code" -> Icons.Rounded.Code
    "work" -> Icons.Rounded.WorkOutline
    "study" -> Icons.Rounded.AutoStories
    "writing" -> Icons.Rounded.EditNote
    else -> Icons.Rounded.Bolt
}
