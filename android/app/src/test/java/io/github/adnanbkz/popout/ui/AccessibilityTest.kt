package io.github.adnanbkz.popout.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertCountEquals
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
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.ShieldRuntimeStatus
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.ui.screens.FocusScreen
import io.github.adnanbkz.popout.ui.screens.PetsScreen
import io.github.adnanbkz.popout.ui.screens.PresetsScreen
import io.github.adnanbkz.popout.ui.screens.SettingsScreen
import io.github.adnanbkz.popout.ui.theme.PopOutTheme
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

    private val state: PersistedState = StateCodec.defaultState()
    private val preset = state.presets.first { it.id == "code" }
    private val noPermissions = PermissionSnapshot(overlay = false, usageStats = false, notifications = false, vpnPrepared = false)

    private fun show(content: @Composable () -> Unit) {
        rule.setContent {
            PopOutTheme(themeMode = AppThemeMode.OBSIDIAN, lang = Lang.EN, content = content)
        }
    }

    private fun showFocus() = show {
        FocusScreen(
            state = state,
            session = FocusSession(),
            activePet = AppCatalog.builtInPets.first(),
            activePreset = preset,
            sessionPreset = preset,
            insights = FocusEngine.computeInsights(emptyMap()),
            permissions = noPermissions,
            shieldStatus = ShieldRuntimeStatus(),
            overlayMessage = null,
            onSelectPreset = {},
            onStartSession = { _, _ -> },
            onStopSession = {},
            onResetCompleted = {},
            onStartBreak5m = {},
            onEndBreak = {},
            onTestFloatingPet = {},
            onOpenPermissions = {},
            onOpenUsageAccess = {}
        )
    }

    private fun hasClickLabel(label: String) = SemanticsMatcher("click label is $label") {
        it.config.getOrNull(SemanticsActions.OnClick)?.label == label
    }

    @Test
    fun focusScreenSaysWhichProfileAndDurationAreChosen() {
        showFocus()
        rule.onNodeWithText("Code").assertIsSelected()
        rule.onNodeWithText("Work").assertIsNotSelected()
        rule.onNodeWithText("25 min").performScrollTo().assertIsSelected()
        rule.onNodeWithText("15 min").assertIsNotSelected()
    }

    @Test
    fun focusScreenTargetsAreAtLeast48dpAndThePetHasAName() {
        showFocus()
        rule.onNodeWithText("15 min").assertHeightIsAtLeast(48.dp)
        rule.onNodeWithText("Test Pet").assertHeightIsAtLeast(48.dp)
        rule.onNodeWithText("Setup").assertHeightIsAtLeast(48.dp)
        // The 124dp tappable pet used to be an unnamed blank.
        rule.onNodeWithContentDescription("Pip").assertHasClickAction().assert(hasClickLabel("Pat"))
        // App monograms ("GH" for GitHub) aren't read out as letters.
        rule.onAllNodesWithText("GH").assertCountEquals(0)
    }

    @Test
    fun profileListsNameTheirAddAndRemoveButtons() {
        show {
            PresetsScreen(
                state = state,
                activePreset = preset,
                canDeleteActive = false,
                canDrawOverlays = true,
                onRequestOverlay = {},
                onSelectPreset = {},
                onUpdatePreset = { _, _ -> },
                onCreatePreset = { _, _, _ -> },
                onDeletePreset = {},
                onRequestVpnConsent = {}
            )
        }
        rule.onNodeWithContentDescription("Remove GitHub")
            .assertHasClickAction()
            .assertHeightIsAtLeast(48.dp)
            .assertWidthIsAtLeast(48.dp)
        rule.onNodeWithContentDescription("Add to Allowed Apps")
            .assertHasClickAction()
            .assertHeightIsAtLeast(48.dp)
            .assertWidthIsAtLeast(48.dp)
        rule.onNodeWithText("App Shield").assertIsSelected()
        rule.onNodeWithText("Nudge").assertIsNotSelected()
        rule.onNodeWithContentDescription("New Profile").assertHeightIsAtLeast(48.dp)
    }

    @Test
    fun settingsRowsAreBigButtonsAndChoicesAreSelectable() {
        show {
            SettingsScreen(
                state = state,
                permissions = noPermissions,
                onSetLanguage = {},
                onSetTheme = {},
                onUpdateSettings = {},
                onRequestOverlayPermission = {},
                onRequestUsagePermission = {},
                onRequestNotificationPermission = {},
                onRequestVpnPermission = {},
                onEmergencyRestore = {},
                onDeleteHistory = {}
            )
        }
        // The whole permission row is the button, not a 26dp "Enable" pill.
        rule.onNodeWithText("Floating Pet").assertHasClickAction().assertHeightIsAtLeast(48.dp)
        rule.onNodeWithText("Device language").assertIsSelected().assertHeightIsAtLeast(48.dp)
        rule.onNodeWithText("Français").assertIsNotSelected()
        rule.onNodeWithText("Obsidian").assertIsSelected().assertHeightIsAtLeast(48.dp)
        rule.onNodeWithText("Haptics").performScrollTo().assertIsOn().assertHeightIsAtLeast(48.dp)
    }

    @Test
    fun calmPetIsASwitchThatTurnsTheSettingOn() {
        var settings = state.settings
        show {
            SettingsScreen(
                state = state,
                permissions = noPermissions,
                onSetLanguage = {},
                onSetTheme = {},
                onUpdateSettings = { transform -> settings = transform(settings) },
                onRequestOverlayPermission = {},
                onRequestUsagePermission = {},
                onRequestNotificationPermission = {},
                onRequestVpnPermission = {},
                onEmergencyRestore = {},
                onDeleteHistory = {}
            )
        }
        rule.onNodeWithText("Calm pet").performScrollTo().assertIsOff().assertHeightIsAtLeast(48.dp).performClick()
        assertTrue(settings.calmPet)
    }

    @Test
    fun petSettingsReadSizesAsWordsAndSwitchesWithTheirNames() {
        show {
            PetsScreen(
                state = state,
                pets = AppCatalog.builtInPets,
                activePet = AppCatalog.builtInPets.first(),
                onSelectPet = {},
                onSetFloatingEnabled = {},
                onSetFloatingSize = {},
                onSetShowTimer = {},
                onTestFloatingPet = {},
                onImportSprite = {}
            )
        }
        rule.onNodeWithContentDescription("Medium").performScrollTo().assertIsSelected().assertHeightIsAtLeast(48.dp)
        rule.onNodeWithContentDescription("Small").assertIsNotSelected()
        rule.onNodeWithText("Floating Overlay Pet").assertIsOn()
        rule.onNodeWithText("Idle").assertIsSelected().assertHeightIsAtLeast(48.dp)
    }
}
