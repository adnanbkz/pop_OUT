package io.github.adnanbkz.popout.ui

import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.click
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.requestFocus
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.Confirmations
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.ui.components.HoldToConfirmButton
import io.github.adnanbkz.popout.ui.theme.PopOutTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** "End Session" for people who use a keyboard, a D-pad or switch access. */
@OptIn(ExperimentalTestApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class HoldToConfirmTest {

    @get:Rule
    val rule = createComposeRule()

    private var confirmed = 0

    private fun show() {
        rule.setContent {
            PopOutTheme(themeMode = AppThemeMode.OBSIDIAN, lang = Lang.EN) {
                HoldToConfirmButton(
                    label = "End Session",
                    hint = "Hold to end",
                    icon = Icons.Rounded.Stop,
                    containerColor = Color.Red,
                    contentColor = Color.White,
                    hapticsEnabled = false,
                    onConfirm = { confirmed++ },
                    modifier = Modifier.size(200.dp, 52.dp)
                )
            }
        }
        // Frames are stepped by hand so the hint's 2-second timer can't run ahead of the checks.
        rule.mainClock.autoAdvance = false
    }

    private fun button() = rule.onNodeWithText("End Session")

    /** Lets the state changes from the last input reach the screen. */
    private fun frame() {
        rule.waitForIdle()
        rule.mainClock.advanceTimeByFrame()
    }

    @Test
    fun keyboardAndDpadFocusCanReachIt() {
        // The review's repro: the node was clickable but not focusable, so a keyboard user could
        // no longer end a session from the app.
        show()
        button().assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Focused))
        button().requestFocus()
        frame()
        button().assertIsFocused()
    }

    @Test
    fun aShortKeyPressShowsTheHintAndDoesNotEnd() {
        show()
        button().requestFocus()
        frame()
        button().performKeyInput { pressKey(Key.Enter) }
        frame()
        rule.onNodeWithText("Hold to end").assertIsFocused()
        assertEquals(0, confirmed)
    }

    @Test
    fun holdingTheDpadCentreEndsItOnce() {
        show()
        button().requestFocus()
        frame()
        button().performKeyInput { keyDown(Key.DirectionCenter) }
        frame()
        rule.mainClock.advanceTimeBy(Confirmations.HOLD_TO_END_MS / 2)
        assertEquals(0, confirmed)
        rule.mainClock.advanceTimeBy(Confirmations.HOLD_TO_END_MS)
        button().performKeyInput { keyUp(Key.DirectionCenter) }
        frame()
        assertEquals(1, confirmed)
        rule.onNodeWithText("Hold to end").assertDoesNotExist()
    }

    @Test
    fun aTapStillOnlyShowsTheHintAndAHeldFingerStillEnds() {
        show()
        button().performTouchInput { click() }
        frame()
        rule.onNodeWithText("Hold to end").assertExists()
        assertEquals(0, confirmed)

        rule.mainClock.advanceTimeBy(2_100)
        button().performTouchInput { down(center) }
        frame()
        rule.mainClock.advanceTimeBy(Confirmations.HOLD_TO_END_MS + 100)
        button().performTouchInput { up() }
        frame()
        assertEquals(1, confirmed)
    }
}
