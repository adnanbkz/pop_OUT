package io.github.adnanbkz.popout.core.voice

import io.github.adnanbkz.popout.model.SessionSummary

/**
 * Something the pet reacts to. The engine says what happened; Brain chooses the words and what the
 * pet does. [target] is always an app's name.
 */
sealed interface PetEvent {

    /** The person has been in [target] past the grace period. */
    data class Astray(
        val target: String,
        val pkg: String,
        /** Ask instead of telling: the gentle tone, or the first reminder of a detour only through apps on neither list. */
        val asks: Boolean,
        /** Reminders already given in this detour. */
        val reminders: Int,
        /** Times this app took them away in this session, this one included. */
        val visits: Int,
        val focusedMin: Int,
        /** Time off the task in this detour. */
        val awaySec: Int
    ) : PetEvent

    data class Blocked(val target: String, val pkg: String, val breakJustEnded: Boolean = false) : PetEvent
    data class Back(val leftMin: Int) : PetEvent
    data class BreakOver(val leftMin: Int) : PetEvent
    data class PauseReminder(val minutes: Int) : PetEvent
    data class Milestone(val percent: Int, val leftMin: Int) : PetEvent
    data class Done(val goalMin: Int) : PetEvent

    /** The person said the task is finished before the time was up. */
    data object Finished : PetEvent
    data class Stopped(val focusedMin: Int) : PetEvent
    data class Started(val minutes: Int) : PetEvent
    data object Hello : PetEvent
    data object Working : PetEvent
    data object Cheer : PetEvent
    data object Pat : PetEvent
    data object Feed : PetEvent
    data class Test(val target: String) : PetEvent

    companion object {
        /** The task is done. Only before the time was up was there "time to spare". */
        fun finished(summary: SessionSummary): PetEvent = if (summary.reachedGoal) Done(summary.goalSec / 60) else Finished
    }
}
