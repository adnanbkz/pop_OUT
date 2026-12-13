package io.github.adnanbkz.popout.service

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import io.github.adnanbkz.popout.MainActivity
import io.github.adnanbkz.popout.core.SessionNotices

/**
 * Quick Settings tile: shows whether a focus session is running and the minutes left; a tap opens
 * pop_OUT. It only updates while the Quick Settings panel is open (or when the session changes),
 * never on a timer.
 */
class FocusTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        AppRuntime.ensureInit(this)
        val tile = qsTile ?: return
        val session = AppRuntime.session.value
        val lang = AppRuntime.state.value.settings.lang
        val subtitle = SessionNotices.tileSubtitle(session, SystemClock.elapsedRealtime(), lang)
        tile.state = if (session.active) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            tile.label = "pop_OUT"
            tile.subtitle = subtitle
        } else {
            tile.label = "pop_OUT · $subtitle"
        }
        tile.updateTile()
    }

    override fun onClick() {
        super.onClick()
        // Opening the app (instead of starting a session right here) keeps the start honest: the
        // user sees the task, the profile and the permissions before anything runs.
        if (isLocked) unlockAndRun { openApp() } else openApp()
    }

    // The Intent version is used only below Android 14, where the PendingIntent one doesn't exist
    // yet; lint can't see the version check.
    @SuppressLint("StartActivityAndCollapseDeprecated")
    private fun openApp() {
        val intent = Intent(this, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startActivityAndCollapse(
                PendingIntent.getActivity(this, 3, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            )
        } else {
            @Suppress("DEPRECATION")
            startActivityAndCollapse(intent)
        }
    }

    companion object {
        /** Asks Android to refresh the tile (if the user added it) after the session changed. */
        fun requestUpdate(context: Context) {
            try {
                requestListeningState(context, ComponentName(context, FocusTileService::class.java))
            } catch (_: Exception) {
                // Not added, or the system refused: the tile refreshes next time the panel opens.
            }
        }
    }
}
