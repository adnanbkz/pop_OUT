package io.github.adnanbkz.popout.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.adnanbkz.popout.core.DayBarPoint
import io.github.adnanbkz.popout.core.FocusEngine
import io.github.adnanbkz.popout.core.InsightsSummary
import io.github.adnanbkz.popout.core.LanguageResolver
import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.ui.theme.LocalLang
import io.github.adnanbkz.popout.ui.theme.LocalPopOutPalette
import io.github.adnanbkz.popout.ui.theme.tr
import kotlin.math.max

@Composable
fun InsightsScreen(insights: InsightsSummary) {
    val palette = LocalPopOutPalette.current
    val lang = LocalLang.current
    val scroll = rememberScrollState()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(scroll)
            .padding(horizontal = 20.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text(
            text = tr("nav_insights"),
            style = MaterialTheme.typography.headlineMedium,
            color = palette.textPrimary,
            modifier = Modifier.semantics { heading() }
        )

        // 2x2 Tabular KPI Grid
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            InsightKpiCard(
                label = tr("focus_today"),
                value = FocusEngine.formatCompactMinutes(insights.todayFocusedSec, tr("focus_minutes")),
                modifier = Modifier.weight(1f)
            )
            // Only 90 days are kept, so a streak that reaches the limit is shown as "90+".
            val streakPlus = if (insights.streakDays >= FocusEngine.HISTORY_DAYS) "+" else ""
            InsightKpiCard(
                label = tr("focus_streak"),
                value = "${insights.streakDays}${tr("focus_days")}$streakPlus",
                modifier = Modifier.weight(1f)
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            InsightKpiCard(
                label = tr("insights_7d"),
                value = FocusEngine.formatCompactMinutes(insights.weekFocusedSec, tr("focus_minutes")),
                modifier = Modifier.weight(1f)
            )
            InsightKpiCard(
                label = tr("insights_blocks"),
                value = insights.weekBlocks.toString(),
                modifier = Modifier.weight(1f)
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            val best = insights.bestDay
            InsightKpiCard(
                label = tr("insights_best_day"),
                value = best?.let { FocusEngine.formatCompactMinutes(it.focusedSec, tr("focus_minutes")) }
                    ?: tr("insights_none_yet"),
                caption = best?.let { LanguageResolver.mediumDate(it.date, lang) },
                modifier = Modifier.weight(1f)
            )
            InsightKpiCard(
                label = tr("insights_active_days"),
                value = tr("insights_active_days_value").replace("{n}", insights.activeDaysThisWeek.toString()),
                modifier = Modifier.weight(1f)
            )
        }

        // 7-Day Focus Bar Chart Card
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = palette.surface,
            border = BorderStroke(1.dp, palette.border),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                // One sentence for screen readers before the day-by-day bars.
                val weekSummary = tr("a11y_week_summary")
                    .replace("{time}", FocusEngine.formatCompactMinutes(insights.weekFocusedSec, tr("focus_minutes")))
                    .replace("{n}", insights.activeDaysThisWeek.toString())
                Text(
                    text = tr("insights_7d"),
                    style = MaterialTheme.typography.titleMedium,
                    color = palette.textPrimary,
                    modifier = Modifier.semantics {
                        heading()
                        contentDescription = weekSummary
                    }
                )

                WeekChart(bars = insights.bars, lang = lang)
            }
        }

        // Top Distractions Card
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = palette.surface,
            border = BorderStroke(1.dp, palette.border),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = tr("insights_top_distractions"),
                    style = MaterialTheme.typography.titleMedium,
                    color = palette.textPrimary
                )

                if (insights.topDistractions.isEmpty()) {
                    Text(
                        text = tr("insights_empty"),
                        style = MaterialTheme.typography.bodyMedium,
                        color = palette.textMuted
                    )
                } else {
                    val topCount = max(1, insights.topDistractions.first().second)
                    insights.topDistractions.forEach { (app, count) ->
                        Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = app,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = palette.textPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = count.toString(),
                                    style = MaterialTheme.typography.labelLarge.copy(fontFeatureSettings = "tnum"),
                                    color = palette.warning
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(7.dp)
                                    .clip(CircleShape)
                                    .background(palette.surfaceElevated)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth((count.toFloat() / topCount.toFloat()).coerceIn(0.08f, 1f))
                                        .height(7.dp)
                                        .clip(CircleShape)
                                        .background(palette.warning)
                                )
                            }
                        }
                    }
                }
            }
        }

        Text(
            text = tr("insights_kept_note"),
            style = MaterialTheme.typography.bodySmall,
            color = palette.textMuted,
            modifier = Modifier.padding(horizontal = 4.dp)
        )

        Spacer(modifier = Modifier.height(10.dp))
    }
}

/**
 * The 7-day bar chart. Each day is one column (bar above its label), so in Arabic the whole row
 * mirrors together and every bar stays above its own day. Each column is also one screen-reader
 * stop that says the day and its focus time.
 */
@Composable
internal fun WeekChart(bars: List<DayBarPoint>, lang: Lang) {
    val palette = LocalPopOutPalette.current
    val maxSec = max(60, bars.maxOfOrNull { it.focusedSec } ?: 60)
    val minSuffix = tr("focus_minutes")
    val todayLabel = tr("focus_today")
    val spokenTemplate = tr("a11y_day_focus")
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.Bottom
    ) {
        bars.forEachIndexed { idx, pt ->
            val isToday = idx == bars.lastIndex
            val ratio = (pt.focusedSec.toFloat() / maxSec.toFloat()).coerceIn(0f, 1f)
            val dayName = LanguageResolver.fullDay(pt.date.dayOfWeek, lang)
            val spoken = spokenTemplate
                .replace("{day}", if (isToday) "$dayName, $todayLabel" else dayName)
                .replace("{time}", FocusEngine.formatCompactMinutes(pt.focusedSec, minSuffix))
            Column(
                modifier = Modifier
                    .weight(1f)
                    .testTag("chart_day_$idx")
                    .clearAndSetSemantics { contentDescription = spoken },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                BoxWithConstraints(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(148.dp),
                    contentAlignment = Alignment.BottomCenter
                ) {
                    val barW = minOf(maxWidth * 0.44f, 28.dp)
                    val barH = maxOf(6.dp, maxHeight * ratio)
                    Box(
                        modifier = Modifier
                            .width(barW)
                            .height(barH)
                            .clip(RoundedCornerShape(8.dp))
                            .background(
                                when {
                                    pt.focusedSec == 0 -> palette.border.copy(alpha = 0.55f)
                                    isToday -> palette.accent
                                    else -> palette.accent.copy(alpha = 0.55f)
                                }
                            )
                    )
                }
                Text(
                    text = LanguageResolver.shortDay(pt.date.dayOfWeek, lang),
                    style = MaterialTheme.typography.labelSmall,
                    color = if (isToday) palette.accent else palette.textMuted,
                    maxLines = 1
                )
            }
        }
    }
}

@Composable
private fun InsightKpiCard(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
    caption: String? = null
) {
    val palette = LocalPopOutPalette.current
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = palette.surface,
        border = BorderStroke(1.dp, palette.border),
        modifier = modifier
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = palette.textMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = value,
                style = MaterialTheme.typography.headlineMedium.copy(
                    fontFeatureSettings = "tnum",
                    fontWeight = FontWeight.Bold
                ),
                color = palette.textPrimary,
                maxLines = 1
            )
            if (caption != null) {
                Text(
                    text = caption,
                    style = MaterialTheme.typography.labelSmall,
                    color = palette.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
    }
}
