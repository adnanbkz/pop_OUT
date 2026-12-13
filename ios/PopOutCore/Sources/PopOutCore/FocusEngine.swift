import Foundation

public enum TickEffect: Equatable, Sendable {
    case showNotice(OverlayNotice)
    case sessionCompleted(SessionSummary, OverlayNotice)
    /// A break ran out (on its own, not through Resume), so shields and alerts must come back.
    case breakEnded
}

public struct TickResult: Equatable, Sendable {
    public let session: FocusSession
    public let effects: [TickEffect]
    public let addedFocusedSec: Int
    /// When the credited seconds started. They cover `creditedFromMs ..< creditedToMs` of real
    /// time, so stats can put each second on the day it happened.
    public let creditedFromMs: Int64

    public var creditedToMs: Int64 { creditedFromMs + Int64(addedFocusedSec) * 1_000 }

    public init(session: FocusSession, effects: [TickEffect], addedFocusedSec: Int, creditedFromMs: Int64 = 0) {
        self.session = session
        self.effects = effects
        self.addedFocusedSec = addedFocusedSec
        self.creditedFromMs = creditedFromMs
    }
}

/// Focus seconds that belong to one calendar day ("2026-06-10").
public struct DayCredit: Equatable, Sendable {
    public let dateKey: String
    public let seconds: Int

    public init(dateKey: String, seconds: Int) {
        self.dateKey = dateKey
        self.seconds = seconds
    }
}

public struct DayBarPoint: Equatable, Sendable, Identifiable {
    public let dateKey: String
    public let dayShort: String
    public let focusedSec: Int
    public let sessions: Int

    public var id: String { dateKey }

    public init(dateKey: String, dayShort: String, focusedSec: Int, sessions: Int) {
        self.dateKey = dateKey
        self.dayShort = dayShort
        self.focusedSec = focusedSec
        self.sessions = sessions
    }
}

public struct InsightsSummary: Equatable, Sendable {
    public let todayFocusedSec: Int
    public let todaySessions: Int
    public let streakDays: Int
    public let weekFocusedSec: Int
    public let weekBlocks: Int
    public let bars: [DayBarPoint]
    public let topDistractions: [(String, Int)]
    /// Sessions in the last 7 days: reached their goal, and all (reached or ended early).
    public var weekCompleted: Int = 0
    public var weekSessions: Int = 0
    /// Sessions that ended in the last 7 days with their length known, and that length in total.
    public var weekEndedSessions: Int = 0
    public var weekEndedSessionsFocusedSec: Int = 0

    /// How long a finished session lasted on average over the last 7 days. Nil when no session
    /// with a known length ended in that time (the running one isn't finished yet).
    public var averageSessionSec: Int? {
        weekEndedSessions > 0 ? weekEndedSessionsFocusedSec / weekEndedSessions : nil
    }

    public static func == (lhs: InsightsSummary, rhs: InsightsSummary) -> Bool {
        lhs.todayFocusedSec == rhs.todayFocusedSec &&
        lhs.todaySessions == rhs.todaySessions &&
        lhs.streakDays == rhs.streakDays &&
        lhs.weekFocusedSec == rhs.weekFocusedSec &&
        lhs.weekBlocks == rhs.weekBlocks &&
        lhs.bars == rhs.bars &&
        lhs.weekCompleted == rhs.weekCompleted &&
        lhs.weekSessions == rhs.weekSessions &&
        lhs.weekEndedSessions == rhs.weekEndedSessions &&
        lhs.weekEndedSessionsFocusedSec == rhs.weekEndedSessionsFocusedSec &&
        lhs.topDistractions.count == rhs.topDistractions.count &&
        zip(lhs.topDistractions, rhs.topDistractions).allSatisfy { $0.0 == $1.0 && $0.1 == $1.1 }
    }
}

public enum FocusEngine {

