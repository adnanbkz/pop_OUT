package io.github.adnanbkz.popout

import android.Manifest
import android.content.Intent
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import io.github.adnanbkz.popout.service.AppRuntime
import io.github.adnanbkz.popout.service.FocusSessionService
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.service.PermissionsHelper
import io.github.adnanbkz.popout.ui.PopOutApp

class MainActivity : ComponentActivity() {

    private var permissionSnapshot by mutableStateOf(
        PermissionSnapshot(
            overlay = false,
            usageStats = false,
            notifications = false,
            vpnAllowed = false
        )
    )

    // The blocked app App Shield just sent the user back from, for the "back to focus" card.
    private var shieldReturnApp by mutableStateOf<String?>(null)

    private val notifPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) {
        refreshPermissions()
    }

    private val vpnConsentLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) {
        refreshPermissions()
        // The user just agreed, so a session that is waiting for the shield gets it now.
        AppRuntime.turnOnNetworkShield(this)
    }

    private val spritePickerLauncher = registerForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri ->
        // Read in the background; the preview dialog then asks before saving.
        if (uri != null) AppRuntime.beginSpriteImport(this, uri)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        AppRuntime.ensureInit(this)
        // If the app was killed mid-session, pick the session back up.
        AppRuntime.resumeRestoredSession(this, startService = true)
        refreshPermissions()
        readShieldReturn(intent)

        setContent {
            var lastDark by remember { mutableStateOf<Boolean?>(null) }

            PopOutApp(
                permissions = permissionSnapshot,
                onRequestOverlayPermission = { PermissionsHelper.openOverlaySettings(this) },
                onRequestUsagePermission = { PermissionsHelper.openUsageStatsSettings(this) },
                onRequestNotificationPermission = { requestNotifications() },
                onRequestVpnPermission = { requestVpnConsent() },
                onPickCustomSprite = { spritePickerLauncher.launch("image/*") },
                shieldReturnApp = shieldReturnApp,
                onShieldReturnSeen = { shieldReturnApp = null },
                onThemeDarkChanged = { isDark ->
                    if (lastDark != isDark) {
                        lastDark = isDark
                    }
                }
            )

            LaunchedEffect(lastDark) {
                val dark = lastDark ?: return@LaunchedEffect
                if (dark) {
                    enableEdgeToEdge(
                        statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
                        navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
                    )
                } else {
                    enableEdgeToEdge(
                        statusBarStyle = SystemBarStyle.light(
                            android.graphics.Color.TRANSPARENT,
                            android.graphics.Color.TRANSPARENT
                        ),
                        navigationBarStyle = SystemBarStyle.light(
                            android.graphics.Color.TRANSPARENT,
                            android.graphics.Color.TRANSPARENT
                        )
                    )
                }
            }
        }
    }

    // pop_OUT is single-task, so App Shield's launch arrives here when the app is already open.
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        readShieldReturn(intent)
    }

    private fun readShieldReturn(intent: Intent?) {
        if (intent?.getBooleanExtra(FocusSessionService.EXTRA_FROM_SHIELD, false) != true) return
        shieldReturnApp = intent.getStringExtra(FocusSessionService.EXTRA_SHIELD_APP).orEmpty()
        // Read once: a later rotation or recreation must not show the card again.
        intent.removeExtra(FocusSessionService.EXTRA_FROM_SHIELD)
    }

    override fun onStart() {
        super.onStart()
        // Coming back to pop_OUT (for example after granting Usage Access): check right away
        // instead of waiting for the next scheduled check, so the screen is current.
        if (AppRuntime.session.value.active) FocusSessionService.nudgeWake(this)
        // Back in pop_OUT: a "go back to focus" notice has done its job.
        FocusSessionService.clearNudgeNotice(this)
    }

    override fun onResume() {
        super.onResume()
        refreshPermissions()
        // The phone's language, or pop_OUT's language in Android's settings, may have changed meanwhile.
        AppRuntime.syncLanguage(this)
        // Days older than the kept history go when pop_OUT opens, even if its process stayed alive.
        AppRuntime.pruneHistory()
    }

    // Language changes are handled here instead of rebuilding the screen (the UI's text comes from
    // the app's own tables), so the open tab and anything being typed are kept.
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        AppRuntime.syncLanguage(this)
    }

    private fun refreshPermissions() {
        val before = permissionSnapshot
        permissionSnapshot = PermissionsHelper.snapshot(this)
        // The user just allowed the floating pet in the middle of a session: it appears right away.
        if (permissionSnapshot.overlay && !before.overlay) AppRuntime.showPetIfMissing()
    }

    private fun requestNotifications() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (!PermissionsHelper.hasNotificationPermission(this)) {
                notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            } else {
                refreshPermissions()
            }
        } else {
            PermissionsHelper.openAppNotificationSettings(this)
        }
    }

    private fun requestVpnConsent() {
        val consentScreen = PermissionsHelper.takeOverVpn(this)
        if (consentScreen != null) {
            vpnConsentLauncher.launch(consentScreen)
        } else {
            refreshPermissions()
            AppRuntime.turnOnNetworkShield(this)
        }
    }
}
