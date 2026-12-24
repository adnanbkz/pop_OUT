package io.github.adnanbkz.popout.ui

import android.content.Context
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.data.LocalStore
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.service.AppRuntime
import io.github.adnanbkz.popout.service.PermissionSnapshot
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The time runs out while pop_OUT is open on another tab. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-420dpi")
class SessionEndTest {

    @get:Rule
    val rule = createComposeRule()

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private var clock = TimePoint(wallMs = 1_800_000_000_000L, elapsedMs = 50_000_000L)

    private val noScreens = object : PhoneScreens {
        override fun usageAccess() = Unit
        override fun overlay() = Unit
        override fun notifications() = Unit
        override fun vpnConsent() = Unit
        override fun picturePicker() = Unit
        override fun policy() = Unit
    }

    @Before
    fun aSessionOfOneMinute() {
        AppRuntime.resetForTest()
        AppRuntime.clock = { clock }
        val state = StateCodec.defaultState()
        val settings = state.settings.copy(onboardingDone = true, metNewPets = true, langAuto = false, lang = Lang.EN)
        val running = FocusEngine.startSession("Essay", "code", durationMin = 1, now = clock, tracking = false)
        LocalStore(context).save(state.copy(settings = settings, runningSession = running))
        AppRuntime.ensureInit(context)
    }

    @After
    fun cleanUp() = AppRuntime.resetForTest()

    private fun tab(name: String) = rule.onNode(hasText(name) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Tab))

    @Test
    fun theEndOfASessionIsToldOnEveryTab() {
        rule.setContent { PopOutApp(PermissionSnapshot(false, false, false, false), noScreens) }
        for (name in listOf("Settings", "Diary", "Profiles", "Pets")) {
            tab(name).performClick()
            rule.onNodeWithText("Time is up").assertDoesNotExist()
        }
        tab("Settings").performClick()
        clock = TimePoint(clock.wallMs + 60_000, clock.elapsedMs + 60_000)
        runBlocking { AppRuntime.runTick(context) }
        assertFalse(AppRuntime.session.value.active)
        rule.waitForIdle()

        // Nothing said it: no notification with pop_OUT in front, and the strip of the session went.
        rule.onNodeWithText("Time is up").assertIsDisplayed()
        tab("Diary").performClick()
        rule.onNodeWithText("Time is up").assertIsDisplayed().performClick()
        rule.onNodeWithText("Did you finish “Essay”?").assertExists()
    }
}
