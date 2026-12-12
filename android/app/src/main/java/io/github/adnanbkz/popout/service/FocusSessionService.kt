package io.github.adnanbkz.popout.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleService
import androidx.lifecycle.lifecycleScope
import io.github.adnanbkz.popout.MainActivity
import io.github.adnanbkz.popout.R
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.NudgeRouting
import io.github.adnanbkz.popout.core.ServiceAction
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.model.OverlayMessage
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Event & deadline-driven foreground focus service:
 * - Listens to ACTION_SCREEN_OFF / ACTION_SCREEN_ON / ACTION_USER_PRESENT. On screen off it banks
 *   the time up to that moment and stops waking up (0% CPU) until the screen is back on.
 * - Sleeps to exact FocusEngine.nextWakeDelayMs() deadlines (break end, grace expiry, repeat
 *   nudge, milestone, minute change, session completion) instead of waking every second.
 * - The work itself (reading app switches, banking time) happens in AppRuntime.runTick, with the
 *   system queries off the main thread.
 * - Stops itself as soon as the session is no longer active, and picks a session back up after
 *   Android restarts the service.
 */
class FocusSessionService : LifecycleService() {

    private var schedulerJob: Job? = null
    private var lastNotifKey: String? = null
    private var receiverRegistered = false
    private var watchingSession = false

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                Intent.ACTION_SCREEN_OFF -> {
                    // Stop waking up while the screen is off, but keep the seconds up to now.
                    schedulerJob?.cancel()
                    schedulerJob = null
                    AppRuntime.bankBeforeScreenOff(this@FocusSessionService)
                }
                Intent.ACTION_SCREEN_ON, Intent.ACTION_USER_PRESENT -> {
                    AppRuntime.resumeAfterScreenOn()
                    if (AppRuntime.session.value.active) {
                        armDeadlineScheduler()
                    }
                }
                // The phone's language changed: the notification follows (when the app follows the phone).
                Intent.ACTION_LOCALE_CHANGED -> AppRuntime.syncLanguage(this@FocusSessionService)
            }
        }
    }

    // Android's per-app language changed while a session runs (Android 13+).
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        AppRuntime.syncLanguage(this)
    }

    override fun onCreate() {
        super.onCreate()
        AppRuntime.ensureInit(this)
        ensureChannels(this)
        registerScreenReceiver()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        when (intent?.action) {
            ACTION_STOP -> {
                if (AppRuntime.session.value.active) {
                    // The service stops itself once the session is marked inactive (see watchSession).
                    watchSession()
                    AppRuntime.stopFocusSession(this)
                } else {
                    stopSchedulerAndService()
                }
                return START_NOT_STICKY
            }
            ACTION_WAKE -> {
                // "Check now" (back in the app, break ended). Never keeps a service alive for nothing.
                if (!AppRuntime.session.value.active) {
                    stopSchedulerAndService()
                    return START_NOT_STICKY
                }
                if (!watchingSession) return beginSession()
                if (isScreenInteractive()) armDeadlineScheduler()
                return START_STICKY
            }
            // A new session, or Android restarting us (null intent) after killing the app.
            else -> return beginSession()
        }
    }

    private fun beginSession(): Int {
        startForegroundCompat(buildSessionNotification())
        AppRuntime.resumeRestoredSession(this, startService = false)
        watchSession()
        if (!AppRuntime.session.value.active) {
            stopSchedulerAndService()
            return START_NOT_STICKY
        }
        if (isScreenInteractive()) {
            armDeadlineScheduler()
        }
        return START_STICKY
    }

    override fun onDestroy() {
        schedulerJob?.cancel()
        schedulerJob = null
        unregisterScreenReceiver()
        AppRuntime.flushPersistedState()
        AppRuntime.onSessionServiceGone()
        super.onDestroy()
    }

    /** Stop as soon as the session ends, however it ended (button, notification, goal reached). */
    private fun watchSession() {
        if (watchingSession) return
        watchingSession = true
        lifecycleScope.launch {
            AppRuntime.session
                .map { it.active }
                .distinctUntilChanged()
                .collect { active -> if (!active) stopSchedulerAndService() }
        }
    }

    private fun registerScreenReceiver() {
        if (receiverRegistered) return
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_USER_PRESENT)
            addAction(Intent.ACTION_LOCALE_CHANGED)
        }
        ContextCompat.registerReceiver(
            this,
            screenReceiver,
            filter,
            ContextCompat.RECEIVER_NOT_EXPORTED
        )
        receiverRegistered = true
    }

    private fun unregisterScreenReceiver() {
        if (!receiverRegistered) return
        try {
            unregisterReceiver(screenReceiver)
        } catch (_: Exception) {
        }
        receiverRegistered = false
    }

    private fun isScreenInteractive(): Boolean {
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        return pm?.isInteractive ?: true
    }

    private fun startForegroundCompat(notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIF_ID_SESSION,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(NOTIF_ID_SESSION, notification)
        }
    }

    private fun armDeadlineScheduler() {
        schedulerJob?.cancel()
        // Usage Access is checked when watching (re)starts, not on every tick.
        AppRuntime.refreshTrackingPermission(this)
        schedulerJob = lifecycleScope.launch {
            while (isActive) {
                if (!AppRuntime.session.value.active) {
                    stopSchedulerAndService()
                    break
                }
                // The screen went off before the broadcast arrived; the broadcast banks and pauses.
                if (!isScreenInteractive()) break

                val result = AppRuntime.runTick(this@FocusSessionService)
                if (result != null) handleServiceEffects(result.effects)
                refreshSessionNotification()

                val session = AppRuntime.session.value
                if (!session.active) {
                    stopSchedulerAndService()
                    break
                }
                val sleepMs = FocusEngine.nextWakeDelayMs(
                    session = session,
                    preset = AppRuntime.sessionPreset(),
                    settings = AppRuntime.state.value.settings,
                    nowElapsedMs = SystemClock.elapsedRealtime()
                )
                if (sleepMs <= 0L) break
                delay(sleepMs)
            }
        }
    }

    /** The parts of a tick that need a Service: notifications and bringing pop_OUT to the front. */
    private fun handleServiceEffects(effects: List<TickEffect>) {
        if (effects.isEmpty()) return
        val petEnabled = AppRuntime.state.value.settings.floatingPetEnabled
        val canDrawOverlays = PermissionsHelper.hasOverlayPermission(this)
        for (effect in effects) {
            val actions = NudgeRouting.actionsFor(effect, petEnabled, canDrawOverlays)
            val shieldApp = (effect as? TickEffect.EnforceAppShield)?.appLabel
            if (ServiceAction.BRING_TO_FRONT in actions) bringPopOutToFront(shieldApp)
            if (ServiceAction.NOTIFY in actions) {
                val message = when (effect) {
                    is TickEffect.ShowOverlay -> effect.message
                    is TickEffect.EnforceAppShield -> effect.message
                    is TickEffect.SessionCompleted -> effect.message
                    else -> null
                }
                message?.let { postNudgeNotification(it, shieldApp) }
            }
        }
    }

    /** Re-posts the ongoing notification only when what it shows has changed. */
    private fun refreshSessionNotification() {
        val s = AppRuntime.session.value
        if (!s.active) return
        val remMin = ((s.durationSec - s.focusedSec).coerceAtLeast(0) + 59) / 60
        val key = "$remMin|${s.tracking}|${FocusShieldVpnService.status.value.vpnActive}|${AppRuntime.state.value.settings.lang}"
        if (key == lastNotifKey) return
        lastNotifKey = key
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIF_ID_SESSION, buildSessionNotification())
    }

    /** Only called with overlay permission, which is what lets Android allow this launch. */
    private fun bringPopOutToFront(shieldApp: String?) {
        try {
            startActivity(shieldIntent(shieldApp))
        } catch (_: Exception) {
            // Some phones still refuse; the pet's bubble on top of the blocked app remains.
        }
    }

    /** Opens pop_OUT; with [shieldApp] it also shows which blocked app the user was sent back from. */
    private fun shieldIntent(shieldApp: String?): Intent =
        Intent(this, MainActivity::class.java).apply {
            addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP or
                    Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
            )
            if (shieldApp != null) {
                putExtra(EXTRA_FROM_SHIELD, true)
                putExtra(EXTRA_SHIELD_APP, shieldApp)
            }
        }

    private fun stopSchedulerAndService() {
        schedulerJob?.cancel()
        schedulerJob = null
        lastNotifKey = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun buildSessionNotification(): Notification {
        val st = AppRuntime.state.value
        val s = AppRuntime.session.value
        val lang = st.settings.lang
        val remMin = ((s.durationSec - s.focusedSec).coerceAtLeast(0) + 59) / 60
        val timeText = "$remMin ${I18n.t(lang, "focus_minutes")}"
        val taskTitle = s.task.ifBlank { I18n.t(lang, "nav_focus") }

        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val stopIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, FocusSessionService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        return NotificationCompat.Builder(this, CHANNEL_SESSION)
            .setSmallIcon(R.drawable.ic_stat_pet)
            .setContentTitle("$taskTitle · $timeText")
            .setContentText(
                when {
                    FocusShieldVpnService.status.value.vpnActive -> I18n.t(lang, "focus_shield_on")
                    !s.tracking -> I18n.t(lang, "focus_timer_only")
                    else -> I18n.t(lang, "focus_remaining")
                }
            )
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setContentIntent(openIntent)
            .addAction(0, I18n.t(lang, "focus_stop"), stopIntent)
            .build()
    }

    /** [shieldApp] is set for App Shield: tapping then opens pop_OUT's "back to focus" card. */
    private fun postNudgeNotification(msg: OverlayMessage, shieldApp: String? = null) {
        if (!PermissionsHelper.hasNotificationPermission(this)) return
        val openIntent = PendingIntent.getActivity(
            this,
            2,
            shieldIntent(shieldApp),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val notif = NotificationCompat.Builder(this, CHANNEL_NUDGE)
            .setSmallIcon(R.drawable.ic_stat_pet)
            .setContentTitle(msg.title)
            .setContentText(msg.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(msg.body))
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            // App Shield re-checks every few seconds while the blocked app stays open: update the
            // notice quietly instead of buzzing each time.
            .setOnlyAlertOnce(shieldApp != null)
            .setContentIntent(openIntent)
            .build()
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIF_ID_NUDGE, notif)
    }

    companion object {
        const val ACTION_START = "io.github.adnanbkz.popout.session.START"
        const val ACTION_STOP = "io.github.adnanbkz.popout.session.STOP"
        const val ACTION_WAKE = "io.github.adnanbkz.popout.session.WAKE"
        const val EXTRA_FROM_SHIELD = "extra_from_shield"
        const val EXTRA_SHIELD_APP = "extra_shield_app"

        private const val CHANNEL_SESSION = "popout_focus_session"
        private const val CHANNEL_NUDGE = "popout_companion_nudge"
        private const val NOTIF_ID_SESSION = 1001
        private const val NOTIF_ID_NUDGE = 1002

        /**
         * Creates the notification channels, or renames them after a language change, so Android's
         * notification settings list them in the app's language.
         */
        fun ensureChannels(context: Context) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val res = AppLanguage.localized(context, AppRuntime.state.value.settings.lang)
            val sessionCh = NotificationChannel(
                CHANNEL_SESSION,
                res.getString(R.string.notif_channel_session),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = res.getString(R.string.notif_channel_session_desc)
                setShowBadge(false)
            }
            val nudgeCh = NotificationChannel(
                CHANNEL_NUDGE,
                res.getString(R.string.notif_channel_nudge),
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = res.getString(R.string.notif_channel_nudge_desc)
            }
            nm.createNotificationChannel(sessionCh)
            nm.createNotificationChannel(nudgeCh)
        }

        fun start(context: Context) {
            val intent = Intent(context, FocusSessionService::class.java).apply {
                action = ACTION_START
            }
            ContextCompat.startForegroundService(context, intent)
        }

        fun nudgeWake(context: Context) {
            val intent = Intent(context, FocusSessionService::class.java).apply {
                action = ACTION_WAKE
            }
            try {
                context.startService(intent)
            } catch (_: Exception) {
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, FocusSessionService::class.java).apply {
                action = ACTION_STOP
            }
            try {
                context.startService(intent)
            } catch (_: Exception) {
            }
        }
    }
}
