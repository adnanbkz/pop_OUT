package io.github.adnanbkz.popout.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.Lang

@Immutable
data class PopOutPalette(
    val isDark: Boolean,
    val bg: Color,
    val surface: Color,
    val surfaceElevated: Color,
    val border: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val accent: Color,
    val onAccent: Color,
    val accentContainer: Color,
    val danger: Color,
    val warning: Color
)

private val ObsidianPalette = PopOutPalette(
    isDark = true,
    bg = Color(0xFF090C11),
    surface = Color(0xFF11161F),
    surfaceElevated = Color(0xFF18202C),
    border = Color(0xFF232D3D),
    textPrimary = Color(0xFFF3F6FA),
    textSecondary = Color(0xFFA0AEC0),
    textMuted = Color(0xFF6B788A),
    accent = Color(0xFF22C58B),
    onAccent = Color(0xFF041710),
    accentContainer = Color(0xFF123328),
    danger = Color(0xFFF45B69),
    warning = Color(0xFFF5A623)
)

private val PaperPalette = PopOutPalette(
    isDark = false,
    bg = Color(0xFFF6F5F0),
    surface = Color(0xFFFFFFFF),
    surfaceElevated = Color(0xFFEFEDE6),
    border = Color(0xFFE3DFD4),
    textPrimary = Color(0xFF17191C),
    textSecondary = Color(0xFF5A5E66),
    textMuted = Color(0xFF8A8E96),
    accent = Color(0xFF0F8F63),
    onAccent = Color(0xFFFFFFFF),
    accentContainer = Color(0xFFDFF4EC),
    danger = Color(0xFFD93B49),
    warning = Color(0xFFD9820B)
)

private val ForestPalette = PopOutPalette(
    isDark = true,
    bg = Color(0xFF08120D),
    surface = Color(0xFF101F17),
    surfaceElevated = Color(0xFF172C21),
    border = Color(0xFF223D2F),
    textPrimary = Color(0xFFEEF7F1),
    textSecondary = Color(0xFF9BB8A6),
    textMuted = Color(0xFF658270),
    accent = Color(0xFF4ADE80),
    onAccent = Color(0xFF051A0D),
    accentContainer = Color(0xFF163824),
    danger = Color(0xFFF4606D),
    warning = Color(0xFFF5B041)
)

private val SakuraPalette = PopOutPalette(
    isDark = false,
    bg = Color(0xFFFDF6F8),
    surface = Color(0xFFFFFFFF),
    surfaceElevated = Color(0xFFF8EAEF),
    border = Color(0xFFEFD9E0),
    textPrimary = Color(0xFF24161B),
    textSecondary = Color(0xFF6D545E),
    textMuted = Color(0xFF9C838C),
    accent = Color(0xFFD9466E),
    onAccent = Color(0xFFFFFFFF),
    accentContainer = Color(0xFFFCE4EC),
    danger = Color(0xFFC93047),
    warning = Color(0xFFD97706)
)

val LocalPopOutPalette = staticCompositionLocalOf { ObsidianPalette }
val LocalLang = staticCompositionLocalOf { Lang.EN }
/** True when the pet should keep still (the "Calm pet" setting, or Android's animations off). */
val LocalReducedMotion = compositionLocalOf { false }

fun paletteFor(mode: AppThemeMode, systemDark: Boolean): PopOutPalette = when (mode) {
    AppThemeMode.AUTO -> if (systemDark) ObsidianPalette else PaperPalette
    AppThemeMode.OBSIDIAN -> ObsidianPalette
    AppThemeMode.PAPER -> PaperPalette
    AppThemeMode.FOREST -> ForestPalette
    AppThemeMode.SAKURA -> SakuraPalette
}

// Strict shape lock: inputs 12dp, cards 16dp, hero containers 20dp
private val PopOutShapes = Shapes(
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(20.dp)
)

private val PopOutTypography = Typography(
    displayLarge = TextStyle(
        fontSize = 44.sp,
        lineHeight = 50.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = (-1.0).sp
    ),
    headlineMedium = TextStyle(
        fontSize = 24.sp,
        lineHeight = 30.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = (-0.4).sp
    ),
    titleLarge = TextStyle(
        fontSize = 19.sp,
        lineHeight = 24.sp,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = (-0.2).sp
    ),
    titleMedium = TextStyle(
        fontSize = 15.sp,
        lineHeight = 20.sp,
        fontWeight = FontWeight.SemiBold
    ),
    bodyMedium = TextStyle(
        fontSize = 14.sp,
        lineHeight = 20.sp,
        fontWeight = FontWeight.Normal
    ),
    labelLarge = TextStyle(
        fontSize = 13.sp,
        lineHeight = 18.sp,
        fontWeight = FontWeight.SemiBold
    ),
    labelMedium = TextStyle(
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontWeight = FontWeight.Medium
    ),
    labelSmall = TextStyle(
        fontSize = 11.sp,
        lineHeight = 14.sp,
        fontWeight = FontWeight.Medium
    )
)

/**
 * The tight negative letter spacing suits Latin headlines but pulls Arabic letters apart and
 * crowds Chinese characters, so those languages get normal spacing.
 */
internal fun typographyFor(lang: Lang): Typography {
    if (lang.latinScript) return PopOutTypography
    fun TextStyle.natural() = copy(letterSpacing = 0.sp)
    return PopOutTypography.copy(
        displayLarge = PopOutTypography.displayLarge.natural(),
        headlineMedium = PopOutTypography.headlineMedium.natural(),
        titleLarge = PopOutTypography.titleLarge.natural()
    )
}

@Composable
fun PopOutTheme(
    themeMode: AppThemeMode,
    lang: Lang,
    reduceMotion: Boolean = false,
    content: @Composable () -> Unit
) {
    val systemDark = isSystemInDarkTheme()
    val palette = paletteFor(themeMode, systemDark)

    val colorScheme = if (palette.isDark) {
        darkColorScheme(
            primary = palette.accent,
            onPrimary = palette.onAccent,
            primaryContainer = palette.accentContainer,
            onPrimaryContainer = palette.accent,
            background = palette.bg,
            onBackground = palette.textPrimary,
            surface = palette.surface,
            onSurface = palette.textPrimary,
            surfaceVariant = palette.surfaceElevated,
            onSurfaceVariant = palette.textSecondary,
            outline = palette.border,
            error = palette.danger
        )
    } else {
        lightColorScheme(
            primary = palette.accent,
            onPrimary = palette.onAccent,
            primaryContainer = palette.accentContainer,
            onPrimaryContainer = palette.accent,
            background = palette.bg,
            onBackground = palette.textPrimary,
            surface = palette.surface,
            onSurface = palette.textPrimary,
            surfaceVariant = palette.surfaceElevated,
            onSurfaceVariant = palette.textSecondary,
            outline = palette.border,
            error = palette.danger
        )
    }

    val layoutDir = if (lang.isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr

    CompositionLocalProvider(
        LocalPopOutPalette provides palette,
        LocalLang provides lang,
        LocalReducedMotion provides reduceMotion,
        LocalLayoutDirection provides layoutDir
    ) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = typographyFor(lang),
            shapes = PopOutShapes,
            content = content
        )
    }
}

@Composable
fun tr(key: String): String = I18n.t(LocalLang.current, key)
