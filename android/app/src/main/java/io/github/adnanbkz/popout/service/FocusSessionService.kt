package io.github.adnanbkz.popout.service

import android.app.AlarmManager
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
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
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleService
import androidx.lifecycle.lifecycleScope
import io.github.adnanbkz.popout.R
import io.github.adnanbkz.popout.core.Confirmations
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.NudgeRouting
import io.github.adnanbkz.popout.core.ServiceAction
import io.github.adnanbkz.popout.core.SessionNotices
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.PetMessage
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

private fun Context.isScreenInteractive(): Boolean =
    (getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isInteractive ?: true

internal fun Context.isPhoneLocked(): Boolean =
    (getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager)?.isKeyguardLocked == true

/** The screen is on and past its lock. */
internal fun Context.isInUse(): Boolean = isScreenInteractive() && !isPhoneLocked()

/**
 * Event & deadline-driven foreground focus service:
 * - Listens to ACTION_SCREEN_OFF / ACTION_SCREEN_ON / ACTION_USER_PRESENT. On screen off it banks
 *   the time up to that moment and stops waking up (0% CPU) until the screen is back on.
 * - Sleeps to exact FocusEngine.nextWakeDelayMs() deadlines (break end, grace expiry, repeat
 *   nudge, milestone, minute change, session completion) instead of waking every second. At a lit
 *   lock screen nothing is due: the unlock wakes it.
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
    private var endCountsFromMs = 0L
    private var disarmJob: Job? = null
    // What the notification on show asks, to take it away once there is nothing left to answer.
    private var asked: PetMessage? = null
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
                    val locked = intent.action == Intent.ACTION_SCREEN_ON && isPhoneLocked()
                    AppRuntime.resumeAfterScreenOn(locked)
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
        // A pet that follows the phone's light or dark mode changes with it.
        AppRuntime.showPetIfMissing()
    }

    override fun onCreate() {
        super.onCreate()
        AppRuntime.ensureInit(this)
        AppRuntime.onServiceBegins(this)
        ensureChannels(this)
        registerScreenReceiver()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        val running = AppRuntime.session.value
        if (intent != null && running.active && intent.getLongExtra(EXTRA_SESSION, running.startedAtMs) != running.startedAtMs) {
            // A button of the notification of an earlier session.
            return if (watchingSession) START_STICKY else beginSession()
        }
        when (intent?.action) {
            ACTION_STOP -> {
                // The second tap of a quick double one: nobody has read "Tap again to stop" yet.
                if (SystemClock.elapsedRealtime() < endCountsFromMs) return START_STICKY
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
                // The notification's "I'm stopping". The shade is the easiest place for a stray tap
                // and a notification button can't be held, so the first tap only turns it into
                // "Tap again to stop" for a few seconds; that button sends ACTION_STOP.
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
                if (intent.action == ACTION_BREAK) AppRuntime.takeBreak(5) else AppRuntime.endBreak()
                return if (watchingSession) START_STICKY else beginSession()
            }
            ACTION_ANSWER -> {
                // One of the answers on a reminder's notification.
                if (!AppRuntime.session.value.active) {
                    stopSchedulerAndService()
                    return START_NOT_STICKY
                }
                PetAnswer.entries.firstOrNull { it.name == intent.getStringExtra(EXTRA_ANSWER) }
                    ?.let { AppRuntime.answerNotice(it, intent.getStringExtra(EXTRA_PKG)) }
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
        setBreakAlarm(null)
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
        // A break started or ended, or the clock stopped or went on (from the app, the pet or the
        // notification): show it right away. This reacts to session changes only; it never polls.
        lifecycleScope.launch {
            AppRuntime.session
                .map { Triple(it.active, it.breakUntilElapsedMs, AppRuntime.clockStopped()) }
                .distinctUntilChanged()
                .collect {
                    setBreakAlarm(FocusEngine.breakAlarmAt(AppRuntime.session.value, AppRuntime.now().elapsedMs))
                    clearAnsweredNotice()
                    refreshSessionNotification()
                    FocusTileService.requestUpdate(this@FocusSessionService)
                }
        }
    }

    /**
     * Wakes the phone once, when the break ends; null for no break. This kind of alarm, with a
     * listener inside the app, needs no permission on any version of Android.
     */
    private fun setBreakAlarm(atElapsedMs: Long?) {
        val alarms = getSystemService(Context.ALARM_SERVICE) as AlarmManager
        alarms.cancel(breakAlarm)
        if (atElapsedMs == null) return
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
        // Given back meanwhile, perhaps. That it was taken away is noticed by the checks themselves.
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
                clearAnsweredNotice()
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
                    nowElapsedMs = AppRuntime.now().elapsedMs,
                    locked = !AppRuntime.inUse
                )
                // A forgotten pause that was already mentioned: nothing to wait for until they are back.
                if (sleepMs <= 0L || sleepMs == FocusEngine.NO_DEADLINE) break
                delay(sleepMs)
            }
        }
    }

    /** The parts of a tick that need a Service: notifications and bringing pop_OUT to the front. */
    private fun handleServiceEffects(effects: List<TickEffect>) {
        for (effect in effects) {
            val actions = actionsFor(this, effect)
            if (ServiceAction.BRING_TO_FRONT in actions) bringPopOutToFront()
            asked = postNotice(this, effect, actions) ?: asked
        }
    }

    /** Shows "Tap again to stop" on the notification, and goes back to "I'm stopping" after a while. */
    private fun armNotificationEnd() {
        if (!endArmed) endCountsFromMs = SystemClock.elapsedRealtime() + Confirmations.NOTIFICATION_END_LEAST_MS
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
        val now = AppRuntime.now()
        val notice = SessionNotices.of(s, now.elapsedMs, now.wallMs, endArmed, AppRuntime.clockStopped())
        val key = "${notice.key}|${s.tracking}|${FocusShieldVpnService.status.value.vpnActive}|${AppRuntime.state.value.settings.lang}"
        if (key == lastNotifKey) return
        lastNotifKey = key
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIF_ID_SESSION, buildSessionNotification())
    }

    /** Only called with overlay permission, which is what lets Android allow this launch. */
    private fun bringPopOutToFront() {
        try {
            startActivity(SessionNotification.openToday(this))
        } catch (_: Exception) {
            // Some phones still refuse; the pet's bubble on top of the blocked app remains.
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
        now = AppRuntime.now(),
        endArmed = endArmed,
        clockStopped = AppRuntime.clockStopped()
    )

    /** Back at work, in another app, or the pause ended: the question has nothing left to ask. */
    private fun clearAnsweredNotice() {
        if (asked?.isOver(AppRuntime.session.value, AppRuntime.now().elapsedMs) != true) return
        asked = null
        clearNudgeNotice(this)
    }

    companion object {
        const val ACTION_START = "io.github.adnanbkz.popout.session.START"
        const val ACTION_STOP = "io.github.adnanbkz.popout.session.STOP"
        const val ACTION_END_TAP = "io.github.adnanbkz.popout.session.END_TAP"
        const val ACTION_WAKE = "io.github.adnanbkz.popout.session.WAKE"
        const val ACTION_BREAK = "io.github.adnanbkz.popout.session.BREAK"
        const val ACTION_RESUME = "io.github.adnanbkz.popout.session.RESUME"
        const val ACTION_ANSWER = "io.github.adnanbkz.popout.session.ANSWER"
        const val EXTRA_ANSWER = "extra_answer"
        /** The app the question was about. */
        const val EXTRA_PKG = "extra_pkg"
        /** When the session of the notification began. */
        const val EXTRA_SESSION = "extra_session"

        internal const val CHANNEL_SESSION = "popout_focus_session"
        internal const val CHANNEL_NUDGE = "popout_companion_nudge"
        private const val BREAK_ALARM_TAG = "popout-break-over"
        private const val NOTIF_ID_SESSION = 1001
        // Nudges and App Shield notices (only while a session runs), and the end of a session (stays).
        internal const val NOTIF_ID_NUDGE = 1002
        internal const val NOTIF_ID_DONE = 1003

        /**
         * News without buttons, which goes by itself. Not the number of the nudges: Android 9 keeps the
         * time of a notice that was replaced, and then takes away whatever has its number.
         */
        internal const val NOTIF_ID_NEWS = 1004

        /** The end of a session keeps its own notice; every other one is a nudge or, with nothing to answer, news. */
        internal fun noticeIdFor(effect: TickEffect, message: PetMessage): Int = when {
            effect is TickEffect.SessionCompleted -> NOTIF_ID_DONE
            message.answers.isEmpty() -> NOTIF_ID_NEWS
            else -> NOTIF_ID_NUDGE
        }

        /** What [effect] needs besides the pet, with the phone as it is now. */
        private fun actionsFor(context: Context, effect: TickEffect): Set<ServiceAction> =
            NudgeRouting.actionsFor(
                effect,
                petEnabled = AppRuntime.petMayComeOut,
                canDrawOverlays = PermissionsHelper.hasOverlayPermission(context),
                // The pet is hidden behind the lock screen.
                screenOn = context.isInUse(),
                appInFront = AppRuntime.appInFront
            )

        /** Says [effect] in a notification if [actions] ask for one, and gives back what it says; null if nothing was posted. */
        private fun postNotice(context: Context, effect: TickEffect, actions: Set<ServiceAction>): PetMessage? {
            val quiet = ServiceAction.NOTIFY_QUIETLY in actions
            if (!quiet && ServiceAction.NOTIFY !in actions) return null
            if (!PermissionsHelper.hasNotificationPermission(context)) return null
            val message = AppRuntime.messageFor(effect) ?: return null
            val notice = SessionNotification.reminder(
                context = context,
                effect = effect,
                message = message,
                session = AppRuntime.session.value,
                lang = AppRuntime.state.value.settings.lang,
                profile = AppRuntime.profileName(),
                wayBack = AppRuntime.wayBack(context),
                quiet = quiet
            )
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val id = noticeIdFor(effect, message)
            // The pet says one thing at a time: a nudge takes the place of the news, and the other way round.
            if (id != NOTIF_ID_DONE) nm.cancel(if (id == NOTIF_ID_NEWS) NOTIF_ID_NUDGE else NOTIF_ID_NEWS)
            nm.notify(id, notice)
            return message
        }

        /**
         * The goal can also be reached by a step that isn't one of the checks here, because each one counts
         * the last seconds first: the screen going off, a break, "I'm stopping". The end is told then too.
         */
        internal fun announceEnd(context: Context, effects: List<TickEffect>) {
            val end = effects.firstOrNull { it is TickEffect.SessionCompleted } ?: return
            postNotice(context, end, actionsFor(context, end))
        }

        /**
         * Removes the nudge or App Shield notice ("YouTube, 40 s off task"). It only makes sense while the
         * session runs and the user is away from pop_OUT, so this runs when the session ends and when
         * pop_OUT comes back to the screen. The end-of-session notice stays.
         */
        fun clearNudgeNotice(context: Context) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(NOTIF_ID_NUDGE)
            nm.cancel(NOTIF_ID_NEWS)
        }

        /**
         * Removes the end-of-session notice. It can repeat the last session summary (task and
         * minutes), so "Delete my diary" removes it along with the summary.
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
