package io.github.adnanbkz.popout.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.isUnspecified
import io.github.adnanbkz.popout.core.Diary
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.ui.diary.WeekJars
import io.github.adnanbkz.popout.ui.kit.Letters
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.RetroTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.time.DayOfWeek
import java.time.LocalDate

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class RtlLayoutTest {

    @get:Rule
    val rule = createComposeRule()

    // Sunday 14 June: the last day of a week that starts on Monday.
    private val today = LocalDate.of(2026, 6, 14)
    private val week = Diary.weekOf(
        mapOf(today.toString() to DailyStat(today.toString(), focusedSec = 1500)),
        today, weeksAgo = 0, firstDay = DayOfWeek.MONDAY
    )

    private fun showWeek(lang: Lang) {
        rule.setContent { RetroTheme(AppThemeMode.OBSIDIAN, lang) { WeekJars(week) } }
    }

    private fun left(jar: Int) = rule.onNodeWithTag("jar_$jar").getUnclippedBoundsInRoot().left

    @Test
    fun inArabicTheWeekRunsFromRightToLeft() {
        showWeek(Lang.AR)
        for (day in 0 until 6) assertTrue("day $day", left(day + 1) < left(day))
    }

    @Test
    fun inEnglishTheWeekRunsFromLeftToRight() {
        showWeek(Lang.EN)
        for (day in 0 until 6) assertTrue("day $day", left(day + 1) > left(day))
    }

    @Test
    fun eachDayIsReadAloudWithItsNameAndItsTime() {
        showWeek(Lang.EN)
        rule.onNodeWithTag("jar_6").assertContentDescriptionEquals("Sunday: 25 min")
        rule.onNodeWithTag("jar_5").assertContentDescriptionEquals("Saturday: 0 min")
    }

    @Test
    fun arabicAndChineseUseLettersOfThePhoneAndTheOthersThePixelFont() {
        // The pixel fonts have no letters for them, and spacing them out pulls joined letters apart.
        val styles = mutableMapOf<Lang, Letters>()
        rule.setContent {
            Column { Lang.entries.forEach { lang -> RetroTheme(AppThemeMode.PAPER, lang) { styles[lang] = Retro.letters } } }
        }
        rule.waitForIdle()
        for (lang in Lang.entries) {
            val letters = styles.getValue(lang)
            for (style in listOf(letters.body, letters.button, letters.title, letters.heading, letters.field, letters.label)) {
                assertEquals(lang.code, lang.latinScript, style.fontFamily != null)
                assertTrue(lang.code, style.letterSpacing.isUnspecified)
            }
        }
    }
}