    public static func startSession(
        task: String,
        presetId: String,
        durationMin: Int,
        nowMs: Int64
    ) -> FocusSession {
        FocusSession(
            active: true,
            task: task.trimmingCharacters(in: .whitespacesAndNewlines),
            presetId: presetId,
            durationSec: max(1, durationMin) * 60,
            startedAtMs: nowMs,
            focusedSec: 0,
            lastTickAtMs: nowMs,
            distractCount: 0,
            blockedCount: 0,
            lastMilestone: 0,
            breakUntilMs: 0,
            completed: false,
            completedSummary: nil
        )
    }

    public static func stopSessionEarly(_ session: FocusSession, nowMs: Int64) -> FocusSession {
        let summary = SessionSummary(
            task: session.task,
            presetId: session.presetId,
            focusedSec: session.focusedSec,
            goalSec: session.durationSec,
            distractCount: session.distractCount,
            blockedCount: session.blockedCount,
            completedAtMs: nowMs,
            reachedGoal: session.focusedSec >= session.durationSec
        )
        var next = session
        next.active = false
        next.completed = true
        next.completedSummary = summary
        next.breakUntilMs = 0
        return next
    }

    public static func startBreak(_ session: FocusSession, nowMs: Int64, breakMinutes: Int = 5) -> FocusSession {
        var next = session
        next.breakUntilMs = nowMs + Int64(breakMinutes) * 60_000
        return next
    }

    public static func endBreak(_ session: FocusSession, nowMs: Int64) -> FocusSession {
        var next = session
        next.breakUntilMs = 0
        next.lastTickAtMs = nowMs
        return next
    }

    public static func evaluateTick(
        session: FocusSession,
        settings: Settings,
        petName: String,
        nowMs: Int64,
        allowLargeBackgroundGap: Bool = true
    ) -> TickResult {
        guard session.active else {
            return TickResult(session: session, effects: [], addedFocusedSec: 0, creditedFromMs: nowMs)
        }

        // Still on break: nothing is credited. lastTickAtMs is left alone because the break end,
        // not the last tick, is where focus starts counting again.
        if session.breakUntilMs > nowMs {
            return TickResult(session: session, effects: [], addedFocusedSec: 0, creditedFromMs: nowMs)
        }

        var base = session
        var effects: [TickEffect] = []

        // The break ran out since the last tick (often while the app was in the background).
        // Only the time after the break counts as focus.
        if session.breakUntilMs > 0 {
            base.lastTickAtMs = max(session.lastTickAtMs, session.breakUntilMs)
            base.breakUntilMs = 0
            effects.append(.breakEnded)
        }

        // The clock went backwards (the user changed the time): start counting again from now.
        if base.lastTickAtMs > nowMs {
            base.lastTickAtMs = nowMs
        }

        let rawDeltaSec = Int((nowMs - base.lastTickAtMs) / 1_000)

        // Guard against impossible device sleep jumps when allowLargeBackgroundGap == false
        if !allowLargeBackgroundGap && rawDeltaSec > settings.idlePauseSec {
            base.lastTickAtMs = nowMs
            return TickResult(session: base, effects: effects, addedFocusedSec: 0, creditedFromMs: nowMs)
        }

        let remaining = max(0, base.durationSec - base.focusedSec)
        let creditSec = min(rawDeltaSec, remaining)
        let creditedFromMs = base.lastTickAtMs
        // Whole seconds only; the leftover milliseconds stay for the next tick.
        let creditedToMs = creditedFromMs + Int64(creditSec) * 1_000
        let newFocusedSec = base.focusedSec + creditSec

        if newFocusedSec >= base.durationSec {
            let summary = SessionSummary(
                task: base.task,
                presetId: base.presetId,
                focusedSec: newFocusedSec,
                goalSec: base.durationSec,
                distractCount: base.distractCount,
                blockedCount: base.blockedCount,
                // The moment the goal was reached, which can be long before the app saw it.
                completedAtMs: creditedToMs,
                reachedGoal: true
            )
            let line = CompanionBrain.react(
                lang: settings.lang,
                kind: .done,
                task: base.task,
                mins: max(1, newFocusedSec / 60),
                pct: 100,
                pet: petName,
                variantSeed: Int(nowMs / 1_000)
            )
            let notice = OverlayNotice(mood: line.mood, title: line.title, body: line.body, createdAtMs: nowMs)
            effects.append(.sessionCompleted(summary, notice))

            var doneSession = base
            doneSession.active = false
            doneSession.focusedSec = newFocusedSec
            doneSession.lastTickAtMs = creditedToMs
            doneSession.lastMilestone = 100
            doneSession.completed = true
            doneSession.completedSummary = summary
            doneSession.breakUntilMs = 0
            return TickResult(session: doneSession, effects: effects, addedFocusedSec: creditSec, creditedFromMs: creditedFromMs)
        }

        let pct = base.durationSec > 0 ? (newFocusedSec * 100) / base.durationSec : 0
        var milestone = base.lastMilestone
        if pct >= 75 && milestone < 75 {
            milestone = 75
        } else if pct >= 50 && milestone < 50 {
            milestone = 50
        } else if pct >= 25 && milestone < 25 {
            milestone = 25
        }

        if milestone > base.lastMilestone {
            let line = CompanionBrain.react(
                lang: settings.lang,
                kind: .milestone,
                task: base.task,
                mins: max(1, newFocusedSec / 60),
                pct: milestone,
                pet: petName,
                variantSeed: milestone
            )
            effects.append(.showNotice(OverlayNotice(mood: line.mood, title: line.title, body: line.body, createdAtMs: nowMs)))
        }

        var next = base
        next.focusedSec = newFocusedSec
        next.lastTickAtMs = creditedToMs
        next.lastMilestone = milestone
        return TickResult(session: next, effects: effects, addedFocusedSec: creditSec, creditedFromMs: creditedFromMs)
    }

