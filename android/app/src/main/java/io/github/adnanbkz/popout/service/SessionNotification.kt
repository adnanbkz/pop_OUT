package io.github.adnanbkz.popout.service

import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.net.Uri
import androidx.core.app.NotificationCompat
import io.github.adnanbkz.popout.MainActivity
import io.github.adnanbkz.popout.R
import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.core.NoticeAction
import io.github.adnanbkz.popout.core.SessionNotices
import io.github.adnanbkz.popout.core.TickEffect
import io.github.adnanbkz.popout.core.TimePoint
import io.github.adnanbkz.popout.core.voice.Durations
import io.github.adnanbkz.popout.core.voice.label
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.PetMessage

/** pop_OUT's notifications, in the same words as the app and the pet. */
internal object SessionNotification {

    private const val MAX_ANSWERS = 3

    /** News that ask for nothing leave the shade by themselves. */
    private const val NEWS_STAY_MS = 60_000L

    /** Opens the app on the Today screen, wherever it was. */
    fun openToday(context: Context): Intent =
        Intent(context, MainActivity::class.java)
            .addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
            )
            .putExtra(MainActivity.EXTRA_SHOW_TODAY, true)

    /**
     * The one that stays during a session: task, minutes left, a progress bar and the buttons.
     * During a break Android counts the break down by itself. Stopping takes two taps ([endArmed]
     * is the state between them).
     */
    fun build(
        context: Context,
        session: FocusSession,
        lang: Lang,
        vpnActive: Boolean,
        now: TimePoint,
        endArmed: Boolean = false,
        clockStopped: Boolean = false
    ): Notification {
        val notice = SessionNotices.of(session, now.elapsedMs, now.wallMs, endArmed, clockStopped)
        val left = I18n.t(lang, "minLeft", "min" to Durations.minutes(lang, notice.remainingMin))
        val waiting = notice.waitingKey?.let { I18n.t(lang, it) }
        val more = when {
            waiting != null -> left
            vpnActive -> I18n.t(lang, "blockCut")
            !session.tracking -> I18n.t(lang, "timerOnly")
            else -> null
        }
        val builder = NotificationCompat.Builder(context, FocusSessionService.CHANNEL_SESSION)
            .setSmallIcon(R.drawable.ic_stat_pet)
            .setContentTitle(session.task.ifBlank { I18n.t(lang, "status_focus") })
            // Folded, Android 16 hides the text to make room for the bar: what matters most goes in the
            // line at the top, which is always there.
            .setSubText(waiting ?: left)
            .setContentText(more)
            .setProgress(notice.progressMax, notice.progress, false)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setContentIntent(activity(context, 0, openToday(context)))

        val breakEnds = notice.breakEndsAtWallMs
        if (breakEnds != null) {
            builder.setWhen(breakEnds).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
        } else {
            builder.setShowWhen(false)
        }

        notice.actions.forEach { action ->
            val (key, order, code) = when (action) {
                NoticeAction.BREAK -> Triple("break5", FocusSessionService.ACTION_BREAK, 4)
                NoticeAction.RESUME -> Triple("resume", FocusSessionService.ACTION_RESUME, 5)
                NoticeAction.END -> Triple("stop", FocusSessionService.ACTION_END_TAP, 1)
                NoticeAction.CONFIRM_END -> Triple("tapAgainToStop", FocusSessionService.ACTION_STOP, 6)
            }
            builder.addAction(0, I18n.t(lang, key), service(context, code, Intent().setAction(order), session))
        }
        return builder.build()
    }

    /** What the pet would say if it could be seen, with its answers as buttons. [quiet] when it is saying it. */
    fun reminder(
        context: Context,
        effect: TickEffect,
        message: PetMessage,
        session: FocusSession,
        lang: Lang,
        profile: String,
        wayBack: Intent,
        quiet: Boolean = false
    ): Notification {
        val done = effect is TickEffect.SessionCompleted
        val title = when {
            done -> I18n.t(lang, "status_done")
            effect is TickEffect.BreakOver -> I18n.t(lang, "breakIsOver")
            else -> message.about ?: session.task.ifBlank { I18n.t(lang, "status_focus") }
        }
        val builder = NotificationCompat.Builder(context, FocusSessionService.CHANNEL_NUDGE)
            .setSmallIcon(R.drawable.ic_stat_pet)
            .setContentTitle(title)
            .setContentText(message.text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(message.text))
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            // App Shield re-checks every few seconds while the blocked app stays open: update the
            // notice quietly instead of buzzing each time.
            .setOnlyAlertOnce(effect is TickEffect.EnforceAppShield)
            .setSilent(quiet)
            // Its own request code, so the end-of-session notice and a reminder don't share intents.
            .setContentIntent(activity(context, if (done) 7 else 2, openToday(context)))
        if (message.answers.isEmpty() && !done) builder.setTimeoutAfter(NEWS_STAY_MS)

        // Stopping from the shade takes two taps, on the session's own notification.
        message.answers.filter { it != PetAnswer.STOP }.take(MAX_ANSWERS).forEach { answer ->
            // A service in the background may not open another app, but a button of a notification can.
            val pending = if (answer == PetAnswer.TAKE_ME_BACK) {
                activity(context, 8, wayBack)
            } else {
                val order = Intent().setAction(FocusSessionService.ACTION_ANSWER)
                    .putExtra(FocusSessionService.EXTRA_ANSWER, answer.name)
                    .putExtra(FocusSessionService.EXTRA_PKG, message.pkg)
                service(context, 10 + answer.ordinal, order, session)
            }
            // Up to Android 9 the buttons are in capitals and in one line: with these words the last one was cut.
            val short = answer == PetAnswer.FIVE_MINUTES && Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
            builder.addAction(0, if (short) Durations.minutes(lang, 5) else answer.label(lang, profile), pending)
        }
        return builder.build()
    }

    private fun activity(context: Context, code: Int, intent: Intent): PendingIntent =
        PendingIntent.getActivity(context, code, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    /**
     * The order says which session it is about, so that an old button does nothing in the next one. Android
     * keeps one order for each code and address: without its own, an old button would get the new one's.
     */
    private fun service(context: Context, code: Int, order: Intent, session: FocusSession): PendingIntent =
        PendingIntent.getService(
            context, code,
            order.setClass(context, FocusSessionService::class.java)
                .setData(Uri.fromParts("popout", "${session.startedAtMs}", order.getStringExtra(FocusSessionService.EXTRA_PKG)))
                .putExtra(FocusSessionService.EXTRA_SESSION, session.startedAtMs),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
}
