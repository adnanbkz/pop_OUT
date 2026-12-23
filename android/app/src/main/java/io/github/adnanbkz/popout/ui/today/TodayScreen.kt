package io.github.adnanbkz.popout.ui.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import io.github.adnanbkz.popout.core.SessionClock
import io.github.adnanbkz.popout.core.PresetRules
import io.github.adnanbkz.popout.core.SessionHonesty
import io.github.adnanbkz.popout.core.pets.Pet
import io.github.adnanbkz.popout.core.pets.PetPose
import io.github.adnanbkz.popout.core.voice.PetEvent
import io.github.adnanbkz.popout.model.DayTask
import io.github.adnanbkz.popout.model.FinishAnswer
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.PetMessage
import io.github.adnanbkz.popout.model.SessionSummary
import io.github.adnanbkz.popout.model.ShieldRuntimeStatus
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.ui.AppActions
import io.github.adnanbkz.popout.ui.kit.Stage
import io.github.adnanbkz.popout.ui.kit.tr
import java.time.LocalDate

/** The first screen: the pet and the task. It changes with the session: before, during and after. */
@Composable
fun TodayScreen(
    state: PersistedState,
    session: FocusSession,
    message: PetMessage?,
    pet: Pet,
    tasks: List<DayTask>,
    today: LocalDate,
    permissions: PermissionSnapshot,
    shield: ShieldRuntimeStatus,
    actions: AppActions
) {
    val summary = session.completedSummary
    val onPat = { actions.petSays(PetEvent.Pat) }
    when {
        session.active -> During(state, session, message, pet, permissions, shield, onPat, actions)
        summary != null -> {
            val part = afterPart(summary, session, actions)
            Stage(scene = { modifier, inset -> PetScene(pet, part, message, inset, onPat, modifier) }) {
                After(summary, session, actions)
            }
        }
        else -> {
            val part = PetPart("hello", pose = "idle", once = "wave") { actions.line(PetEvent.Hello) }
            Stage(scene = { modifier, inset -> PetScene(pet, part, message, inset, onPat, modifier) }) {
                Before(state, tasks, today, actions)
            }
        }
    }
}

@Composable
private fun During(
    state: PersistedState,
    session: FocusSession,
    message: PetMessage?,
    pet: Pet,
    permissions: PermissionSnapshot,
    shield: ShieldRuntimeStatus,
    onPat: () -> Unit,
    actions: AppActions
) {
    val preset = PresetRules.sessionPreset(state, session)
    val moves = SessionClock.moves(session, preset, session.lastTickElapsedMs)
    val now by rememberSessionNow(session, moves)
    val onBreak = session.isOnBreak(now)
    val stopped = SessionHonesty.clockStopped(session, preset, now)
    val paused = tr("homePaused")
    val part = PetPart(
        why = when {
            onBreak -> "paused"
            session.focusedSec < 60 -> "start"
            else -> "working"
        },
        pose = PetPose.of(session, now)
    ) {
        when {
            onBreak -> paused
            session.focusedSec < 60 -> actions.line(PetEvent.Started(session.durationSec / 60))
            else -> actions.line(PetEvent.Working)
        }
    }
    val idlePause = state.settings.idlePauseSec
    Stage(scene = { modifier, inset ->
        PetScene(pet, part, message, inset, onPat, modifier) { small ->
            ClockBox(
                leftSec = SessionClock.leftSec(session, preset, now, idlePause),
                breakLeftSec = SessionClock.breakLeftSec(session, now),
                goalMin = session.durationSec / 60,
                paused = session.isPaused,
                stopped = stopped,
                small = small
            )
        }
    }) {
        SessionPanel(
            session = session,
            preset = preset,
            done = SessionClock.focusedMs(session, preset, now, idlePause) / (session.durationSec * 1_000f),
            onBreak = onBreak,
            stopped = stopped,
            message = message,
            permissions = permissions,
            shield = shield,
            actions = actions
        )
    }
}

@Composable
private fun afterPart(summary: SessionSummary, session: FocusSession, actions: AppActions): PetPart {
    val yes = summary.answer == FinishAnswer.YES
    return PetPart(
        why = "${session.startedAtMs}|${summary.completedAtMs}|$yes",
        pose = "idle",
        once = if (yes || summary.reachedGoal) "celebrate" else "wave"
    ) {
        when {
            yes -> actions.line(PetEvent.Finished)
            summary.reachedGoal -> actions.line(PetEvent.Done(summary.goalSec / 60))
            else -> actions.line(PetEvent.Stopped(summary.focusedSec / 60))
        }
    }
}
