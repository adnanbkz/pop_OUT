package io.github.adnanbkz.popout.service

import android.app.AlarmManager
import android.app.KeyguardManager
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
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleService
import androidx.lifecycle.lifecycleScope
import io.github.adnanbkz.popout.MainActivity
import io.github.adnanbkz.popout.R
import io.github.adnanbkz.popout.core.Confirmations
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.NoticeAction
import io.github.adnanbkz.popout.core.NudgeRouting
import io.github.adnanbkz.popout.core.ServiceAction
import io.github.adnanbkz.popout.core.SessionNotices
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang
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
 * - One alarm, set only during a break, says that it is over when the screen is off by then.
 * - The work itself (reading app switches, banking time) happens in AppRuntime.runTick, with the
 *   system queries off the main thread.
 * - Stops itself as soon as the session is no longer active, and picks a session back up after
 *   Android restarts the service.
 */
class FocusSessionService : LifecycleService() {

    private var schedulerJob: Job? = null
    private var lastNotifKey: String? = null
    // The notification's End was tapped once and waits for a second tap (see ACTION_END_TAP).
    private var endArmed = false
    private var disarmJob: Job? = null
    private var receiverRegistered = false
    private var watchingSession = false

    // The listener kind of alarm: it needs no permission and goes away with the service.
    private val breakAlarm = AlarmManager.OnAlarmListener { onBreakAlarm() }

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
            ACTION_END_TAP -> {
                // The notification's "End Session". The shade is the easiest place for a stray tap
                // and a notification button can't be held, so the first tap only turns it into
                // "Tap again to end" for a few seconds; that button sends ACTION_STOP.
                if (!AppRuntime.session.value.active) {
                    stopSchedulerAndService()
                    return START_NOT_STICKY
                }
                val result = if (watchingSession) START_STICKY else beginSession()
                armNotificationEnd()
                return result
            }
            ACTION_BREAK, ACTION_RESUME -> {
                // From the notification's buttons.
                if (!AppRuntime.session.value.active) {
                    stopSchedulerAndService()
                    return START_NOT_STICKY
                }
                disarmNotificationEnd()
                if (intent.action == ACTION_BREAK) AppRuntime.startBreak5m() else AppRuntime.endBreak()
                return if (watchingSession) START_STICKY else beginSession()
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
        disarmJob?.cancel()
        disarmJob = null
        setBreakAlarm(0L)
        clearNudgeNotice(this)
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
        // A break started or ended (from the app, the pet or the notification): show it right
        // away. This reacts to session changes only; it never polls.
        lifecycleScope.launch {
            AppRuntime.session
                .map { it.active to it.breakUntilElapsedMs }
                .distinctUntilChanged()
                .collect { (active, breakUntil) ->
                    setBreakAlarm(if (active) breakUntil else 0L)
                    refreshSessionNotification()
                    FocusTileService.requestUpdate(this@FocusSessionService)
                }
        }
    }

    /** Wakes the phone once, when the break ends. [atElapsedMs] 0 means no break: cancel it. */
    private fun setBreakAlarm(atElapsedMs: Long) {
        val alarms = getSystemService(Context.ALARM_SERVICE) as AlarmManager
        alarms.cancel(breakAlarm)
        if (atElapsedMs <= AppRuntime.now().elapsedMs) return
        alarms.setExact(
            AlarmManager.ELAPSED_REALTIME_WAKEUP, atElapsedMs, BREAK_ALARM_TAG, breakAlarm, Handler(Looper.getMainLooper())
        )
    }

