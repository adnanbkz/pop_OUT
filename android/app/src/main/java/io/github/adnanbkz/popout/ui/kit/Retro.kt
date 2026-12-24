package io.github.adnanbkz.popout.ui.kit

import android.content.Context
import android.database.ContentObserver
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.Lang
import kotlin.math.roundToInt

/** The letters, at sizes where their squares are even (see [PixelFont]). */
@Immutable
data class Letters(
    val body: TextStyle,
    val button: TextStyle,
    /** Titles, from a screen's name down to a card's. */
    val title: TextStyle,
    val heading: TextStyle,
    /** What is written in a big field. */
    val field: TextStyle,
    val label: TextStyle,
    val number: TextStyle,
    val bigNumber: TextStyle
)

@Immutable
private data class Look(val palette: Palette, val letters: Letters, val lang: Lang, val still: Boolean)

private val LocalLook = staticCompositionLocalOf<Look> { error("No RetroTheme") }

/** The colour of words and icons where we are: on a card, on a button, on the dark bar. */
val LocalInk = compositionLocalOf<Color> { error("No RetroTheme") }

/** The look of the app, for whoever draws something. */
object Retro {
    val palette: Palette
        @Composable @ReadOnlyComposable get() = LocalLook.current.palette
    val letters: Letters
        @Composable @ReadOnlyComposable get() = LocalLook.current.letters
    val lang: Lang
        @Composable @ReadOnlyComposable get() = LocalLook.current.lang

    /** Animations are off, in the phone or in pop_OUT. */
    val still: Boolean
        @Composable @ReadOnlyComposable get() = LocalLook.current.still
}

/** The side in pixels of one of the app's squares when it should take [dp]: always a whole number. */
fun Density.square(dp: Float = 3f): Int = (dp * density).roundToInt().coerceAtLeast(1)

fun Density.squares(count: Int, dp: Float = 3f): Dp = (count * square(dp)).toDp()

@Composable
fun RetroTheme(theme: AppThemeMode, lang: Lang, still: Boolean = false, content: @Composable () -> Unit) {
    val palette = Palette.of(theme, isSystemInDarkTheme())
    val density = LocalDensity.current
    val letters = remember(lang, density.density, density.fontScale) { lettersFor(lang, density) }
    CompositionLocalProvider(
        LocalLook provides Look(palette, letters, lang, still),
        LocalInk provides palette.text,
        LocalLastTap provides remember { LastTap() },
        // The app reads in its own language, whatever the phone's is.
        LocalLayoutDirection provides if (lang.isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr,
        content = content
    )
}

/** A text of the app in its language, with the {holes} filled. */
@Composable
@ReadOnlyComposable
fun tr(key: String, vararg vars: Pair<String, Any>): String = I18n.t(Retro.lang, key, *vars)

private val body = FontFamily(Font(PixelFont.BODY.res))
private val title = FontFamily(Font(PixelFont.TITLE.res))
private val digits = FontFamily(Font(PixelFont.DIGITS.res))

private fun lettersFor(lang: Lang, density: Density): Letters {
    fun pixel(font: PixelFont, family: FontFamily, sp: Float, line: Float): TextStyle = with(density) {
        val px = font.evenPx(sp.sp.toPx())
        // Lines are a whole number of pixels apart too, or some rows of letters would blur. Told as a
        // part of the letters, not in sp: Android enlarges big sp less than small ones, which at 200 %
        // left the lines twice as far apart as they should be.
        TextStyle(fontFamily = family, fontSize = px.toSp(), lineHeight = ((px * line).roundToInt() / px).em)
    }
    val number = pixel(PixelFont.DIGITS, digits, 40f, 1f)
    val bigNumber = pixel(PixelFont.DIGITS, digits, 60f, 1f)
    if (lang.latinScript) {
        return Letters(
            body = pixel(PixelFont.BODY, body, 20f, 1.2f),
            button = pixel(PixelFont.BODY, body, 22f, 1.1f),
            title = pixel(PixelFont.TITLE, title, 30f, 1.05f),
            // The font of the digits has smaller squares, so there is a size between title and body.
            heading = pixel(PixelFont.DIGITS, digits, 26f, 1.05f),
            field = pixel(PixelFont.TITLE, title, 24f, 1.1f),
            label = pixel(PixelFont.BODY, body, 18f, 1.1f),
            number = number,
            bigNumber = bigNumber
        )
    }
    // The pixel fonts have no Chinese or Arabic letters: those use the phone's own, a bit smaller
    // because they fill more of the line.
    fun phone(sp: Float, weight: FontWeight, line: Float = 1.35f) =
        TextStyle(fontSize = sp.sp, lineHeight = line.em, fontWeight = weight)
    return Letters(
        body = phone(16f, FontWeight.Medium),
        button = phone(17f, FontWeight.Bold),
        title = phone(24f, FontWeight.Bold),
        heading = phone(20f, FontWeight.Bold),
        field = phone(18f, FontWeight.Bold),
        label = phone(14f, FontWeight.Medium),
        number = number,
        bigNumber = bigNumber
    )
}

/** Whether pets must keep still: the person asked for it, or the phone has animations off. */
object Motion {

    fun isStill(animatorScale: Float, stillPet: Boolean): Boolean = stillPet || animatorScale == 0f

    fun animatorScale(context: Context): Float =
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
}

/** Follows the phone's setting while the screen is open; Android says when it changes. */
@Composable
fun rememberStill(stillPet: Boolean): Boolean {
    val context = LocalContext.current.applicationContext
    var scale by remember { mutableStateOf(Motion.animatorScale(context)) }
    DisposableEffect(context) {
        val observer = object : ContentObserver(Handler(Looper.getMainLooper())) {
            override fun onChange(selfChange: Boolean) {
                scale = Motion.animatorScale(context)
            }
        }
        val setting = Settings.Global.getUriFor(Settings.Global.ANIMATOR_DURATION_SCALE)
        context.contentResolver.registerContentObserver(setting, false, observer)
        onDispose { context.contentResolver.unregisterContentObserver(observer) }
    }
    return Motion.isStill(scale, stillPet)
}
