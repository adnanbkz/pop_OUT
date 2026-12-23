package io.github.adnanbkz.popout.ui.diary

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.DayTasks
import io.github.adnanbkz.popout.core.Diary
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.LanguageResolver
import io.github.adnanbkz.popout.core.PresetRules
import io.github.adnanbkz.popout.core.voice.Durations
import io.github.adnanbkz.popout.model.DayTask
import io.github.adnanbkz.popout.model.InstalledAppInfo
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.model.Preset
import io.github.adnanbkz.popout.ui.AppActions
import io.github.adnanbkz.popout.ui.kit.AskFirst
import io.github.adnanbkz.popout.ui.kit.Chip
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.IconButton
import io.github.adnanbkz.popout.ui.kit.Page
import io.github.adnanbkz.popout.ui.kit.Part
import io.github.adnanbkz.popout.ui.kit.PixelButton
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Strip
import io.github.adnanbkz.popout.ui.kit.Title
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.rememberInstalledApps
import io.github.adnanbkz.popout.ui.kit.tr
import java.time.LocalDate
import java.time.temporal.WeekFields
import java.util.Locale
import kotlin.math.roundToInt

/** How the week is going, what got done today and what takes the person away. */
@Composable
fun DiaryScreen(state: PersistedState, preset: Preset, tasks: List<DayTask>, today: LocalDate, actions: AppActions) {
    var weeksAgo by rememberSaveable { mutableIntStateOf(0) }
    val lang = Retro.lang
    // The day weeks start on where the person lives, which isn't a matter of language.
    val firstDay = remember { WeekFields.of(Locale.getDefault()).firstDayOfWeek }
    val week = remember(state.stats, today, weeksAgo) { Diary.weekOf(state.stats, today, weeksAgo, firstDay) }
    val row = remember(state.stats, today) { Diary.daysInARow(state.stats, today) }
    val time = Durations.minutes(lang, week.minutes)

    Page {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Title(
                if (weeksAgo == 0) tr("weekNow", "time" to time)
                else tr("weekFrom", "date" to LanguageResolver.dayAndMonth(week.days.first().date, lang), "time" to time),
                Modifier.weight(1f)
            )
            IconButton(PixelIcon.BACK, tr("weekBefore"), { weeksAgo++ }, enabled = week.older)
            IconButton(PixelIcon.NEXT, tr("weekAfter"), { weeksAgo-- }, enabled = weeksAgo > 0)
        }
        if (weeksAgo == 0 && row >= 2) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                PixelIcon(PixelIcon.FLAME, ink = Retro.palette.brandLip)
                Words(tr("inARow", "n" to row))
            }
        }
        WeekJars(week)
        if (weeksAgo == 0) DoneToday(tasks, today)
        Detours(week.detours, preset, actions)
        Forget(actions)
    }
}

/** The tasks that got some time today, or were finished. */
@Composable
private fun DoneToday(tasks: List<DayTask>, today: LocalDate) {
    val minutesOf = { task: DayTask -> (DayTasks.workedOnDay(task, today.toString()) / 60_000.0).roundToInt() }
    val worked = tasks.filter { it.done || minutesOf(it) > 0 }
    Part(tr("today")) {
        if (worked.isEmpty()) Hint(tr("diaryToday"))
        worked.forEach { task ->
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                PixelIcon(if (task.done) PixelIcon.CHECK else PixelIcon.CLOCK, ink = if (task.done) Retro.palette.okInk else Retro.palette.muted)
                Words(task.text, Modifier.weight(1f), maxLines = 2)
                val minutes = minutesOf(task)
                if (minutes > 0) Hint(Durations.minutes(Retro.lang, minutes))
            }
        }
    }
}

/** What takes the person away, and two buttons to say what each app really is. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Detours(detours: List<Pair<String, Int>>, preset: Preset, actions: AppActions) {
    val installed = rememberInstalledApps()
    val profile = AppCatalog.profileName(preset, Retro.lang)
    Part(tr("detours")) {
        if (detours.isEmpty()) {
            Hint(tr("detoursNone"))
            return@Part
        }
        var taught = false
        detours.forEach { (name, count) ->
            Column {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Words(name, Modifier.weight(1f, fill = false))
                    Hint(if (count == 1) tr("timeOnce") else tr("times", "n" to count))
                }
                val pkg = packageOf(name, installed) ?: return@Column
                taught = true
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Chip(
                        tr("listGood"), preset.allowApps.any { FocusEngine.covers(it, pkg) },
                        { actions.editProfile(preset.id) { PresetRules.withGoodApp(it, pkg) } },
                        description = tr("teachGood", "name" to name, "preset" to profile)
                    )
                    val bad = PresetRules.badApps(preset).any { FocusEngine.covers(it, pkg) }
                    Chip(
                        tr("listBad"), bad,
                        // Already there: moving it again would take its lock off.
                        { if (!bad) actions.editProfile(preset.id) { PresetRules.withBadApp(it, pkg) } },
                        description = tr("teachBad", "name" to name, "preset" to profile)
                    )
                }
            }
        }
        if (taught) Hint(tr("detoursHint", "preset" to profile))
    }
}

/** The diary only keeps names. An app that isn't on the phone any more may have none. */
private fun packageOf(name: String, installed: List<InstalledAppInfo>?): String? =
    installed?.firstOrNull { it.label == name }?.packageName
        ?: AppCatalog.popularApps.firstOrNull { it.name == name }?.packageName

private enum class Deleting { NO, WRITING, DONE, FAILED }

/** Deleting it asks first, and says "deleted" only once it is gone from the phone. */
@Composable
private fun Forget(actions: AppActions) {
    var asking by rememberSaveable { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(Deleting.NO) }
    Part(tr("diaryHere"), hint = "${tr("diaryHereHint")} ${tr("diaryKept")}") {
        if (deleting == Deleting.FAILED) {
            Strip(warn = true) {
                PixelIcon(PixelIcon.WARN)
                Words(tr("diaryForgetFailed"))
            }
        }
        val gone = deleting == Deleting.DONE
        PixelButton(
            tr(if (gone) "diaryForgotten" else "diaryForget"), { asking = true },
            icon = if (gone) PixelIcon.CHECK else PixelIcon.TRASH, tiny = true,
            enabled = deleting == Deleting.NO || deleting == Deleting.FAILED
        )
    }
    if (asking) {
        AskFirst(
            tr("diaryForgetTitle"), tr("diaryForgetText"), tr("diaryForget"), tr("keepIt"),
            onYes = {
                asking = false
                deleting = Deleting.WRITING
                actions.deleteDiary { ok -> deleting = if (ok) Deleting.DONE else Deleting.FAILED }
            },
            onNo = { asking = false }
        )
    }
}