    private fun onBreakAlarm() {
        // With the screen on the scheduler wakes at the same moment and also knows the app in front.
        if (isScreenInteractive()) {
            if (AppRuntime.session.value.active) armDeadlineScheduler()
            return
        }
        AppRuntime.endBreakWithScreenOff()?.let { handleServiceEffects(it.effects) }
        refreshSessionNotification()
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
        // The pet is hidden behind the lock screen.
        val screenOn = isScreenInteractive() &&
            (getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager)?.isKeyguardLocked != true
        for (effect in effects) {
            val actions = NudgeRouting.actionsFor(effect, petEnabled, canDrawOverlays, screenOn)
            val shieldApp = (effect as? TickEffect.EnforceAppShield)?.appLabel
            if (ServiceAction.BRING_TO_FRONT in actions) bringPopOutToFront(shieldApp)
            if (ServiceAction.NOTIFY in actions) {
                val message = when (effect) {
                    is TickEffect.ShowOverlay -> effect.message
                    is TickEffect.EnforceAppShield -> effect.message
                    is TickEffect.BreakOver -> effect.message
                    is TickEffect.SessionCompleted -> effect.message
                    else -> null
                }
                message?.let { postNudgeNotification(it, shieldApp, noticeIdFor(effect)) }
            }
        }
    }

    /** Shows "Tap again to end" on the notification, and goes back to "End Session" after a while. */
    private fun armNotificationEnd() {
        endArmed = true
        refreshSessionNotification()
        disarmJob?.cancel()
        // One delayed step, not a loop: it runs once, then the job is done.
        disarmJob = lifecycleScope.launch {
            delay(Confirmations.NOTIFICATION_END_WINDOW_MS)
            disarmJob = null
            disarmNotificationEnd()
        }
    }

    private fun disarmNotificationEnd() {
        disarmJob?.cancel()
        disarmJob = null
        if (!endArmed) return
        endArmed = false
        refreshSessionNotification()
    }

    /** Re-posts the ongoing notification only when what it shows has changed. */
    private fun refreshSessionNotification() {
        val s = AppRuntime.session.value
        if (!s.active) return
        val notice = SessionNotices.of(s, SystemClock.elapsedRealtime(), System.currentTimeMillis(), endArmed)
        val key = "${notice.key}|${s.tracking}|${FocusShieldVpnService.status.value.vpnActive}|${AppRuntime.state.value.settings.lang}"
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
        disarmJob?.cancel()
        disarmJob = null
        endArmed = false
        lastNotifKey = null
        // A nudge or App Shield notice is about a session that is over now.
        clearNudgeNotice(this)
        stopForeground(STOP_FOREGROUND_REMOVE)
        FocusTileService.requestUpdate(this)
        stopSelf()
    }

    private fun buildSessionNotification(): Notification = SessionNotification.build(
        context = this,
        session = AppRuntime.session.value,
        lang = AppRuntime.state.value.settings.lang,
        vpnActive = FocusShieldVpnService.status.value.vpnActive,
        nowElapsedMs = SystemClock.elapsedRealtime(),
        nowWallMs = System.currentTimeMillis(),
        endArmed = endArmed
    )

