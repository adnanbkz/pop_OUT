package io.github.adnanbkz.popout.ui

import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.ui.screens.InsightsScreen
import io.github.adnanbkz.popout.ui.screens.SettingsScreen
import io.github.adnanbkz.popout.ui.theme.PopOutTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.time.LocalDate

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class HistoryUiTest {

    @get:Rule
    val rule = createComposeRule()

    private fun showSettings(onDelete: () -> Unit) {
        rule.setContent {
            PopOutTheme(themeMode = AppThemeMode.OBSIDIAN, lang = Lang.EN) {
                SettingsScreen(
                    state = StateCodec.defaultState(),
                    permissions = PermissionSnapshot(false, false, false, false),
                    onSetLanguage = {},
                    onSetTheme = {},
                    onUpdateSettings = {},
                    onRequestOverlayPermission = {},
                    onRequestUsagePermission = {},
                    onRequestNotificationPermission = {},
                    onRequestVpnPermission = {},
                    onEmergencyRestore = {},
                    onDeleteHistory = onDelete
                )
            }
        }
    }

    @Test
    fun deletingHistoryAsksFirstAndCancelKeepsIt() {
        var deleted = 0
        showSettings { deleted++ }
        rule.onNodeWithText("Delete focus history").performScrollTo().performClick()
        rule.onNodeWithText("Delete focus history?").assertExists()
        rule.onNodeWithText("Cancel").performClick()
        assertEquals(0, deleted)

        rule.onNodeWithText("Delete focus history").performScrollTo().performClick()
        rule.onNodeWithText("Delete").performClick()
        assertEquals(1, deleted)
        rule.onNodeWithText("Focus history deleted").assertIsNotEnabled()
    }

    @Test
    fun insightsSummariseTheWeekAndSayHowLongHistoryIsKept() {
        val today = LocalDate.of(2026, 12, 12)
        val stats = listOf(0L, 1L, 3L).associate { ago ->
            val key = today.minusDays(ago).toString()
            key to DailyStat(dateKey = key, focusedSec = 1800)
        }
        rule.setContent {
            PopOutTheme(themeMode = AppThemeMode.OBSIDIAN, lang = Lang.EN) {
                InsightsScreen(FocusEngine.computeInsights(stats, today))
            }
        }
        rule.onNodeWithText("3 of 7").assertExists()
        rule.onNodeWithText("Dec 12, 2026").assertExists()
        rule.onNodeWithContentDescription("Last 7 days: 1h 30min of focus on 3 of 7 days", substring = true).assertExists()
        rule.onNodeWithText("keeps the last 90 days", substring = true).performScrollTo().assertExists()
    }
}
