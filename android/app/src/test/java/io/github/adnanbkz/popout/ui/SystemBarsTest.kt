package io.github.adnanbkz.popout.ui

import android.content.Context
import android.view.ViewGroup
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.MainActivity
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.service.AppRuntime
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.ExternalResource
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Android's own buttons under pop_OUT: dark ones over the light card, light ones over the tab bar. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-420dpi")
class SystemBarsTest {

    /** Before the screen, which is made with what is saved. */
    @get:Rule(order = 0)
    val somebodyNew = object : ExternalResource() {
        override fun before() {
            AppRuntime.resetForTest()
            val state = StateCodec.defaultState()
            LocalStore(ApplicationProvider.getApplicationContext<Context>())
                .save(state.copy(settings = state.settings.copy(theme = AppThemeMode.PAPER, onboardingDone = false)))
        }

        override fun after() = AppRuntime.resetForTest()
    }

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    private fun buttonsAreDark(): Boolean {
        rule.waitForIdle()
        val window = rule.activity.window
        return WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightNavigationBars
    }

    @Test
    fun theyAreSeenInTheFirstScreensAndThenOverTheTabs() {
        // Found on Android 9: white buttons on the cream of the first screens, nobody could see them.
        assertEquals("the first screens", true, buttonsAreDark())
        AppRuntime.updateSettings { it.copy(theme = AppThemeMode.OBSIDIAN) }
        assertEquals("the first screens at night", false, buttonsAreDark())
        AppRuntime.updateSettings { it.copy(theme = AppThemeMode.PAPER, onboardingDone = true) }
        assertEquals("the tabs", false, buttonsAreDark())
    }

    @Test
    @Config(qualifiers = "w891dp-h411dp-land-420dpi")
    fun onItsSideNothingIsUnderThem() = nothingIsUnder(WindowInsetsCompat.Type.navigationBars())

    @Test
    @Config(qualifiers = "w891dp-h411dp-land-420dpi")
    fun onItsSideNothingIsUnderTheCameraEither() = nothingIsUnder(WindowInsetsCompat.Type.displayCutout())

    private fun nothingIsUnder(kind: Int) {
        // Found on Android 9: there they are at the right, and Home was on the corner of "I'm done".
        // And on Android 16 the camera, which has its own strip there: at the left or at the right.
        AppRuntime.updateSettings { it.copy(onboardingDone = true, metNewPets = true, langAuto = false, lang = Lang.EN) }
        rule.waitForIdle()
        val wide = with(rule.density) { 48.dp.roundToPx() }
        val screen = rule.activity.findViewById<ViewGroup>(android.R.id.content).getChildAt(0)
        for (left in listOf(false, true)) {
            rule.runOnIdle {
                val insets = if (left) Insets.of(wide, 0, 0, 0) else Insets.of(0, 0, wide, 0)
                ViewCompat.dispatchApplyWindowInsets(screen, WindowInsetsCompat.Builder().setInsets(kind, insets).build())
            }
            rule.waitForIdle()
            val free = if (left) wide..screen.width else 0..screen.width - wide
            for (tab in listOf("Today" to "Start", "Profiles" to "New profile", "Settings" to "Settings")) {
                rule.onNode(hasText(tab.first) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Tab)).performClick()
                // What is further down the page has no place on the screen yet.
                rule.onAllNodes(hasClickAction() or hasText(tab.second)).fetchSemanticsNodes().filterNot { it.boundsInRoot.isEmpty }.forEach {
                    assertTrue(
                        "${tab.first}: ${it.boundsInRoot}",
                        it.boundsInRoot.left >= free.first && it.boundsInRoot.right <= free.last
                    )
                }
            }
        }
    }
}