    /** [shieldApp] is set for App Shield: tapping then opens pop_OUT's "back to focus" card. */
    private fun postNudgeNotification(msg: OverlayMessage, shieldApp: String?, id: Int) {
        if (!PermissionsHelper.hasNotificationPermission(this)) return
        val openIntent = PendingIntent.getActivity(
            this,
            // Its own request code, so the end-of-session notice never overwrites the shield's extras.
            if (id == NOTIF_ID_DONE) 7 else 2,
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
        nm.notify(id, notif)
    }

    companion object {
        const val ACTION_START = "io.github.adnanbkz.popout.session.START"
        const val ACTION_STOP = "io.github.adnanbkz.popout.session.STOP"
        const val ACTION_END_TAP = "io.github.adnanbkz.popout.session.END_TAP"
        const val ACTION_WAKE = "io.github.adnanbkz.popout.session.WAKE"
        const val ACTION_BREAK = "io.github.adnanbkz.popout.session.BREAK"
        const val ACTION_RESUME = "io.github.adnanbkz.popout.session.RESUME"
        const val EXTRA_FROM_SHIELD = "extra_from_shield"
        const val EXTRA_SHIELD_APP = "extra_shield_app"

        internal const val CHANNEL_SESSION = "popout_focus_session"
        private const val CHANNEL_NUDGE = "popout_companion_nudge"
        private const val BREAK_ALARM_TAG = "popout-break-over"
        private const val NOTIF_ID_SESSION = 1001
        // Nudges and App Shield notices (only while a session runs), and the end of a session (stays).
        internal const val NOTIF_ID_NUDGE = 1002
        internal const val NOTIF_ID_DONE = 1003

        /** The end of a session keeps its own notice; every other notice is a nudge. */
        internal fun noticeIdFor(effect: TickEffect): Int =
            if (effect is TickEffect.SessionCompleted) NOTIF_ID_DONE else NOTIF_ID_NUDGE

        /**
         * Removes the nudge or App Shield notice ("Blocked YouTube…"). It only makes sense while the
         * session runs and the user is away from pop_OUT, so this runs when the session ends and when
         * pop_OUT comes back to the screen. The end-of-session notice stays.
         */
        fun clearNudgeNotice(context: Context) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(NOTIF_ID_NUDGE)
        }

        /**
         * Removes the end-of-session notice. It can repeat the last session summary ("You put in
         * 25m on Essay"), so "Delete focus history" removes it along with the summary.
         */
        fun clearDoneNotice(context: Context) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(NOTIF_ID_DONE)
        }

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

/**
 * The ongoing session notification: task and minutes left, a progress bar, and Break (or Resume)
 * and End buttons. During a break Android counts the break down by itself. Tapping opens pop_OUT.
 * End takes two taps ([endArmed] is the state between them).
 */
internal object SessionNotification {

    fun build(
        context: Context,
        session: FocusSession,
        lang: Lang,
        vpnActive: Boolean,
        nowElapsedMs: Long,
        nowWallMs: Long,
        endArmed: Boolean = false
    ): Notification {
        val notice = SessionNotices.of(session, nowElapsedMs, nowWallMs, endArmed)
        val timeText = "${notice.remainingMin} ${I18n.t(lang, "focus_minutes")}"
        val taskTitle = session.task.ifBlank { I18n.t(lang, "nav_focus") }

        val openIntent = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val builder = NotificationCompat.Builder(context, FocusSessionService.CHANNEL_SESSION)
            .setSmallIcon(R.drawable.ic_stat_pet)
            .setContentTitle("$taskTitle · $timeText")
            .setContentText(
                when {
                    notice.onBreak -> I18n.t(lang, "notif_on_break")
                    vpnActive -> I18n.t(lang, "focus_shield_on")
                    !session.tracking -> I18n.t(lang, "focus_timer_only")
                    else -> I18n.t(lang, "focus_remaining")
                }
            )
            .setProgress(notice.progressMax, notice.progress, false)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setContentIntent(openIntent)

        val breakEnds = notice.breakEndsAtWallMs
        if (breakEnds != null) {
            builder.setWhen(breakEnds).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
        } else {
            builder.setShowWhen(false)
        }

        notice.actions.forEach { action ->
            val (label, serviceAction, requestCode) = when (action) {
                NoticeAction.BREAK -> Triple(I18n.t(lang, "focus_break_5m"), FocusSessionService.ACTION_BREAK, 4)
                NoticeAction.RESUME -> Triple(I18n.t(lang, "focus_end_break"), FocusSessionService.ACTION_RESUME, 5)
                NoticeAction.END -> Triple(I18n.t(lang, "focus_stop"), FocusSessionService.ACTION_END_TAP, 1)
                NoticeAction.CONFIRM_END -> Triple(I18n.t(lang, "notif_end_confirm"), FocusSessionService.ACTION_STOP, 6)
            }
            val pending = PendingIntent.getService(
                context,
                requestCode,
                Intent(context, FocusSessionService::class.java).setAction(serviceAction),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            )
            builder.addAction(0, label, pending)
        }
        return builder.build()
    }
}
