package io.github.adnanbkz.popout

import android.Manifest
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.service.AppRuntime
import io.github.adnanbkz.popout.service.FocusSessionService
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.service.PermissionsHelper
import io.github.adnanbkz.popout.ui.PhoneScreens
import io.github.adnanbkz.popout.ui.PopOutApp

class MainActivity : ComponentActivity(), PhoneScreens {

    private var permissions by mutableStateOf(
        PermissionSnapshot(overlay = false, usageStats = false, notifications = false, vpnAllowed = false)
    )

    /** One more each time a notification asks for the first tab. */
    private var todayAsked by mutableIntStateOf(0)

    private val notificationQuestion = registerForActivityResult(ActivityResultContracts.RequestPermission()) { refreshPermissions() }

    private val vpnQuestion = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        refreshPermissions()
        // They just agreed, so a session that is waiting for the block gets it now.
        AppRuntime.restoreNetworkBlock(this)
    }

    private val picturePicker = registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        // Read in the background; a preview then asks before saving anything.
        if (uri != null) AppRuntime.beginSpriteImport(this, uri)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        AppRuntime.ensureInit(this)
        // If the app was killed in the middle of a session, pick it up again.
        AppRuntime.resumeRestoredSession(this, startService = true)
        refreshPermissions()
        readAsked(intent)
        setContent { PopOutApp(permissions, screens = this, todayAsked, onBars = ::colourBars) }
    }

    /** Android's clock and battery, and its buttons below, have to be readable over what pop_OUT has there. */
    private fun colourBars(darkTop: Boolean, darkBottom: Boolean) {
        fun over(dark: Boolean) =
            if (dark) SystemBarStyle.dark(Color.TRANSPARENT) else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = over(darkTop), navigationBarStyle = over(darkBottom))
    }

    // There is only one of this activity, so a notification's tap arrives here when it is already open.
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        readAsked(intent)
    }

    private fun readAsked(intent: Intent?) {
        if (intent?.getBooleanExtra(EXTRA_SHOW_TODAY, false) != true) return
        todayAsked++
        // Once: turning the phone around must not jump to the first tab again.
        intent.removeExtra(EXTRA_SHOW_TODAY)
    }

    override fun onStart() {
        super.onStart()
        AppRuntime.onAppVisible(true)
        // Coming back (for example after giving Usage Access): check right away instead of waiting
        // for the next check, so the screen is right.
        if (AppRuntime.session.value.active) FocusSessionService.nudgeWake(this)
        // Here again: a notice that called the person has done its job.
        FocusSessionService.clearNudgeNotice(this)
    }

    override fun onStop() {
        super.onStop()
        // Turning the phone rebuilds this screen; the pet doesn't have to jump out in between.
        if (!isChangingConfigurations) AppRuntime.onAppVisible(false)
    }

    override fun onResume() {
        super.onResume()
        refreshPermissions()
        // The phone's language, or pop_OUT's in Android's settings, may have changed meanwhile.
        AppRuntime.syncLanguage(this)
        // Days older than the diary keeps go when pop_OUT opens, even if its process stayed alive.
        AppRuntime.pruneHistory()
    }

    // Language changes are handled here instead of rebuilding the screen (the words come from the
    // app's own tables), so the open tab and anything being typed are kept.
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        AppRuntime.syncLanguage(this)
    }

    private fun refreshPermissions() {
        val before = permissions
        permissions = PermissionsHelper.snapshot(this)
        if (permissions.overlay != before.overlay) AppRuntime.showPetIfMissing()
    }

    // --- Android's own screens ---

    override fun usageAccess() = PermissionsHelper.openUsageStatsSettings(this)

    override fun overlay() = PermissionsHelper.openOverlaySettings(this)

    override fun notifications() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !PermissionsHelper.hasNotificationPermission(this)) {
            notificationQuestion.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            PermissionsHelper.openAppNotificationSettings(this)
        }
    }

    override fun vpnConsent() {
        val question = PermissionsHelper.takeOverVpn(this)
        if (question != null) {
            vpnQuestion.launch(question)
        } else {
            refreshPermissions()
            AppRuntime.restoreNetworkBlock(this)
        }
    }

    override fun picturePicker() = picturePicker.launch("image/*")

    override fun policy() {
        try {
            val spanish = AppRuntime.state.value.settings.lang == Lang.ES
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(if (spanish) POLICY + IN_SPANISH else POLICY)))
        } catch (_: Exception) {
            // No browser on this phone: the short version is on the same screen.
        }
    }

    companion object {
        const val EXTRA_SHOW_TODAY = "show_today"
        private const val POLICY = "https://github.com/adnanbkz/pop_OUT/blob/main/docs/PRIVACY.md"
        private const val IN_SPANISH = "#pol%C3%ADtica-de-privacidad"
    }
}
