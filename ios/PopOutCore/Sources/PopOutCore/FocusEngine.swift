import Foundation

public enum TickEffect: Equatable, Sendable {
    case showNotice(OverlayNotice)
    case sessionCompleted(SessionSummary, OverlayNotice)
}

public struct TickResult: Equatable, Sendable {
    public let session: FocusSession
    public let effects: [TickEffect]
    public let addedFocusedSec: Int

    public init(session: FocusSession, effects: [TickEffect], addedFocusedSec: Int) {
        self.session = session
        self.effects = effects
        self.addedFocusedSec = addedFocusedSec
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

    public static func == (lhs: InsightsSummary, rhs: InsightsSummary) -> Bool {
        lhs.todayFocusedSec == rhs.todayFocusedSec &&
        lhs.todaySessions == rhs.todaySessions &&
        lhs.streakDays == rhs.streakDays &&
        lhs.weekFocusedSec == rhs.weekFocusedSec &&
        lhs.weekBlocks == rhs.weekBlocks &&
        lhs.bars == rhs.bars &&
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
            return TickResult(session: session, effects: [], addedFocusedSec: 0)
        }

        let rawDeltaMs = max(0, nowMs - session.lastTickAtMs)
        let rawDeltaSec = Int(rawDeltaMs / 1_000)
        let effectiveTickAt = rawDeltaSec > 0 ? session.lastTickAtMs + Int64(rawDeltaSec) * 1_000 : session.lastTickAtMs

        // If on break, advance timestamp without crediting focus
        if session.breakUntilMs > nowMs {
            var next = session
            next.lastTickAtMs = effectiveTickAt
            return TickResult(session: next, effects: [], addedFocusedSec: 0)
        }

        // Guard against impossible device sleep jumps when allowLargeBackgroundGap == false
        if !allowLargeBackgroundGap && rawDeltaSec > settings.idlePauseSec {
            var next = session
            next.lastTickAtMs = nowMs
            return TickResult(session: next, effects: [], addedFocusedSec: 0)
        }

        let remaining = max(0, session.durationSec - session.focusedSec)
        let creditSec = min(rawDeltaSec, remaining)
        let newFocusedSec = session.focusedSec + creditSec

        var effects: [TickEffect] = []

        if newFocusedSec >= session.durationSec {
            let summary = SessionSummary(
                task: session.task,
                presetId: session.presetId,
                focusedSec: newFocusedSec,
                goalSec: session.durationSec,
                distractCount: session.distractCount,
                blockedCount: session.blockedCount,
                completedAtMs: nowMs,
                reachedGoal: true
            )
            let line = CompanionBrain.react(
                lang: settings.lang,
                kind: .done,
                task: session.task,
                mins: max(1, newFocusedSec / 60),
                pct: 100,
                pet: petName,
                variantSeed: Int(nowMs / 1_000)
            )
            let notice = OverlayNotice(mood: line.mood, title: line.title, body: line.body, createdAtMs: nowMs)
            effects.append(.sessionCompleted(summary, notice))

            var doneSession = session
            doneSession.active = false
            doneSession.focusedSec = newFocusedSec
            doneSession.lastTickAtMs = effectiveTickAt
            doneSession.lastMilestone = 100
            doneSession.completed = true
            doneSession.completedSummary = summary
            doneSession.breakUntilMs = 0
            return TickResult(session: doneSession, effects: effects, addedFocusedSec: creditSec)
        }

        let pct = session.durationSec > 0 ? (newFocusedSec * 100) / session.durationSec : 0
        var milestone = session.lastMilestone
        if pct >= 75 && milestone < 75 {
            milestone = 75
        } else if pct >= 50 && milestone < 50 {
            milestone = 50
        } else if pct >= 25 && milestone < 25 {
            milestone = 25
        }

        if milestone > session.lastMilestone {
            let line = CompanionBrain.react(
                lang: settings.lang,
                kind: .milestone,
                task: session.task,
                mins: max(1, newFocusedSec / 60),
                pct: milestone,
                pet: petName,
                variantSeed: milestone
            )
            effects.append(.showNotice(OverlayNotice(mood: line.mood, title: line.title, body: line.body, createdAtMs: nowMs)))
        }

        var next = session
        next.focusedSec = newFocusedSec
        next.lastTickAtMs = effectiveTickAt
        next.lastMilestone = milestone
        return TickResult(session: next, effects: effects, addedFocusedSec: creditSec)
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

    public static func recordSessionCompleted(
        _ stats: [String: DailyStat],
        dateKey: String
    ) -> [String: DailyStat] {
        var out = stats
        var cur = out[dateKey] ?? DailyStat(dateKey: dateKey)
        cur.sessionsCompleted += 1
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
        var distractAgg: [String: Int] = [:]

        for offset in stride(from: 6, through: 0, by: -1) {
            let d = calendar.date(byAdding: .day, value: -offset, to: today) ?? today
            let key = dateKey(for: d, calendar: calendar)
            let st = stats[key]
            let sec = st?.focusedSec ?? 0
            weekFocused += sec
            weekBlocks += st?.blocks ?? 0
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

        return InsightsSummary(
            todayFocusedSec: todayStat?.focusedSec ?? 0,
            todaySessions: todayStat?.sessionsCompleted ?? 0,
            streakDays: streak,
            weekFocusedSec: weekFocused,
            weekBlocks: weekBlocks,
            bars: bars,
            topDistractions: topDistractions
        )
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
