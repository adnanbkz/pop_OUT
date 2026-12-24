package io.github.adnanbkz.popout.ui

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertWidthIsAtLeast
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.pets.PetBook
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.Settings
import io.github.adnanbkz.popout.model.ShieldRuntimeStatus
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.ui.kit.RetroTheme
import io.github.adnanbkz.popout.ui.profiles.ProfilesScreen
import io.github.adnanbkz.popout.ui.settings.SettingsScreen
import io.github.adnanbkz.popout.ui.today.TodayScreen
import java.io.File
import java.time.LocalDate
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** What TalkBack and Switch Access users get: selected states, real names, 48dp targets. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AccessibilityTest {

    @get:Rule
    val rule = createComposeRule()

    private val state: PersistedState = StateCodec.defaultState().copy(activePresetId = "code")
    private val preset = state.presets.first { it.id == "code" }
    private val noPermissions = PermissionSnapshot(overlay = false, usageStats = false, notifications = false, vpnAllowed = false)
    private val mofle = PetBook.parse(File("../../pets/atlas/pets.json").readText()).first

    private fun showToday() = rule.setContent {
        RetroTheme(AppThemeMode.OBSIDIAN, Lang.EN) {
            TodayScreen(
                state, FocusSession(), message = null, pet = mofle, tasks = emptyList(), today = LocalDate.of(2026, 12, 23),
                permissions = noPermissions, shield = ShieldRuntimeStatus(), actions = object : AppActions {}
            )
        }
    }

    private fun showSettings(settings: Settings = state.settings, actions: AppActions = object : AppActions {}) = rule.setContent {
        RetroTheme(AppThemeMode.OBSIDIAN, Lang.EN) { SettingsScreen(settings, noPermissions, ShieldRuntimeStatus(), actions) }
    }

    private fun showProfiles(actions: AppActions = object : AppActions {}) = rule.setContent {
        RetroTheme(AppThemeMode.OBSIDIAN, Lang.EN) { ProfilesScreen(state, preset, canDelete = false, noPermissions, actions) }
    }

    private fun hasClickLabel(label: String) = SemanticsMatcher("click label is $label") {
        it.config.getOrNull(SemanticsActions.OnClick)?.label == label
    }

    @Test
    fun todaySaysWhichProfileIsChosen() {
        showToday()
        rule.onNodeWithText("Code").performScrollTo().assertIsSelected()
        rule.onNodeWithText("Work").assertIsNotSelected()
    }

    @Test
    fun todayTargetsAreAtLeast48dpAndThePetHasAName() {
        showToday()
        for (name in listOf("Fewer minutes", "More minutes")) {
            rule.onNodeWithContentDescription(name).assertHeightIsAtLeast(48.dp).assertWidthIsAtLeast(48.dp).assertHasClickAction()
        }
        rule.onNodeWithContentDescription("Minutes").assertExists()
        rule.onNodeWithText("Start").assertHeightIsAtLeast(48.dp).assertHasClickAction()
        rule.onNodeWithContentDescription("Mofle", substring = true).assertHasClickAction().assert(hasClickLabel("Pet it"))
    }

    @Test
    fun profileListsNameTheirAddAndRemoveButtons() {
        showProfiles()
        // Two lists on the screen: each button says which one it is about.
        rule.onNodeWithContentDescription("Goes with the task: Add an app").performScrollTo()
            .assertHasClickAction().assertHeightIsAtLeast(48.dp)
        // None of the apps of the profile is on this phone: they wait behind one button.
        rule.onAllNodesWithText("Not on this phone: 5")[0].performScrollTo().performClick()
        rule.onNodeWithContentDescription("Remove GitHub").performScrollTo()
            .assertHasClickAction().assertHeightIsAtLeast(48.dp).assertWidthIsAtLeast(48.dp)
        rule.onNodeWithText("New profile").performScrollTo().assertHeightIsAtLeast(48.dp).assertHasClickAction()
    }

    @Test
    fun settingsSayWhatIsChosenAndOnOrOff() {
        showSettings()
        rule.onNodeWithText("Normal").performScrollTo().assertIsSelected()
        rule.onNodeWithText("Firm").assertIsNotSelected()
        rule.onNodeWithText("Medium").performScrollTo().assertIsSelected()
        rule.onNodeWithText("Français").performScrollTo().assertIsNotSelected()
        rule.onNodeWithText("Keep it still").performScrollTo().assertIsOff().assertHeightIsAtLeast(48.dp)
        rule.onNodeWithText("Let it come out during a session").performScrollTo().assertIsOn()
    }

    @Test
    fun theWholeRowOfASwitchCanBePressed() {
        var settings = state.settings
        showSettings(actions = object : AppActions {
            override fun change(change: (Settings) -> Settings) {
                settings = change(settings)
            }
        })
        rule.onNodeWithText("Keep it still").performScrollTo().performClick()
        assertTrue(settings.calmPet)
    }

    @Test
    fun aMissingPermissionSaysWhichOneItsButtonIsFor() {
        showSettings()
        rule.onNodeWithContentDescription("Allow: See which app is open").performScrollTo()
            .assertHasClickAction().assertHeightIsAtLeast(48.dp)
        rule.onNodeWithContentDescription("Allow: Show up over other apps").assertExists()
    }
}
