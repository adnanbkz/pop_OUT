package io.github.adnanbkz.popout.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleService
import androidx.lifecycle.lifecycleScope
import io.github.adnanbkz.popout.MainActivity
import io.github.adnanbkz.popout.R
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.ShieldValidator
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.model.OverlayMessage
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Foreground service that tracks foreground package changes via UsageStatsManager.queryEvents
 * delta cursor (zero heavy polling) + PowerManager.isInteractive screen-off pause,
 * drives FocusEngine ticks, enforces Instant App Shield, and keeps the live timer notification updated.
 */
class FocusSessionService : LifecycleService() {

    private var tickJob: Job? = null
    private var lastEventCursorMs: Long = 0L
    private var lastObservedPackage: String? = ShieldValidator.SELF_PACKAGE
    private var lastNotifUpdateSec: Int = -1

    override fun onCreate() {
        super.onCreate()
        AppRuntime.ensureInit(this)
        ensureChannels()
        lastEventCursorMs = System.currentTimeMillis() - 5_000L
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        when (intent?.action) {
            ACTION_STOP -> {
                if (AppRuntime.session.value.active) {
                    AppRuntime.stopFocusSession(this)
                }
                stopLoopAndService()
                return START_NOT_STICKY
            }
            else -> {
                startForegroundCompat(buildSessionNotification())
                startTickLoop()
                return START_STICKY
            }
        }
    }

    override fun onDestroy() {
        tickJob?.cancel()
        super.onDestroy()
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

    private fun startTickLoop() {
        if (tickJob?.isActive == true) return
        lastEventCursorMs = System.currentTimeMillis() - 3_000L
        tickJob = lifecycleScope.launch {
            while (isActive) {
                val session = AppRuntime.session.value
                if (!session.active) {
                    stopLoopAndService()
                    break
                }

                val nowMs = System.currentTimeMillis()
                val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
                val interactive = pm?.isInteractive ?: true

                if (interactive && PermissionsHelper.hasUsageStatsPermission(this@FocusSessionService)) {
                    pollForegroundPackageDelta(nowMs)
                }

                val persisted = AppRuntime.state.value
                val preset = persisted.presets.firstOrNull { it.id == session.presetId }
                    ?: persisted.presets.first()
                val pet = AppRuntime.activePet(persisted)
                val pkg = lastObservedPackage
                val appLabel = pkg?.let { PermissionsHelper.loadAppLabel(this@FocusSessionService, it) }

                val result = FocusEngine.evaluateTick(
                    session = session,
                    preset = preset,
                    settings = persisted.settings,
                    petName = pet.name,
                    foregroundPkg = pkg,
                    foregroundLabel = appLabel,
                    screenInteractive = interactive,
                    nowMs = nowMs
                )

                var recordedDistract: String? = null
                var recordedBlock = false
                var completed = false

                for (effect in result.effects) {
                    when (effect) {
                        is TickEffect.RecordDistraction -> recordedDistract = effect.appLabel
                        is TickEffect.RecordBlock -> recordedBlock = true
                        is TickEffect.ShowOverlay -> {
                            AppRuntime.publishOverlayMessage(effect.message)
                            if (!persisted.settings.floatingPetEnabled ||
                                !PermissionsHelper.hasOverlayPermission(this@FocusSessionService)
                            ) {
                                postNudgeNotification(effect.message)
                            }
                        }
                        is TickEffect.EnforceAppShield -> {
                            AppRuntime.publishOverlayMessage(effect.message)
                            bringPopOutToFront()
                        }
                        is TickEffect.SessionCompleted -> {
                            completed = true
                            AppRuntime.publishOverlayMessage(effect.message)
                            postNudgeNotification(effect.message)
                            FocusShieldVpnService.stop(this@FocusSessionService)
                        }
                        is TickEffect.ClearOverlay -> Unit
                    }
                }

                AppRuntime.applySessionUpdate(
                    nextSession = result.session,
                    addedFocusedSec = result.addedFocusedSec,
                    recordedDistractionApp = recordedDistract,
                    recordedBlock = recordedBlock,
                    sessionCompleted = completed,
                    nowMs = nowMs
                )

                val remSec = (result.session.durationSec - result.session.focusedSec).coerceAtLeast(0)
                if (remSec != lastNotifUpdateSec) {
                    lastNotifUpdateSec = remSec
                    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                    nm.notify(NOTIF_ID_SESSION, buildSessionNotification())
                }

                if (completed || !result.session.active) {
                    stopLoopAndService()
                    break
                }

                delay(1_000L)
            }
        }
    }

    private fun pollForegroundPackageDelta(nowMs: Long) {
        try {
            val usm = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return
            val begin = (lastEventCursorMs - 500L).coerceAtLeast(nowMs - 60_000L)
            val events = usm.queryEvents(begin, nowMs)
            val ev = UsageEvents.Event()
            var latestPkg: String? = null
            var latestTs = lastEventCursorMs
            while (events.hasNextEvent()) {
                events.getNextEvent(ev)
                val isForegroundEvent = ev.eventType == UsageEvents.Event.ACTIVITY_RESUMED ||
                    @Suppress("DEPRECATION")
                    (ev.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND)
                if (isForegroundEvent && !ev.packageName.isNullOrBlank()) {
                    latestPkg = ev.packageName
                    if (ev.timeStamp > latestTs) latestTs = ev.timeStamp
                }
            }
            if (latestPkg != null) {
                lastObservedPackage = latestPkg
            }
            lastEventCursorMs = maxOf(nowMs, latestTs)
        } catch (_: Exception) {
            // Gracefully ignore if user revokes Usage Access mid-session
        }
    }

    private fun bringPopOutToFront() {
        val intent = Intent(this, MainActivity::class.java).apply {
            addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP or
                    Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
            )
            putExtra(EXTRA_FROM_SHIELD, true)
        }
        try {
            startActivity(intent)
        } catch (_: Exception) {
            // On background launch restrictions, rely on overlay + high-visibility nudge
        }
    }

