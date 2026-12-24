package io.github.adnanbkz.popout.ui.today

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.SensitivePermission
import io.github.adnanbkz.popout.core.ShieldMode
import io.github.adnanbkz.popout.core.voice.Durations
import io.github.adnanbkz.popout.core.voice.label
import io.github.adnanbkz.popout.model.AppCategory
import io.github.adnanbkz.popout.model.BlockMode
import io.github.adnanbkz.popout.model.FocusSession
import io.github.adnanbkz.popout.model.PetAnswer
import io.github.adnanbkz.popout.model.PetMessage
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.model.ShieldRuntimeStatus
import io.github.adnanbkz.popout.service.PermissionSnapshot
import io.github.adnanbkz.popout.ui.AppActions
import io.github.adnanbkz.popout.ui.kit.BoxColours
import io.github.adnanbkz.popout.ui.kit.ButtonKind
import io.github.adnanbkz.popout.ui.kit.Corners
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.Meter
import io.github.adnanbkz.popout.ui.kit.PixelButton
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Strip
import io.github.adnanbkz.popout.ui.kit.Title
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.pixelBox
import io.github.adnanbkz.popout.ui.kit.tr
import kotlinx.coroutines.delay

/** Around the time in its box. */
internal val CLOCK_SIDES = 14.dp

/**
 * The clock of the pet's place. Next to the pet it has only [room] to itself: then it is just the
 * time, in the biggest letters that fit there, and the panel says the rest.
 */
@Composable
internal fun ClockBox(leftSec: Int, breakLeftSec: Int?, goalMin: Int, paused: Boolean, stopped: Boolean, room: Dp? = null) {
    val palette = Retro.palette
    val under = when {
        breakLeftSec != null -> tr("breakLeft")
        paused -> tr("status_paused")
        stopped -> tr("clockStopped")
        else -> tr("leftOf", "min" to Durations.minutes(Retro.lang, goalMin))
    }
    val shown = Durations.clock(breakLeftSec ?: leftSec)
    val name = "${tr("timeLeft")}: $shown, $under"
    val letters = Retro.letters
    val measurer = rememberTextMeasurer()
    val style = if (room == null) letters.number else {
        val inside = with(LocalDensity.current) { (room - CLOCK_SIDES * 2).toPx() }
        // As if all its digits were wide ones, or the letters would change with the time.
        val widest = shown.replace(Regex("\\d"), "0")
        listOf(letters.number, letters.heading).firstOrNull { measurer.measure(widest, it).size.width <= inside } ?: letters.body
    }
    Column(
        Modifier
            .pixelBox(BoxColours(fill = palette.bar), Corners.MEDIUM)
            .semantics(mergeDescendants = true) { contentDescription = name }
            .padding(horizontal = CLOCK_SIDES, vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Words(shown, style = style, ink = palette.warn)
        if (room == null) Words(under, style = letters.label, ink = palette.onBar, align = TextAlign.Center)
    }
}

/** During a session: the task, how much is done, and what can be done now. */
@Composable
internal fun ColumnScope.SessionPanel(
    session: FocusSession,
    preset: Preset,
    done: Float,
    onBreak: Boolean,
    stopped: Boolean,
    message: PetMessage?,
    permissions: PermissionSnapshot,
    shield: ShieldRuntimeStatus,
    actions: AppActions
) {
    var stopping by rememberSaveable { mutableStateOf(false) }
    // Carrying on and stopping are already the buttons below.
    message?.let { Answers(it, preset, actions, except = setOf(PetAnswer.CARRY_ON, PetAnswer.STOP)) }
    Title(session.task.ifBlank { tr("status_focus") })
    Where(session, onBreak, stopped)
    val progress = tr("progress")
    Meter(done, Modifier.semantics {
        contentDescription = progress
        progressBarRangeInfo = ProgressBarRangeInfo(done.coerceIn(0f, 1f), 0f..1f)
    })
    if (stopping) {
        AskToStop(onKeep = { stopping = false }) { reply ->
            stopping = false
            actions.stop(reply)
        }
    } else {
        Controls(onBreak, actions) { stopping = true }
    }
    if (!onBreak) WorkApps(preset, actions)
    NetworkStrip(session, preset, onBreak, permissions, shield, actions)
    if (!session.tracking) {
        Strip {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Hint(tr("timerOnlyHint"))
                PixelButton(tr("timerOnlyFix"), { actions.ask(SensitivePermission.USAGE_ACCESS) }, tiny = true)
            }
        }
    }
}

