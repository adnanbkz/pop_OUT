package io.github.adnanbkz.popout.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.SessionClock
import io.github.adnanbkz.popout.core.SessionHonesty
import io.github.adnanbkz.popout.core.voice.Durations
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.PetMessage
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.IconButton
import io.github.adnanbkz.popout.ui.kit.ButtonKind
import io.github.adnanbkz.popout.ui.kit.PixelButton
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.ignoresDoubleTaps
import io.github.adnanbkz.popout.ui.kit.tr
import io.github.adnanbkz.popout.ui.today.Answers
import io.github.adnanbkz.popout.ui.today.answersInApp
import io.github.adnanbkz.popout.ui.today.rememberSessionNow

/** Today has the whole name of the task; a strip is not the place for a long one. */
private const val TASK_LINES = 2

/** The session on the other tabs: the time, what the pet asks, and the way back to it. */
@Composable
fun SessionStrip(session: FocusSession, preset: Preset, message: PetMessage?, idlePauseSec: Int, actions: AppActions, onOpen: () -> Unit) {
    val now by rememberSessionNow(session, SessionClock.moves(session, preset, session.lastTickElapsedMs))
    val breakLeft = SessionClock.breakLeftSec(session, now)
    val state = when {
        breakLeft != null -> tr("breakLeft")
        session.isPaused -> tr("status_paused")
        SessionHonesty.clockStopped(session, preset, now) -> tr("clockStopped")
        else -> session.task
    }
    val asks = message?.takeIf { it.answersInApp.isNotEmpty() }
    val touch = remember { MutableInteractionSource() }
    Column(Modifier.fillMaxWidth().background(Retro.palette.well).padding(horizontal = 16.dp)) {
        Row(
            Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = 52.dp)
                .ignoresDoubleTaps()
                .clickable(touch, indication = null, role = Role.Button, onClick = onOpen)
                .padding(vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            PixelIcon(if (session.isOnBreak(now)) PixelIcon.PAUSE else PixelIcon.CLOCK)
            Words(
                Durations.clock(breakLeft ?: SessionClock.leftSec(session, preset, now, idlePauseSec)),
                style = Retro.letters.heading
            )
            Hint(state, Modifier.weight(1f), maxLines = TASK_LINES)
            PixelIcon(PixelIcon.NEXT)
        }
        if (asks != null) {
            Column(Modifier.padding(bottom = 10.dp).semantics { liveRegion = LiveRegionMode.Polite }) {
                Words(asks.text)
                Answers(asks, preset, actions)
            }
        }
    }
}

/** The time ran out while they were on another tab. With pop_OUT in front no notification says it. */
@Composable
fun FinishedStrip(task: String, onOpen: () -> Unit) {
    val touch = remember { MutableInteractionSource() }
    Row(
        Modifier
            .fillMaxWidth()
            .background(Retro.palette.well)
            .defaultMinSize(minHeight = 52.dp)
            .ignoresDoubleTaps()
            .clickable(touch, indication = null, role = Role.Button, onClick = onOpen)
            .semantics { liveRegion = LiveRegionMode.Polite }
            .padding(horizontal = 16.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        PixelIcon(PixelIcon.CLOCK)
        // One under the other: side by side, the words left the task room for a single letter.
        Column(Modifier.weight(1f)) {
            Words(tr("status_done"), style = Retro.letters.heading)
            if (task.isNotEmpty()) Hint(task, maxLines = TASK_LINES)
        }
        PixelIcon(PixelIcon.NEXT)
    }
}

/** After an update: there are many more pets now. Said once. [mine]: theirs is one they brought. */
@Composable
fun NewPetsStrip(count: Int, mine: Boolean, onSee: () -> Unit, onClose: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().background(Retro.palette.well).padding(start = 16.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Words(if (mine) tr("newPetsMine", "n" to count) else tr("newPets", "n" to count), Modifier.weight(1f))
        PixelButton(tr("newPetsSee"), onSee, tiny = true)
        IconButton(PixelIcon.CLOSE, tr("close"), onClose, kind = ButtonKind.PLAIN)
    }
}
