package io.github.adnanbkz.popout.ui

import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.sp
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.ui.screens.WeekChart
import io.github.adnanbkz.popout.ui.theme.PopOutTheme
import io.github.adnanbkz.popout.ui.theme.typographyFor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.time.LocalDate

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class RtlLayoutTest {

    @get:Rule
    val rule = createComposeRule()

    private val today = LocalDate.of(2026, 6, 14)
    private val insights = FocusEngine.computeInsights(
        mapOf(today.toString() to DailyStat(today.toString(), focusedSec = 1500)),
        today
    )

    private fun showChart(lang: Lang) {
        rule.setContent {
            PopOutTheme(themeMode = AppThemeMode.OBSIDIAN, lang = lang) {
                WeekChart(bars = insights.bars, lang = lang)
            }
        }
    }

    @Test
    fun inArabicTodaysBarIsLeftmostWithItsOwnLabel() {
        showChart(Lang.AR)
        val today = rule.onNodeWithTag("chart_day_6").getUnclippedBoundsInRoot()
        val sixDaysAgo = rule.onNodeWithTag("chart_day_0").getUnclippedBoundsInRoot()
        // Right-to-left: today (the last day) is on the left, the oldest day on the right.
        assertTrue(today.left < sixDaysAgo.left)
    }

    @Test
    fun inEnglishTodaysBarIsRightmost() {
        showChart(Lang.EN)
        val today = rule.onNodeWithTag("chart_day_6").getUnclippedBoundsInRoot()
        val sixDaysAgo = rule.onNodeWithTag("chart_day_0").getUnclippedBoundsInRoot()
        assertTrue(today.left > sixDaysAgo.left)
    }

    @Test
    fun eachDayIsReadAloudWithItsDayAndFocusTime() {
        showChart(Lang.EN)
        rule.onNodeWithTag("chart_day_6").assertContentDescriptionEquals("Sunday, Today: 25min of focus")
        rule.onNodeWithTag("chart_day_5").assertContentDescriptionEquals("Saturday: 0min of focus")
    }

    @Test
    fun arabicAndChineseHeadlinesUseNaturalLetterSpacing() {
        // Negative tracking pulls joined Arabic letters apart.
        assertEquals(0f, typographyFor(Lang.AR).headlineMedium.letterSpacing.value)
        assertEquals(0f, typographyFor(Lang.ZH).displayLarge.letterSpacing.value)
        assertTrue(typographyFor(Lang.EN).headlineMedium.letterSpacing.value < 0f)
        assertEquals(0.sp.value, typographyFor(Lang.AR).titleLarge.letterSpacing.value)
    }
}
