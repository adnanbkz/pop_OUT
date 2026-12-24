package io.github.adnanbkz.popout.core.voice

import io.github.adnanbkz.popout.core.I18n
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.PetMessage
import io.github.adnanbkz.popout.model.Tone

/**
 * What the pet says and does when something happens. The words are in pets/voices; here we only
 * choose, with the same rules as desktop/src/shared/brain.ts. No network, no AI.
 */
class Brain(private val linesOf: (Lang) -> Lines, private val picker: LinePicker = LinePicker()) {

    /** Who speaks, about which task and how. */
    data class Scene(
        val lang: Lang,
        val task: String,
        val voice: String = "sunny",
        val tone: Tone = Tone.NORMAL,
        /** Name of the profile of the session, for "Always goes with ...". */
        val profile: String = ""
    )

    fun react(event: PetEvent, scene: Scene, nowMs: Long = 0L): PetMessage {
        val lang = scene.lang
        val task = apart(lang, scene.task.ifBlank { I18n.t(lang, "testTask") })
        fun say(pool: String, vararg vars: Pair<String, Any>): String =
            picker.pick(linesOf(lang).pool(scene.voice, pool), mapOf<String, Any>("task" to task) + vars)

        fun news(text: String, clip: String, showMs: Long) =
            PetMessage(text = text, clip = clip, showMs = showMs, createdAtMs = nowMs)

        return when (event) {
            is PetEvent.Astray -> astray(event, scene, ::say, nowMs)
            is PetEvent.Blocked -> PetMessage(
                text = picker.pick(BLOCKED_LINES.map { I18n.t(lang, it) }, mapOf("task" to task, "target" to apart(lang, event.target))),
                clip = "peek",
                about = if (event.breakJustEnded) I18n.t(lang, "breakIsOver") else null,
                answers = setOf(PetAnswer.FIVE_MINUTES, PetAnswer.JUST_ONCE),
                pkg = event.pkg,
                showMs = STAYS_MS,
                createdAtMs = nowMs
            )
            is PetEvent.Back -> news(say("back", "leftMin" to event.leftMin), "cheer", 4_000L)
            is PetEvent.BreakOver -> news(say("breakOver", "leftMin" to event.leftMin), "stretch", 8_000L)
            is PetEvent.PauseReminder -> news(say("pause", "minutes" to event.minutes), "peek", STAYS_MS)
                .copy(answers = setOf(PetAnswer.CARRY_ON, PetAnswer.STAY_PAUSED, PetAnswer.STOP))
            is PetEvent.Milestone ->
                news(say("milestone", "percent" to event.percent, "leftMin" to event.leftMin), "cheer", 5_000L)
            is PetEvent.Done -> news(say("done", "goalMin" to event.goalMin), "celebrate", 10_000L)
            PetEvent.Finished -> news(say("finished"), "celebrate", 10_000L)
            is PetEvent.Stopped -> news(stopped(event, scene, task), "wave", 7_000L)
            is PetEvent.Started -> news(say("start", "minutes" to event.minutes), "cheer", 5_000L)
            PetEvent.Hello -> news(say("hello"), "wave", 7_000L)
            PetEvent.Working -> news(say("working"), "work", 7_000L)
            PetEvent.Cheer -> news(say("motivate"), "wave", 7_000L)
            PetEvent.Pat -> news(say("pat"), "pat", 4_000L)
            PetEvent.Feed -> news(say("feed"), "eat", 4_000L)
            is PetEvent.Test -> news(say("test", "target" to apart(lang, event.target)), "tap", 6_000L)
        }
    }

    /** Before the first minute there is nothing to count: "those 0 min are yours" would sound like mockery. */
    private fun stopped(event: PetEvent.Stopped, scene: Scene, task: String): String {
        val lines = linesOf(scene.lang).pool(scene.voice, "stopped")
        val fit = if (event.focusedMin > 0) lines else lines.filterNot { "{focusedMin}" in it }.ifEmpty { lines }
        return picker.pick(fit, mapOf("task" to task, "focusedMin" to event.focusedMin))
    }

    private fun astray(
        event: PetEvent.Astray,
        scene: Scene,
        say: (String, Array<out Pair<String, Any>>) -> String,
        nowMs: Long
    ): PetMessage {
        val soft = scene.tone == Tone.SOFT
        val target = apart(scene.lang, event.target)
        val (pool, clip) = when {
            event.asks -> (if (event.reminders > 0) "firm" else "unsure") to "curious"
            event.reminders > 1 && !soft -> "firm" to "upset"
            event.reminders > 0 -> "firm" to "point"
            event.focusedMin >= LONG_FOCUS_MIN && event.visits == 1 -> "tired" to "stretch"
            event.visits >= 3 && !soft -> "repeat" to "point"
            else -> "distracted" to "tap"
        }
        return PetMessage(
            text = say(
                pool,
                arrayOf("target" to target, "visits" to event.visits, "focusedMin" to event.focusedMin)
            ),
            clip = clip,
            about = I18n.t(
                scene.lang, "aboutAstray",
                "target" to target, "time" to Durations.short(scene.lang, event.awaySec).replace(' ', '\u00A0')
            ),
            answers = setOf(PetAnswer.TAKE_ME_BACK, PetAnswer.FIVE_MINUTES, PetAnswer.FOR_THE_TASK, PetAnswer.ALWAYS_ALLOW),
            pkg = event.pkg,
            showMs = STAYS_MS,
            createdAtMs = nowMs
        )
    }

    /**
     * The name of an app or a task, as a thing apart from the sentence around it. In Arabic, "YouTube" would
     * otherwise drag the number next to it along, and turn a line that begins with it around. The marks are invisible.
     */
    private fun apart(lang: Lang, name: String): String = if (lang.isRtl) "\u2068$name\u2069" else name

    companion object {
        /**
         * A question normally goes when the person answers or goes back to work. This only makes sure
         * that a missed event can't leave it over their apps for ever.
         */
        const val STAYS_MS = 90_000L
        private const val LONG_FOCUS_MIN = 50

        /** Ours and not those of pets/voices, which say that a window was minimized. */
        private val BLOCKED_LINES = listOf("blockedLine1", "blockedLine2", "blockedLine3")
    }
}

/** The words on an answer's button; [profile] is the name of the session's profile. */
fun PetAnswer.label(lang: Lang, profile: String): String = I18n.t(lang, key, "preset" to profile)

/** Lengths of time in words, in the app's language. */
object Durations {

    /** "40 s" under a minute and a half, whole minutes after that. */
    fun short(lang: Lang, seconds: Int): String =
        if (seconds < 90) I18n.t(lang, "seconds", "n" to seconds.coerceAtLeast(0)) else minutes(lang, seconds / 60)

    /** "25 min", "2 h", "1 h 5 min". */
    fun minutes(lang: Lang, minutes: Int): String {
        val total = minutes.coerceAtLeast(0)
        val h = total / 60
        val m = total % 60
        return when {
            h == 0 -> I18n.t(lang, "minutesShort", "n" to m)
            m == 0 -> I18n.t(lang, "durationHours", "h" to h)
            else -> I18n.t(lang, "durationHoursMinutes", "h" to h, "m" to m)
        }
    }

    /** mm:ss for the big clock. */
    fun clock(seconds: Int): String {
        val s = seconds.coerceAtLeast(0)
        return "${s / 60}:${(s % 60).toString().padStart(2, '0')}"
    }
}
