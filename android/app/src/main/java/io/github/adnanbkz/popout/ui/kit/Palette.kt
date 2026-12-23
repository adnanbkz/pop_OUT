package io.github.adnanbkz.popout.ui.kit

import androidx.compose.ui.graphics.Color
import io.github.adnanbkz.popout.model.AppThemeMode

/** The colours of a theme, with the names and values of design/retro.css. */
data class Palette(
    /** Every outline. */
    val ink: Color,
    val text: Color,
    val muted: Color,
    val wall: Color,
    val card: Color,
    val raise: Color,
    val well: Color,
    val edge: Color,
    val brand: Color,
    val brandLip: Color,
    val brandUp: Color,
    val onBrand: Color,
    val ok: Color,
    val okLip: Color,
    val warn: Color,
    val bad: Color,
    val badLip: Color,
    val cool: Color,
    /** Green and red for icons and words on a card. */
    val okInk: Color,
    val badInk: Color,
    val rim: Color,
    val bar: Color,
    val onBar: Color,
    val onBarSoft: Color,
    val focus: Color,
    val shade: Color,
    /** The place where the pet lives in this theme (pets/atlas/place-<name>.png). */
    val place: String,
    val dark: Boolean = false
) {
    /** The words on a green, a red and a yellow surface: the same in every theme. */
    val onOk get() = Color(0xFF1F2D1F)
    val onBad get() = Color(0xFF3A1017)
    val onWarn get() = Color(0xFF3B2430)

    companion object {
        /** AUTO is the study by day and the attic by night. */
        fun of(theme: AppThemeMode, systemDark: Boolean): Palette = when (theme) {
            AppThemeMode.AUTO -> if (systemDark) obsidian else paper
            AppThemeMode.PAPER -> paper
            AppThemeMode.OBSIDIAN -> obsidian
            AppThemeMode.FOREST -> forest
            AppThemeMode.SAKURA -> sakura
            AppThemeMode.BUTTER -> butter
            AppThemeMode.MATCHA -> matcha
        }

        private val paper = Palette(
            ink = Color(0xFF4A2A3F), text = Color(0xFF43263A), muted = Color(0xFF77505F),
            wall = Color(0xFFBFE3D4), card = Color(0xFFFFF6E3), raise = Color(0xFFFFF6E3), well = Color(0xFFFBE5C8), edge = Color(0xFFDCB491),
            brand = Color(0xFFFF9474), brandLip = Color(0xFFD9604A), brandUp = Color(0xFFFFC0A4), onBrand = Color(0xFF43263A),
            ok = Color(0xFF86C971), okLip = Color(0xFF56A05F), warn = Color(0xFFFFD566), bad = Color(0xFFF58070), badLip = Color(0xFFCB4C48), cool = Color(0xFF94BDF2),
            okInk = Color(0xFF47834E), badInk = Color(0xFFCB4C48), rim = Color(0xFF4A2A3F),
            bar = Color(0xFF4A2A3F), onBar = Color(0xFFFFF1DC), onBarSoft = Color(0xFFD9B8BD), focus = Color(0xFF2F6FD0),
            shade = Color(74, 42, 63, 56), place = "paper"
        )
        private val obsidian = Palette(
            ink = Color(0xFF150D26), text = Color(0xFFF6ECFF), muted = Color(0xFFC5B5E2),
            wall = Color(0xFF3D2F66), card = Color(0xFF2F2355), raise = Color(0xFF4A3A80), well = Color(0xFF21183F), edge = Color(0xFF57447F),
            brand = Color(0xFFFF9D7C), brandLip = Color(0xFFC75D55), brandUp = Color(0xFFFFC6AE), onBrand = Color(0xFF2B1434),
            ok = Color(0xFF83D08C), okLip = Color(0xFF4B9469), warn = Color(0xFFFFD06B), bad = Color(0xFFFF8D7F), badLip = Color(0xFFBB4D57), cool = Color(0xFF8FA2FF),
            okInk = Color(0xFF83D08C), badInk = Color(0xFFFF8D7F), rim = Color(0xFF9C89D0),
            bar = Color(0xFF150D26), onBar = Color(0xFFF6ECFF), onBarSoft = Color(0xFFB7A5D8), focus = Color(0xFFFFD06B),
            shade = Color(10, 5, 24, 115), place = "obsidian", dark = true
        )
        private val forest = Palette(
            ink = Color(0xFF24463A), text = Color(0xFF1F3D33), muted = Color(0xFF4C6D5D),
            wall = Color(0xFFB9E4D6), card = Color(0xFFFAFBE9), raise = Color(0xFFFAFBE9), well = Color(0xFFE0EFCB), edge = Color(0xFFA9C78F),
            brand = Color(0xFF94D272), brandLip = Color(0xFF559D50), brandUp = Color(0xFFC4EC9F), onBrand = Color(0xFF1F3D33),
            ok = Color(0xFF94D272), okLip = Color(0xFF559D50), warn = Color(0xFFFFDC72), bad = Color(0xFFF7877A), badLip = Color(0xFFC4524D), cool = Color(0xFFA0BDF0),
            okInk = Color(0xFF478443), badInk = Color(0xFFC4524D), rim = Color(0xFF24463A),
            bar = Color(0xFF24463A), onBar = Color(0xFFF4FBE6), onBarSoft = Color(0xFFB3D1BD), focus = Color(0xFFA3432F),
            shade = Color(36, 70, 58, 61), place = "forest"
        )
        private val sakura = Palette(
            ink = Color(0xFF6B2F4E), text = Color(0xFF5A2742), muted = Color(0xFF87506B),
            wall = Color(0xFFCFE6F7), card = Color(0xFFFFF7F8), raise = Color(0xFFFFF7F8), well = Color(0xFFFFE1EA), edge = Color(0xFFF0AEC4),
            brand = Color(0xFFFF9FBD), brandLip = Color(0xFFD95F8A), brandUp = Color(0xFFFFCFDD), onBrand = Color(0xFF5A2742),
            ok = Color(0xFFA0D284), okLip = Color(0xFF6AA75E), warn = Color(0xFFFFE08A), bad = Color(0xFFF7867F), badLip = Color(0xFFC94F57), cool = Color(0xFFA4BDF0),
            okInk = Color(0xFF538249), badInk = Color(0xFFC94F57), rim = Color(0xFF6B2F4E),
            bar = Color(0xFF6B2F4E), onBar = Color(0xFFFFF1F5), onBarSoft = Color(0xFFE9B7CB), focus = Color(0xFF2F6FD0),
            shade = Color(107, 47, 78, 51), place = "sakura"
        )
        private val butter = Palette(
            ink = Color(0xFF6A3524), text = Color(0xFF5A2D20), muted = Color(0xFF855340),
            wall = Color(0xFFFFE7A3), card = Color(0xFFFFFAEC), raise = Color(0xFFFFFAEC), well = Color(0xFFFFEDBD), edge = Color(0xFFE8BD77),
            brand = Color(0xFFFFC34A), brandLip = Color(0xFFD98A2B), brandUp = Color(0xFFFFE291), onBrand = Color(0xFF5A2D20),
            ok = Color(0xFF9CCB74), okLip = Color(0xFF669F55), warn = Color(0xFFFFC94D), bad = Color(0xFFF58468), badLip = Color(0xFFC4503F), cool = Color(0xFF8FC8D8),
            okInk = Color(0xFF568647), badInk = Color(0xFFC4503F), rim = Color(0xFF6A3524),
            bar = Color(0xFF6A3524), onBar = Color(0xFFFFF3D6), onBarSoft = Color(0xFFE5BD9C), focus = Color(0xFF1F6D86),
            shade = Color(106, 53, 36, 56), place = "butter"
        )
        private val matcha = Palette(
            ink = Color(0xFF3B4A2C), text = Color(0xFF334126), muted = Color(0xFF5D6B48),
            wall = Color(0xFFE3ECC8), card = Color(0xFFFDFCF0), raise = Color(0xFFFDFCF0), well = Color(0xFFEBF0D4), edge = Color(0xFFBCCB97),
            brand = Color(0xFFA6CB74), brandLip = Color(0xFF6B9449), brandUp = Color(0xFFCFE5A6), onBrand = Color(0xFF2F3D22),
            ok = Color(0xFFA6CB74), okLip = Color(0xFF6B9449), warn = Color(0xFFF3CF70), bad = Color(0xFFEC8B76), badLip = Color(0xFFB95543), cool = Color(0xFF93BDB6),
            okInk = Color(0xFF608542), badInk = Color(0xFFB95543), rim = Color(0xFF3B4A2C),
            bar = Color(0xFF3B4A2C), onBar = Color(0xFFF7F9E8), onBarSoft = Color(0xFFC3CFA9), focus = Color(0xFFA3432F),
            shade = Color(59, 74, 44, 51), place = "matcha"
        )
    }
}
