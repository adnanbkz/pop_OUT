import PopOutCore
import SwiftUI

struct InsightsView: View {
    @ObservedObject var runtime: AppRuntime

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang

    var body: some View {
        let insights = runtime.insights

        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(I18n.t(lang, "nav_insights"))
                    .font(.system(size: 26, weight: .bold))
                    .foregroundStyle(palette.textPrimary)

                // 2x2 Tabular KPI Grid
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                    InsightKpiTile(
                        label: I18n.t(lang, "focus_today"),
                        value: FocusEngine.formatCompactMinutes(insights.todayFocusedSec, minSuffix: I18n.t(lang, "focus_minutes"))
                    )
                    InsightKpiTile(
                        label: I18n.t(lang, "focus_streak"),
                        value: "\(insights.streakDays)\(I18n.t(lang, "focus_days"))"
                    )
                    InsightKpiTile(
                        label: I18n.t(lang, "insights_7d"),
                        value: FocusEngine.formatCompactMinutes(insights.weekFocusedSec, minSuffix: I18n.t(lang, "focus_minutes"))
                    )
                    InsightKpiTile(
                        label: I18n.t(lang, "insights_blocks"),
                        value: "\(insights.weekBlocks)"
                    )
                }

                // 7-Day Focus Bar Chart Card
                VStack(alignment: .leading, spacing: 14) {
                    Text(I18n.t(lang, "insights_7d"))
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(palette.textPrimary)

                    let maxSec = max(60, insights.bars.map(\.focusedSec).max() ?? 60)

                    HStack(alignment: .bottom, spacing: 10) {
                        ForEach(Array(insights.bars.enumerated()), id: \.element.id) { idx, pt in
                            let isToday = idx == insights.bars.count - 1
                            let frac = CGFloat(pt.focusedSec) / CGFloat(maxSec)
                            let barHeight = max(8, 136 * frac)

                            VStack(spacing: 8) {
                                RoundedRectangle(cornerRadius: 8, style: .continuous)
                                    .fill(
                                        pt.focusedSec == 0
                                            ? palette.border.opacity(0.55)
                                            : (isToday ? palette.accent : palette.accent.opacity(0.55))
                                    )
                                    .frame(maxWidth: 26)
                                    .frame(height: barHeight)

                                Text(pt.dayShort)
                                    .font(.system(size: 11, weight: isToday ? .bold : .medium))
                                    .foregroundStyle(isToday ? palette.accent : palette.textMuted)
                            }
                            .frame(maxWidth: .infinity)
                        }
                    }
                    .frame(height: 164, alignment: .bottom)
                }
                .padding(16)
                .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(palette.border, lineWidth: 1))

                // Top Distractions Card
                VStack(alignment: .leading, spacing: 12) {
                    Text(I18n.t(lang, "insights_top_distractions"))
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(palette.textPrimary)

                    if insights.topDistractions.isEmpty {
                        Text(I18n.t(lang, "insights_empty"))
                            .font(.system(size: 14, weight: .regular))
                            .foregroundStyle(palette.textMuted)
                    } else {
                        let topCount = max(1, insights.topDistractions.first?.1 ?? 1)
                        ForEach(insights.topDistractions, id: \.0) { item in
                            VStack(spacing: 6) {
                                HStack {
                                    Text(item.0)
                                        .font(.system(size: 14, weight: .medium))
                                        .foregroundStyle(palette.textPrimary)
                                    Spacer()
                                    Text("\(item.1)")
                                        .font(.system(size: 13, weight: .bold))
                                        .monospacedDigit()
                                        .foregroundStyle(palette.warning)
                                }
                                GeometryReader { geo in
                                    ZStack(alignment: .leading) {
                                        Capsule()
                                            .fill(palette.surfaceElevated)
                                        Capsule()
                                            .fill(palette.warning)
                                            .frame(width: max(12, geo.size.width * CGFloat(item.1) / CGFloat(topCount)))
                                    }
                                }
                                .frame(height: 7)
                            }
                        }
                    }
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(palette.border, lineWidth: 1))
            }
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 24)
        }
        .background(palette.bg.ignoresSafeArea())
    }
}

private struct InsightKpiTile: View {
    let label: String
    let value: String

    @Environment(\.palette) private var palette

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label)
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(palette.textMuted)
                .lineLimit(1)
            Text(value)
                .font(.system(size: 24, weight: .bold))
                .monospacedDigit()
                .foregroundStyle(palette.textPrimary)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(palette.surface))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(palette.border, lineWidth: 1))
    }
}