    private fun stopLoopAndService() {
        tickJob?.cancel()
        tickJob = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun buildSessionNotification(): Notification {
        val st = AppRuntime.state.value
        val s = AppRuntime.session.value
        val lang = st.settings.lang
        val rem = (s.durationSec - s.focusedSec).coerceAtLeast(0)
        val timeText = FocusEngine.formatDurationMmSs(rem)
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
                if (FocusShieldVpnService.status.value.vpnActive) {
                    I18n.t(lang, "focus_shield_on")
                } else {
                    I18n.t(lang, "focus_remaining")
                }
            )
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setContentIntent(openIntent)
            .addAction(0, I18n.t(lang, "focus_stop"), stopIntent)
            .build()
    }

    private fun postNudgeNotification(msg: OverlayMessage) {
        if (!PermissionsHelper.hasNotificationPermission(this)) return
        val openIntent = PendingIntent.getActivity(
            this,
            2,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val notif = NotificationCompat.Builder(this, CHANNEL_NUDGE)
            .setSmallIcon(R.drawable.ic_stat_pet)
            .setContentTitle(msg.title)
            .setContentText(msg.body)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(openIntent)
            .build()
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIF_ID_NUDGE, notif)
    }

    private fun ensureChannels() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val sessionCh = NotificationChannel(
            CHANNEL_SESSION,
            getString(R.string.notif_channel_session),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = getString(R.string.notif_channel_session_desc)
            setShowBadge(false)
        }
        val nudgeCh = NotificationChannel(
            CHANNEL_NUDGE,
            getString(R.string.notif_channel_nudge),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = getString(R.string.notif_channel_nudge_desc)
        }
        nm.createNotificationChannel(sessionCh)
        nm.createNotificationChannel(nudgeCh)
    }

    companion object {
        const val ACTION_START = "io.github.adnanbkz.popout.session.START"
        const val ACTION_STOP = "io.github.adnanbkz.popout.session.STOP"
        const val EXTRA_FROM_SHIELD = "extra_from_shield"

        private const val CHANNEL_SESSION = "popout_focus_session"
        private const val CHANNEL_NUDGE = "popout_companion_nudge"
        private const val NOTIF_ID_SESSION = 1001
        private const val NOTIF_ID_NUDGE = 1002

        fun start(context: Context) {
            val intent = Intent(context, FocusSessionService::class.java).apply {
                action = ACTION_START
            }
            ContextCompat.startForegroundService(context, intent)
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