/** The pet asked something: the answers, as on its bubble outside the app. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Answers(message: PetMessage, preset: Preset, actions: AppActions, except: Set<PetAnswer> = emptySet()) {
    val answers = message.answersInApp - except
    if (answers.isEmpty()) return
    val profile = AppCatalog.profileName(preset, Retro.lang)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        answers.forEachIndexed { i, answer ->
            val main = i == 0 && (answer == PetAnswer.TAKE_ME_BACK || answer == PetAnswer.CARRY_ON)
            PixelButton(
                answer.label(Retro.lang, profile), { actions.answer(answer) },
                kind = if (main) ButtonKind.MAIN else ButtonKind.NORMAL
            )
        }
    }
}

/** Where the person is, and whether the time counts there. */
@Composable
private fun Where(session: FocusSession, onBreak: Boolean, stopped: Boolean) {
    val palette = Retro.palette
    val astray = session.currentCategory == AppCategory.DISTRACT || session.currentCategory == AppCategory.BLOCKED ||
        session.currentCategory == AppCategory.UNLISTED
    val (icon, text, ink) = when {
        session.isPaused -> Triple(PixelIcon.PAUSE, tr("status_paused"), palette.muted)
        onBreak -> Triple(PixelIcon.CUP, tr("onBreak"), palette.muted)
        stopped && astray -> Triple(
            PixelIcon.WARN,
            listOfNotNull(session.currentAppLabel, tr("clockStopped")).joinToString(" · "),
            palette.badInk
        )
        stopped -> Triple(PixelIcon.PAUSE, tr("clockStopped"), palette.muted)
        // Without Usage Access nobody knows whether they are on track: it doesn't say so.
        !session.tracking -> Triple(PixelIcon.CLOCK, tr("timerOnly"), palette.muted)
        else -> Triple(PixelIcon.CHECK, tr("status_focus"), palette.okInk)
    }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        PixelIcon(icon, ink = ink)
        Words(text)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Controls(onBreak: Boolean, actions: AppActions, onStop: () -> Unit) {
    if (onBreak) {
        PixelButton(tr("resume"), actions::carryOn, Modifier.fillMaxWidth(), kind = ButtonKind.MAIN, icon = PixelIcon.PLAY)
    } else {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PixelButton(tr("pause"), { actions.takeBreak(null) }, Modifier.weight(1f), icon = PixelIcon.PAUSE)
            PixelButton(tr("break5"), { actions.takeBreak(5) }, Modifier.weight(1f), icon = PixelIcon.CUP)
        }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        PixelButton(tr("stop"), onStop, Modifier.weight(1f), kind = ButtonKind.PLAIN)
        PixelButton(tr("finished"), actions::finish, Modifier.weight(1f), kind = ButtonKind.GOOD, icon = PixelIcon.CHECK)
    }
}

/** Why, if they feel like saying it. It only chooses the pet's answer: it is not kept anywhere. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AskToStop(onKeep: () -> Unit, onStop: (reply: String) -> Unit) {
    BackHandler(onBack = onKeep)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Title(tr("stopAsk"), style = Retro.letters.heading)
        Hint(tr("stopAskHint"))
        PixelButton(tr("stopKeep"), onKeep, Modifier.fillMaxWidth(), kind = ButtonKind.GOOD)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            listOf("Tired", "Busy", "TooBig", "Just").forEach { why ->
                PixelButton(tr("stop$why"), { onStop("reply$why") })
            }
        }
    }
}

/** What the network block is really doing: it may be cutting, lost to another VPN, or not allowed yet. */
@Composable
private fun NetworkStrip(
    session: FocusSession,
    preset: Preset,
    onBreak: Boolean,
    permissions: PermissionSnapshot,
    shield: ShieldRuntimeStatus,
    actions: AppActions
) {
    val wanted = session.tracking && preset.blockMode == BlockMode.STRICT_SHIELD && !session.networkOff && !onBreak &&
        (preset.blockApps.isNotEmpty() || preset.blockIps.isNotEmpty())
    if (!wanted && !shield.vpnActive) return
    // The tunnel takes a moment to come up; only after that is its absence news.
    var settled by rememberSaveable(shield.vpnActive, permissions.vpnAllowed) { mutableStateOf(false) }
    LaunchedEffect(shield.vpnActive, permissions.vpnAllowed) {
        delay(SHIELD_SETTLES_MS)
        settled = true
    }
    when {
        shield.vpnActive -> Strip {
            PixelIcon(PixelIcon.SHIELD)
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Words(
                    if (shield.mode == ShieldMode.IPS) tr("cutAddresses", "n" to shield.blockedIpsCount)
                    else tr("cutApps", "n" to shield.blockedAppsCount)
                )
                PixelButton(tr("shieldRestore"), actions::removeBlock, tiny = true)
            }
        }
        !permissions.vpnAllowed -> Strip {
            PixelIcon(PixelIcon.SHIELD)
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Words(tr("permVpn"))
                PixelButton(tr("allow"), { actions.ask(SensitivePermission.VPN) }, tiny = true)
            }
        }
        settled && session.allowOncePkg == null -> Strip(warn = true) {
            PixelIcon(PixelIcon.WARN)
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Words(tr("cutLost"))
                PixelButton(tr("cutAgain"), actions::blockAgain, tiny = true)
            }
        }
    }
}

private const val SHIELD_SETTLES_MS = 3_000L
