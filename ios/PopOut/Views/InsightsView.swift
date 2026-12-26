import PopOutCore
import SwiftUI

struct InsightsView: View {
    let runtime: AppRuntime

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang

    var body: some View {
        let insights = runtime.insights

        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(I18n.t(lang, "nav_insights"))
                    .scaledFont(26, weight: .bold)
                    .foregroundStyle(palette.textPrimary)

                // 2x2 Tabular KPI Grid
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                    InsightKpiTile(
                        label: I18n.t(lang, "focus_today"),
                        value: FocusEngine.formatCompactMinutes(insights.todayFocusedSec, lang: lang)
                    )
                    InsightKpiTile(
                        label: I18n.t(lang, "focus_streak"),
                        value: "\(insights.streakDays)\(I18n.t(lang, "focus_days"))"
                    )
                    InsightKpiTile(
                        label: I18n.t(lang, "insights_7d"),
                        value: FocusEngine.formatCompactMinutes(insights.weekFocusedSec, lang: lang)
                    )
                    InsightKpiTile(
                        label: I18n.t(lang, "insights_sessions_7d"),
                        value: "\(insights.weekSessions)"
                    )
                }

                // 7-Day Focus Bar Chart Card
                VStack(alignment: .leading, spacing: 14) {
                    Text(I18n.t(lang, "insights_7d"))
                        .scaledFont(16, weight: .semibold)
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

                                // Grows with the text size like every other label, up to the
                                // first accessibility size: larger letters don't fit seven narrow
                                // columns, and shrinking each one to fit made them uneven.
                                Text(pt.dayShort)
                                    .scaledFont(11, weight: isToday ? .bold : .medium)
                                    .dynamicTypeSize(...DynamicTypeSize.accessibility1)
                                    .lineLimit(1)
                                    .minimumScaleFactor(0.5)
                                    .foregroundStyle(isToday ? palette.accent : palette.textMuted)
                            }
                            .frame(maxWidth: .infinity)
                            // VoiceOver reads each day and its minutes, not just "Mo".
                            .accessibilityElement(children: .ignore)
                            .accessibilityLabel(Self.weekdayName(pt.dateKey, lang: lang) ?? pt.dayShort)
                            .accessibilityValue(I18n.t(lang, "a11y_minutes").replacingOccurrences(of: "{n}", with: "\(pt.focusedSec / 60)"))
                        }
                    }
                    .frame(minHeight: 164, alignment: .bottom)
                }
                .padding(16)
                .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(palette.border, lineWidth: 1))

                // Sessions card. iOS can't see which apps distract you, so instead of an always-empty
                // "Top Distractions" list this shows what pop_OUT does know: your own sessions.
                VStack(alignment: .leading, spacing: 12) {
                    Text(I18n.t(lang, "insights_your_sessions"))
                        .scaledFont(16, weight: .semibold)
                        .foregroundStyle(palette.textPrimary)

                    if insights.weekSessions == 0 {
                        Text(I18n.t(lang, "insights_empty"))
                            .scaledFont(14, weight: .regular)
                            .foregroundStyle(palette.textMuted)
                    } else {
                        // Only finished sessions have a length; the running one joins when it ends.
                        if let average = insights.averageSessionSec {
                            InsightRow(
                                label: I18n.t(lang, "insights_avg_session"),
                                value: FocusEngine.formatCompactMinutes(average, lang: lang)
                            )
                        }
                        InsightRow(
                            label: I18n.t(lang, "insights_goals_reached"),
                            value: I18n.t(lang, "insights_x_of_y")
                                .replacingOccurrences(of: "{done}", with: "\(insights.weekCompleted)")
                                .replacingOccurrences(of: "{total}", with: "\(insights.weekSessions)")
                        )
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

extension InsightsView {
    /// "Monday" for "2026-06-08", in the app's language.
    static func weekdayName(_ dateKey: String, lang: Lang) -> String? {
        let parser = DateFormatter()
        parser.calendar = Calendar(identifier: .gregorian)
        parser.locale = Locale(identifier: "en_US_POSIX")
        parser.dateFormat = "yyyy-MM-dd"
        guard let date = parser.date(from: dateKey) else { return nil }
        let out = DateFormatter()
        out.locale = Locale(identifier: lang.rawValue)
        out.dateFormat = "EEEE"
        return out.string(from: date)
    }
}

private struct InsightKpiTile: View {
    let label: String
    let value: String

    @Environment(\.palette) private var palette

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label)
                .scaledFont(12, weight: .medium)
                .foregroundStyle(palette.textMuted)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(value)
                .scaledFont(24, weight: .bold)
                .monospacedDigit()
                .foregroundStyle(palette.textPrimary)
                .lineLimit(1)
                .minimumScaleFactor(0.5)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .accessibilityElement(children: .combine)
        .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(palette.surface))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(palette.border, lineWidth: 1))
    }
}

private struct InsightRow: View {
    let label: String
    let value: String

    @Environment(\.palette) private var palette

    var body: some View {
        HStack {
            Text(label)
                .scaledFont(14, weight: .medium)
                .foregroundStyle(palette.textSecondary)
            Spacer()
            Text(value)
                .scaledFont(15, weight: .bold)
                .monospacedDigit()
                .foregroundStyle(palette.textPrimary)
        }
        .accessibilityElement(children: .combine)
    }
}
