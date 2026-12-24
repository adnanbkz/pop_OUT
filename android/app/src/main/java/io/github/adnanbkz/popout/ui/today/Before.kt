package io.github.adnanbkz.popout.ui.today

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.AppCatalog
import io.github.adnanbkz.popout.core.DayTasks
import io.github.adnanbkz.popout.core.Dial
import io.github.adnanbkz.popout.model.DayTask
import io.github.adnanbkz.popout.model.PersistedState
import io.github.adnanbkz.popout.ui.AppActions
import io.github.adnanbkz.popout.ui.kit.ButtonKind
import io.github.adnanbkz.popout.ui.kit.Chip
import io.github.adnanbkz.popout.ui.kit.Field
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.IconButton
import io.github.adnanbkz.popout.ui.kit.LocalInk
import io.github.adnanbkz.popout.ui.kit.PixelButton
import io.github.adnanbkz.popout.ui.kit.PixelIcon
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Tick
import io.github.adnanbkz.popout.ui.kit.Title
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.ignoresDoubleTaps
import io.github.adnanbkz.popout.ui.kit.tr
import java.time.LocalDate

/** Before a session: what, for how long, with which profile, and the list of the day. */
@Composable
internal fun ColumnScope.Before(state: PersistedState, tasks: List<DayTask>, today: LocalDate, actions: AppActions) {
    var task by rememberSaveable { mutableStateOf("") }
    var minutes by rememberSaveable { mutableIntStateOf(Dial.START) }
    var full by rememberSaveable { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    val writing = remember { FocusRequester() }

    // Starting without a task takes the person to where it is written.
    fun start() {
        if (task.isBlank()) {
            writing.requestFocus()
            return
        }
        focus.clearFocus()
        actions.start(task.trim(), minutes)
    }

    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
        Field(
            value = task,
            onValueChange = {
                task = DayTasks.cut(it)
                full = false
            },
            hint = tr("taskPlaceholder"),
            modifier = Modifier.weight(1f).focusRequester(writing),
            icon = PixelIcon.PENCIL,
            big = true,
            keyboard = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
            onDone = KeyboardActions(onDone = { focus.clearFocus() })
        )
        IconButton(PixelIcon.PLUS, tr("keepForLater"), enabled = task.isNotBlank(), onClick = {
            if (actions.keepTask(task)) task = "" else full = true
        })
    }
    if (full) Hint(tr("todayFull"))
    MinutesDial(minutes, { minutes = it })
    ProfileChips(state, actions)
    PixelButton(tr("start"), ::start, Modifier.fillMaxWidth(), kind = ButtonKind.MAIN, icon = PixelIcon.PLAY, big = true)
    TaskList(tasks, today, actions) { chosen ->
        task = chosen.text
        chosen.goalMin?.let { minutes = Dial.tidy(it) }
        chosen.presetId?.let(actions::chooseProfile)
        focus.clearFocus()
    }
}

@Composable
private fun MinutesDial(minutes: Int, onChange: (Int) -> Unit) {
    val name = tr("minutesLabel")
    // What is being typed; it becomes the number when the person is done.
    var typed by remember(minutes) { mutableStateOf(minutes.toString()) }
    val focus = LocalFocusManager.current
    val digits = Retro.letters.bigNumber
    // As wide as what is written, so "min" is always right beside it.
    val measurer = rememberTextMeasurer()
    val wide = with(LocalDensity.current) { measurer.measure(typed.ifEmpty { "0" }, digits).size.width.toDp() } + CURSOR
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        IconButton(PixelIcon.MINUS, tr("fewerMinutes"), { onChange(Dial.less(minutes)) }, enabled = minutes > Dial.LEAST)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            BasicTextField(
                value = typed,
                onValueChange = { text -> typed = text.filter(Char::isDigit).take(3) },
                modifier = Modifier
                    .width(wide.coerceAtLeast(48.dp))
                    .onFocusChanged { if (!it.isFocused && typed != minutes.toString()) onChange(Dial.tidy(typed.toIntOrNull())) }
                    .semantics { contentDescription = name },
                singleLine = true,
                textStyle = digits.copy(color = LocalInk.current, textAlign = TextAlign.End),
                cursorBrush = SolidColor(LocalInk.current),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { focus.clearFocus() })
            )
            Words(tr("min"), style = Retro.letters.heading)
        }
        IconButton(PixelIcon.PLUS, tr("moreMinutes"), { onChange(Dial.more(minutes)) }, enabled = minutes < Dial.MOST)
    }
}

private val CURSOR = 4.dp

/** One line that slides sideways, so many profiles don't push Start off the screen. */
@Composable
private fun ProfileChips(state: PersistedState, actions: AppActions) {
    val name = tr("profile")
    Row(
        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).selectableGroup().semantics { contentDescription = name },
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        state.presets.forEach { preset ->
            Chip(
                AppCatalog.profileName(preset, Retro.lang),
                selected = preset.id == state.activePresetId,
                onClick = { actions.chooseProfile(preset.id) }
            )
        }
    }
}

@Composable
private fun TaskList(tasks: List<DayTask>, today: LocalDate, actions: AppActions, onChoose: (DayTask) -> Unit) {
    Column(Modifier.fillMaxWidth().padding(top = 6.dp)) {
        Title(tr("todayList"), style = Retro.letters.heading)
        if (tasks.isEmpty()) Hint(tr("todayEmpty"), Modifier.padding(top = 6.dp))
        tasks.forEach { task -> TaskRow(task, today, actions) { onChoose(task) } }
    }
}

@Composable
private fun TaskRow(task: DayTask, today: LocalDate, actions: AppActions, onChoose: () -> Unit) {
    val touch = remember { MutableInteractionSource() }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Tick(task.done, tr("taskDone", "task" to task.text), { actions.tickTask(task.id, it) })
        Column(
            Modifier
                .weight(1f)
                .defaultMinSize(minHeight = 48.dp)
                .ignoresDoubleTaps(task.id)
                .clickable(touch, indication = null, enabled = !task.done, role = Role.Button, onClick = onChoose)
                .padding(horizontal = 6.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.Center
        ) {
            val struck = if (task.done) TextDecoration.LineThrough else null
            Words(
                task.text,
                style = Retro.letters.body.copy(textDecoration = struck),
                ink = if (task.done) Retro.palette.muted else LocalInk.current,
                maxLines = 2
            )
            val waiting = if (task.done) 0 else DayTasks.carriedDays(task, today.toString())
            if (waiting > 0) Hint(if (waiting == 1) tr("waitingDay") else tr("waitingDays", "n" to waiting))
        }
        IconButton(
            PixelIcon.CLOSE, tr("taskRemove", "task" to task.text), { actions.dropTask(task.id) },
            kind = ButtonKind.PLAIN, ink = Retro.palette.muted
        )
    }
}
