package io.github.adnanbkz.popout.ui

import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.DailyStat
import io.github.adnanbkz.popout.model.DayTask
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.ui.diary.DiaryScreen
import io.github.adnanbkz.popout.ui.kit.RetroTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.time.LocalDate

/** The diary on the screen, and deleting it. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class HistoryUiTest {

    @get:Rule
    val rule = createComposeRule()

    // Saturday.
    private val today = LocalDate.of(2026, 12, 12)

    private fun show(
        state: PersistedState = StateCodec.defaultState(),
        tasks: List<DayTask> = emptyList(),
        actions: AppActions = object : AppActions {}
    ) = rule.setContent {
        RetroTheme(AppThemeMode.OBSIDIAN, Lang.EN) { DiaryScreen(state, state.presets.first(), tasks, today, actions) }
    }

    private fun showWithDelete(onDelete: ((Boolean) -> Unit) -> Unit) = show(actions = object : AppActions {
        override fun deleteDiary(done: (Boolean) -> Unit) = onDelete(done)
    })

    private fun deleteButton() = rule.onNodeWithText("Delete my diary")
    private fun ask() = deleteButton().performScrollTo().performClick()
    private fun sayYes() = rule.onNode(hasText("Delete my diary") and hasClickAction() and hasAnyAncestor(isDialog())).performClick()

    @Test
    fun deletingTheDiaryAsksFirstAndKeepItKeepsIt() {
        var deleted = 0
        showWithDelete { done -> deleted++; done(true) }
        ask()
        rule.onNodeWithText("Delete your whole diary?").assertExists()
        rule.onNodeWithText("Keep it").performClick()
        assertEquals(0, deleted)

        ask()
        sayYes()
        assertEquals(1, deleted)
        rule.onNodeWithText("Your diary is deleted.").assertIsNotEnabled()
    }

    @Test
    fun itSaysDeletedOnlyOnceTheDiskHasIt() {
        var finish: ((Boolean) -> Unit)? = null
        showWithDelete { done -> finish = done }
        ask()
        sayYes()

        // Still writing: no "deleted" yet, and no second tap.
        rule.onNodeWithText("Your diary is deleted.").assertDoesNotExist()
        deleteButton().assertIsNotEnabled()

        finish!!(true)
        rule.onNodeWithText("Your diary is deleted.").assertIsNotEnabled()
    }

    @Test
    fun aFailedDeletionSaysSoAndCanBeTriedAgain() {
        var attempts = 0
        showWithDelete { done -> attempts++; done(attempts > 1) }
        ask()
        sayYes()

        rule.onNodeWithText("Your diary is deleted.").assertDoesNotExist()
        rule.onNodeWithText("I couldn’t delete it", substring = true).assertExists()

        deleteButton().performScrollTo().assertIsEnabled().performClick()
        sayYes()
        assertEquals(2, attempts)
        rule.onNodeWithText("I couldn’t delete it", substring = true).assertDoesNotExist()
        rule.onNodeWithText("Your diary is deleted.").assertIsNotEnabled()
    }

    @Test
    fun theDiaryTellsTheWeekAndHowLongItIsKept() {
        val stats = listOf(0L, 1L, 2L).associate { ago ->
            val key = today.minusDays(ago).toString()
            key to DailyStat(key, focusedSec = 1800, distractions = mapOf("YouTube" to 1))
        }
        val tasks = listOf(
            DayTask("a", "Read chapter 3", today.toString(), focusedMs = 1_800_000L, sessions = 1, workedOn = today.toString(), workedMs = 1_800_000L),
            DayTask("b", "Not started", today.toString()),
            // Its minutes are from another day.
            DayTask("c", "Worked on yesterday", "2026-12-11", focusedMs = 900_000L, sessions = 1, workedOn = "2026-12-11", workedMs = 900_000L)
        )
        val changed = mutableListOf<Preset>()
        val state = StateCodec.defaultState().copy(stats = stats)
        show(state, tasks, object : AppActions {
            override fun editProfile(id: String, change: (Preset) -> Preset) {
                changed += change(state.presets.first { it.id == id })
            }
        })
        rule.onNodeWithText("This week, 1\u00a0h\u00a030\u00a0min").assertExists()
        rule.onNodeWithText("3 days in a row").assertExists()
        rule.onNodeWithText("Read chapter 3").assertExists()
        rule.onNodeWithText("Not started").assertDoesNotExist()
        rule.onNodeWithText("Worked on yesterday").assertDoesNotExist()
        rule.onNodeWithText("3 times").performScrollTo().assertExists()
        // One tap teaches the profile what that app is.
        rule.onNodeWithContentDescription("YouTube goes with the task", substring = true).performScrollTo().performClick()
        assertTrue("com.google.android.youtube" in changed.single().allowApps)
        rule.onNodeWithText("keeps the last 90 days", substring = true).performScrollTo().assertExists()
    }
}
