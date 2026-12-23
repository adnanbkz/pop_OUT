package io.github.adnanbkz.popout.ui.today

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.Timeline
import io.github.adnanbkz.popout.core.voice.Durations
import io.github.adnanbkz.popout.model.FinishAnswer
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.SessionSummary
import io.github.adnanbkz.popout.model.StretchKind
import io.github.adnanbkz.popout.ui.AppActions
import io.github.adnanbkz.popout.ui.kit.ButtonKind
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.PixelButton
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.StoryBar
import io.github.adnanbkz.popout.ui.kit.Title
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.tr

/** After a session: whether the task is finished, and how it really went. */
@Composable
internal fun ColumnScope.After(summary: SessionSummary, session: FocusSession, actions: AppActions) {
    val task = summary.task.ifBlank { tr("testTask") }
    if (summary.answer == FinishAnswer.PENDING) {
        Title(tr("finishAsk", "task" to task))
        HowItWent(summary)
        PixelButton(
            tr("finishYes"), { actions.answerFinish(FinishAnswer.YES) }, Modifier.fillMaxWidth(),
            kind = ButtonKind.GOOD, icon = PixelIcon.CHECK, big = true
        )
        PixelButton(tr("finishAlmost"), { actions.carryOnFor(MORE_MIN) }, Modifier.fillMaxWidth())
        PixelButton(tr("finishLater"), { actions.answerFinish(FinishAnswer.LATER) }, Modifier.fillMaxWidth())
        return
    }
    val done = summary.answer == FinishAnswer.YES
    Title(if (done) tr("endDone", "task" to task) else tr("endStopped"))
    if (!done) Hint(task)
    val minutes = summary.focusedSec / 60
    Words(if (minutes > 0) tr("endSaved", "min" to Durations.minutes(Retro.lang, minutes)) else tr("endTooShort"))
    HowItWent(summary)
    PixelButton(tr("endOk"), actions::closeSummary, Modifier.fillMaxWidth(), kind = ButtonKind.MAIN, big = true)
    if (!done && !summary.reachedGoal) {
        PixelButton(tr("endShort"), { actions.carryOnFor(MORE_MIN) }, Modifier.fillMaxWidth())
    }
}

/** Honest numbers: the bar of the session, the detours, and the minutes nobody could check. */
@Composable
private fun HowItWent(summary: SessionSummary) {
    val lang = Retro.lang
    val offSec = (Timeline.totalMs(summary.timeline, StretchKind.OFF) / 1_000L).toInt()
    val off = Durations.short(lang, offSec)
    // With nothing to look at, "on track 100%" would be a guess.
    val watched = summary.untrackedSec < summary.focusedSec || summary.distractCount > 0
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (watched) Timeline.recapOf(summary.timeline)?.let { recap ->
            val told = tr("storyLabel", "on" to recap.focusPct, "off" to recap.offPct, "away" to recap.awayPct)
            StoryBar(recap.parts, Modifier.semantics { contentDescription = told })
            Hint(told)
        }
        // An app they said was for the task isn't a detour, but the clock did stop there meanwhile.
        val stopped = summary.distractCount == 0 && offSec > 0
        if (watched && !stopped) {
            Hint(
                when (summary.distractCount) {
                    0 -> tr("neverAway")
                    1 -> tr("wentAwayOnce", "time" to off)
                    else -> tr("wentAway", "n" to summary.distractCount, "min" to off)
                }
            )
        }
        val untracked = summary.untrackedSec / 60
        if (untracked > 0) Hint(tr("timerOnlyDone", "min" to Durations.minutes(lang, untracked)))
    }
}

private const val MORE_MIN = 10
