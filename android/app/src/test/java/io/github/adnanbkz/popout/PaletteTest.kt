package io.github.adnanbkz.popout

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.ui.kit.Palette
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Text must reach WCAG AA (4.5:1), and big text, icons and outlines 3:1, in every place. The same
 * pairs as windows/tests/contrast.test.ts, and the same colours: design/retro.css is the source.
 */
class PaletteTest {

    private val themes = AppThemeMode.entries.filter { it != AppThemeMode.AUTO }

    private fun ratio(a: Color, b: Color): Float {
        val (hi, lo) = listOf(a.luminance(), b.luminance()).sortedDescending()
        return (hi + 0.05f) / (lo + 0.05f)
    }

    private fun check(least: Float, theme: AppThemeMode, name: String, ink: Color, on: List<Color>) {
        on.forEachIndexed { i, back -> assertTrue("$theme: $name on #$i is ${ratio(ink, back)}", ratio(ink, back) >= least) }
    }

    @Test
    fun textCanBeReadInEveryPlace() {
        for (theme in themes) with(Palette.of(theme, systemDark = false)) {
            check(4.5f, theme, "text", text, listOf(card, raise, well, wall))
            check(4.5f, theme, "muted", muted, listOf(card, raise, well))
            check(4.5f, theme, "on brand", onBrand, listOf(brand, brandUp))
            check(4.5f, theme, "on the bar", onBar, listOf(bar, ink))
            check(4.5f, theme, "soft on the bar", onBarSoft, listOf(bar))
            check(4.5f, theme, "brand on the bar", brand, listOf(bar))
            check(4.5f, theme, "on green", onOk, listOf(ok))
            check(4.5f, theme, "on red", onBad, listOf(bad))
            check(4.5f, theme, "on yellow", onWarn, listOf(warn))
        }
    }

    @Test
    fun bigNumbersIconsAndOutlinesCanBeSeenInEveryPlace() {
        for (theme in themes) with(Palette.of(theme, systemDark = false)) {
            check(3f, theme, "the clock", warn, listOf(ink, bar))
            check(3f, theme, "green icon", okInk, listOf(card, well))
            check(3f, theme, "red icon", badInk, listOf(card, well))
            check(3f, theme, "focus", focus, listOf(card, well, wall))
            check(3f, theme, "rim", rim, listOf(card, well, wall))
            check(3f, theme, "time done", ok, listOf(ink))
        }
    }

    @Test
    fun theAutomaticPlaceFollowsThePhone() {
        assertEquals(Palette.of(AppThemeMode.PAPER, true), Palette.of(AppThemeMode.AUTO, systemDark = false))
        assertEquals(Palette.of(AppThemeMode.OBSIDIAN, false), Palette.of(AppThemeMode.AUTO, systemDark = true))
        assertEquals(listOf(AppThemeMode.OBSIDIAN), themes.filter { Palette.of(it, false).dark })
    }

    @Test
    fun theColoursAreThoseOfTheSharedDesign() {
        val css = File("../../design/retro.css").readText()
        for (theme in themes) {
            val name = theme.name.lowercase()
            val body = Regex("""\[data-theme="$name"]\s*\{([^}]*)}""").find(css)!!.groupValues[1]
            fun colour(variable: String): Color {
                val hex = Regex("""--$variable:\s*#([0-9a-fA-F]{6})""").find(body)?.groupValues?.get(1)
                return Color(0xFF000000 or requireNotNull(hex) { "$name has no --$variable" }.toLong(16))
            }
            with(Palette.of(theme, systemDark = false)) {
                val ours = mapOf(
                    "ink" to ink, "text" to text, "muted" to muted, "wall" to wall, "card" to card, "raise" to raise,
                    "well" to well, "edge" to edge, "brand" to brand, "brand-lip" to brandLip, "brand-up" to brandUp,
                    "on-brand" to onBrand, "ok" to ok, "warn" to warn, "bad" to bad, "ok-ink" to okInk, "bad-ink" to badInk,
                    "rim" to rim, "bar" to bar, "on-bar" to onBar, "on-bar-soft" to onBarSoft, "focus" to focus
                )
                for ((variable, colour) in ours) assertEquals("$name --$variable", colour(variable), colour)
                assertEquals(name, place)
            }
        }
    }
}
