package io.github.adnanbkz.popout.ui.diary

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.DayWhen
import io.github.adnanbkz.popout.core.Diary
import io.github.adnanbkz.popout.core.DiaryDay
import io.github.adnanbkz.popout.core.DiaryWeek
import io.github.adnanbkz.popout.core.LanguageResolver
import io.github.adnanbkz.popout.core.voice.Durations
import io.github.adnanbkz.popout.ui.kit.BoxColours
import io.github.adnanbkz.popout.ui.kit.Corners
import io.github.adnanbkz.popout.ui.kit.Hint
import io.github.adnanbkz.popout.ui.kit.LocalInk
import io.github.adnanbkz.popout.ui.kit.Retro
import io.github.adnanbkz.popout.ui.kit.Words
import io.github.adnanbkz.popout.ui.kit.block
import io.github.adnanbkz.popout.ui.kit.square
import io.github.adnanbkz.popout.ui.kit.squares
import io.github.adnanbkz.popout.ui.kit.tr
import kotlin.math.roundToInt

/** How many blocks fit in the jar of a day. */
private const val JAR = 16

/** Squares each block takes, with the gap above it. */
private const val STEP = 3

/** A jar for each day, filled with blocks of the same time. */
@Composable
fun WeekJars(week: DiaryWeek) {
    val lang = Retro.lang
    val block = Diary.blockMinutes(week.days.maxOf { it.minutes }, JAR)
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            week.days.forEachIndexed { i, day ->
                val name = LanguageResolver.fullDay(day.date.dayOfWeek, lang)
                val told = tr("dayIs", "day" to name, "time" to Durations.minutes(lang, day.minutes))
                Column(
                    Modifier.weight(1f).testTag("jar_$i").clearAndSetSemantics { if (day.whenIs != DayWhen.FUTURE) contentDescription = told },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Jar(day, block)
                    Words(if (day.whenIs == DayWhen.FUTURE) " " else day.minutes.toString(), maxLines = 1, align = TextAlign.Center)
                    val today = day.whenIs == DayWhen.TODAY
                    Words(
                        LanguageResolver.narrowDay(day.date.dayOfWeek, lang),
                        ink = if (today) LocalInk.current else Retro.palette.muted, maxLines = 1
                    )
                }
            }
        }
        Hint(tr("blockIs", "min" to Durations.minutes(lang, block)))
        // The numbers under the jars get cut when letters are very big; here they have the room.
        if (LocalDensity.current.fontScale >= 1.5f) {
            week.days.filter { it.minutes > 0 }.forEach {
                Words(tr("dayIs", "day" to LanguageResolver.fullDay(it.date.dayOfWeek, lang), "time" to Durations.minutes(lang, it.minutes)))
            }
        }
    }
}

@Composable
private fun Jar(day: DiaryDay, blockMinutes: Int) {
    val palette = Retro.palette
    val today = day.whenIs == DayWhen.TODAY
    val high = with(LocalDensity.current) { squares(JAR * STEP + 3) }
    val full = if (day.minutes == 0) 0 else (day.minutes / blockMinutes.toFloat()).roundToInt().coerceIn(1, JAR)
    Box(
        Modifier.fillMaxWidth().height(high).drawBehind {
            val p = square()
            val w = size.width.roundToInt()
            val h = size.height.roundToInt()
            BoxColours(fill = palette.well, line = if (today) palette.ink else palette.edge).paint(w, h, p, Corners.SMALL) { c, l, t, r, b -> block(c, l, t, r, b) }
            for (i in 0 until full) {
                val bottom = h - 2 * p - i * STEP * p
                block(if (today) palette.brand else palette.ok, 2 * p, bottom - (STEP - 1) * p, w - 2 * p, bottom)
            }
        }
    )
}