    public static func dateKey(for date: Date = Date(), calendar: Calendar = .current) -> String {
        let comps = calendar.dateComponents([.year, .month, .day], from: date)
        let y = comps.year ?? 2026
        let m = comps.month ?? 1
        let d = comps.day ?? 1
        return String(format: "%04d-%02d-%02d", y, m, d)
    }

    public static func addFocusToStats(
        _ stats: [String: DailyStat],
        dateKey: String,
        addedSec: Int
    ) -> [String: DailyStat] {
        guard addedSec > 0 else { return stats }
        var out = stats
        var cur = out[dateKey] ?? DailyStat(dateKey: dateKey)
        cur.focusedSec += addedSec
        out[dateKey] = cur
        return out
    }

    /// Splits `seconds` of focus that started at `fromMs` into the days they fell on, so a
    /// session that runs past midnight (or is only seen the next morning) counts on both days.
    /// The parts always add up to `seconds`.
    public static func splitByDay(fromMs: Int64, seconds: Int, calendar: Calendar = .current) -> [DayCredit] {
        guard seconds > 0 else { return [] }
        let toMs = fromMs + Int64(seconds) * 1_000
        var credits: [DayCredit] = []
        var cursorMs = fromMs
        var assigned = 0
        // A focus block is at most a few hours, but stay bounded whatever the input.
        for _ in 0..<400 {
            let day = Date(timeIntervalSince1970: TimeInterval(cursorMs) / 1_000)
            let key = dateKey(for: day, calendar: calendar)
            guard let next = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: day)) else { break }
            let nextMs = Int64((next.timeIntervalSince1970 * 1_000).rounded())
            if nextMs >= toMs || nextMs <= cursorMs { break }
            // Seconds from the start up to this midnight, rounded down; the last day gets the rest.
            let upToMidnight = Int((nextMs - fromMs) / 1_000)
            if upToMidnight > assigned {
                credits.append(DayCredit(dateKey: key, seconds: upToMidnight - assigned))
                assigned = upToMidnight
            }
            cursorMs = nextMs
        }
        let lastDay = Date(timeIntervalSince1970: TimeInterval(cursorMs) / 1_000)
        credits.append(DayCredit(dateKey: dateKey(for: lastDay, calendar: calendar), seconds: seconds - assigned))
        return credits
    }

    public static func addFocusToStats(_ stats: [String: DailyStat], credits: [DayCredit]) -> [String: DailyStat] {
        credits.reduce(stats) { addFocusToStats($0, dateKey: $1.dateKey, addedSec: $1.seconds) }
    }

    /// A session reached its goal. Its whole focus time goes to the day it ended, for the
    /// average session length.
    public static func recordSessionCompleted(
        _ stats: [String: DailyStat],
        dateKey: String,
        focusedSec: Int
    ) -> [String: DailyStat] {
        var out = stats
        var cur = out[dateKey] ?? DailyStat(dateKey: dateKey)
        cur.sessionsCompleted += 1
        cur.endedSessions += 1
        cur.endedSessionsFocusedSec += max(0, focusedSec)
        out[dateKey] = cur
        return out
    }

    /// A session ended before its goal. Very short ones (under a minute of focus) aren't
    /// counted, so a start tapped by mistake doesn't lower the share of goals reached or the
    /// average length.
    public static func recordSessionStopped(
        _ stats: [String: DailyStat],
        dateKey: String,
        focusedSec: Int
    ) -> [String: DailyStat] {
        guard focusedSec >= 60 else { return stats }
        var out = stats
        var cur = out[dateKey] ?? DailyStat(dateKey: dateKey)
        cur.sessionsStopped += 1
        cur.endedSessions += 1
        cur.endedSessionsFocusedSec += focusedSec
        out[dateKey] = cur
        return out
    }

    public static func recordBlock(
        _ stats: [String: DailyStat],
        dateKey: String
    ) -> [String: DailyStat] {
        var out = stats
        var cur = out[dateKey] ?? DailyStat(dateKey: dateKey)
        cur.blocks += 1
        out[dateKey] = cur
        return out
    }

    public static func computeInsights(
        stats: [String: DailyStat],
        lang: Lang = .en,
        today: Date = Date(),
        calendar: Calendar = .current
    ) -> InsightsSummary {
        let todayKey = dateKey(for: today, calendar: calendar)
        let todayStat = stats[todayKey]

        // Streak ending today or yesterday
        var streak = 0
        var cursorDate = (todayStat?.focusedSec ?? 0) >= 60
            ? today
            : (calendar.date(byAdding: .day, value: -1, to: today) ?? today)

        for _ in 0..<365 {
            let k = dateKey(for: cursorDate, calendar: calendar)
            if (stats[k]?.focusedSec ?? 0) >= 60 {
                streak += 1
                guard let prev = calendar.date(byAdding: .day, value: -1, to: cursorDate) else { break }
                cursorDate = prev
            } else {
                break
            }
        }

        let weekdaySymbols: [String]
        switch lang {
        case .en: weekdaySymbols = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]
        case .es: weekdaySymbols = ["Do", "Lu", "Ma", "Mi", "Ju", "Vi", "Sá"]
        case .zh: weekdaySymbols = ["日", "一", "二", "三", "四", "五", "六"]
        case .ar: weekdaySymbols = ["أح", "إث", "ثل", "أر", "خم", "جم", "سب"]
        case .fr: weekdaySymbols = ["Di", "Lu", "Ma", "Me", "Je", "Ve", "Sa"]
        }
        var bars: [DayBarPoint] = []
        var weekFocused = 0
        var weekBlocks = 0
        var weekCompleted = 0
        var weekStopped = 0
        var weekEnded = 0
        var weekEndedFocused = 0
        var distractAgg: [String: Int] = [:]

        for offset in stride(from: 6, through: 0, by: -1) {
            let d = calendar.date(byAdding: .day, value: -offset, to: today) ?? today
            let key = dateKey(for: d, calendar: calendar)
            let st = stats[key]
            let sec = st?.focusedSec ?? 0
            weekFocused += sec
            weekBlocks += st?.blocks ?? 0
            weekCompleted += st?.sessionsCompleted ?? 0
            weekStopped += st?.sessionsStopped ?? 0
            weekEnded += st?.endedSessions ?? 0
            weekEndedFocused += st?.endedSessionsFocusedSec ?? 0
            if let dists = st?.distractions {
                for (app, c) in dists {
                    distractAgg[app, default: 0] += c
                }
            }
            let wd = calendar.component(.weekday, from: d)
            let short = weekdaySymbols[max(0, min(6, wd - 1))]
            bars.append(DayBarPoint(dateKey: key, dayShort: short, focusedSec: sec, sessions: st?.sessionsCompleted ?? 0))
        }

        let topDistractions = distractAgg
            .sorted { $0.value > $1.value }
            .prefix(5)
            .map { ($0.key, $0.value) }

        var summary = InsightsSummary(
            todayFocusedSec: todayStat?.focusedSec ?? 0,
            todaySessions: todayStat?.sessionsCompleted ?? 0,
            streakDays: streak,
            weekFocusedSec: weekFocused,
            weekBlocks: weekBlocks,
            bars: bars,
            topDistractions: topDistractions
        )
        summary.weekCompleted = weekCompleted
        summary.weekSessions = weekCompleted + weekStopped
        summary.weekEndedSessions = weekEnded
        summary.weekEndedSessionsFocusedSec = weekEndedFocused
        return summary
    }

    /// True when two sets of stats look the same on screen: whole minutes of focus and the
    /// session counts. A running session adds a second of focus on every tick; the app only
    /// redraws the stats when a shown number changes, at most once a minute.
    public static func statsLookTheSame(_ a: [String: DailyStat], _ b: [String: DailyStat]) -> Bool {
        shownValues(a) == shownValues(b)
    }

    private static func shownValues(_ stats: [String: DailyStat]) -> [String: [Int]] {
        var out: [String: [Int]] = [:]
        for (key, day) in stats {
            let values = [
                day.focusedSec / 60, day.sessionsCompleted, day.sessionsStopped, day.blocks,
                day.distractions.values.reduce(0, +), day.endedSessions, day.endedSessionsFocusedSec / 60
            ]
            if values.contains(where: { $0 != 0 }) { out[key] = values }
        }
        return out
    }

    public static func formatDurationMmSs(_ totalSec: Int) -> String {
        let clamped = max(0, totalSec)
        let m = clamped / 60
        let s = clamped % 60
        return String(format: "%02d:%02d", m, s)
    }

    /// "45min" or "1h 30min", with the units of the given language ("1小时 30分" in Chinese).
    public static func formatCompactMinutes(_ totalSec: Int, lang: Lang) -> String {
        formatCompactMinutes(totalSec, minSuffix: I18n.t(lang, "focus_minutes"), hourSuffix: I18n.t(lang, "hours_short"))
    }

    public static func formatCompactMinutes(_ totalSec: Int, minSuffix: String, hourSuffix: String) -> String {
        let mins = max(0, totalSec) / 60
        if mins >= 60 {
            let h = mins / 60
            let rem = mins % 60
            return rem == 0 ? "\(h)\(hourSuffix)" : "\(h)\(hourSuffix) \(rem)\(minSuffix)"
        }
        return "\(mins)\(minSuffix)"
    }
}

public enum StateCodec {
    public static func encode(_ state: PersistedState) throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        return try encoder.encode(state)
    }

    /// Decodes a saved state, or returns a fresh one when the data is not a state file at all.
    public static func decode(_ data: Data) -> PersistedState {
        decodeIfReadable(data) ?? PersistedState()
    }

    /// Decodes a saved state. Missing or broken parts get defaults (see PersistedState's decoder),
    /// so this is nil only when the data is not a JSON object at all.
    public static func decodeIfReadable(_ data: Data) -> PersistedState? {
        guard var decoded = try? JSONDecoder().decode(PersistedState.self, from: data) else {
            return nil
        }
        if decoded.presets.isEmpty {
            decoded.presets = AppCatalog.defaultPresets()
        }
        if !decoded.presets.contains(where: { $0.id == decoded.activePresetId }) {
            decoded.activePresetId = decoded.presets.first?.id ?? "code"
        }
        return decoded
    }
}
