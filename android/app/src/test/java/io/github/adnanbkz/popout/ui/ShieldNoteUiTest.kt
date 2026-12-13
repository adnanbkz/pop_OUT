package io.github.adnanbkz.popout.ui

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ApplicationProvider
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.data.StateCodec
import io.github.adnanbkz.popout.model.AppThemeMode
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.ui.screens.PresetsScreen
import io.github.adnanbkz.popout.ui.theme.PopOutTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** The profile editor's note about Full Shield's IP list matches what the shield really does. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ShieldNoteUiTest {

    @get:Rule
    val rule = createComposeRule()

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val tiktok = "com.zhiliaoapp.musically"
    private val ip = "203.0.113.10"
    private val ignoredNote = I18n.t(Lang.EN, "shield_ips_ignored")

    private fun show() {
        val state = StateCodec.defaultState()
        val preset = state.presets.first { it.id == "code" }
            .copy(blockApps = listOf(tiktok), blockIps = listOf(ip), blockMode = BlockMode.STRICT_SHIELD)
        rule.setContent {
            PopOutTheme(themeMode = AppThemeMode.OBSIDIAN, lang = Lang.EN) {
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
        }
    }

    @Test
    fun aBlockedAppThatIsNotOnThePhoneLeavesTheIpsInUse() {
        // The review's case: TikTok was uninstalled, so Full Shield blocks the IP for every app;
        // the editor used to say the IP list was ignored.
        show()
        rule.onNodeWithText(ip).performScrollTo()
        rule.onNodeWithText(ignoredNote).assertDoesNotExist()
    }

    @Test
    fun aBlockedAppOnThePhoneWinsAndTheEditorSaysSo() {
        val app = ApplicationInfo().apply { packageName = tiktok }
        shadowOf(context.packageManager).installPackage(PackageInfo().apply { packageName = tiktok; applicationInfo = app })
        show()
        rule.onNodeWithText(ignoredNote).performScrollTo().assertExists()
    }
}
