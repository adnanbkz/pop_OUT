import XCTest
@testable import PopOutCore

/// How focus time is counted from timestamps: breaks, background gaps and completion.
final class SessionTimingTests: XCTestCase {

    private let settings = Settings(idlePauseSec: 120)

    private func tick(_ session: FocusSession, at nowMs: Int64, allowLargeGap: Bool = true) -> TickResult {
        FocusEngine.evaluateTick(session: session, settings: settings, petName: "Pip", nowMs: nowMs, allowLargeBackgroundGap: allowLargeGap)
    }

    private func hasBreakEnded(_ result: TickResult) -> Bool {
        result.effects.contains(.breakEnded)
    }

    // IOS-07: a break that ran out in the background used to count as focus time.
    func testBreakExpiringWhileBackgroundedOnlyCreditsTimeAfterBreak() {
        var session = FocusEngine.startSession(task: "Essay", presetId: "code", durationMin: 25, nowMs: 0)
        session = tick(session, at: 600_000).session                  // 10 min of focus
        XCTAssertEqual(session.focusedSec, 600)
        session = FocusEngine.startBreak(session, nowMs: 600_000, breakMinutes: 5)
        session = tick(session, at: 600_500).session                  // last tick before backgrounding

        let back = tick(session, at: 1_200_000)                       // the app returns at 20 min
        XCTAssertEqual(back.session.focusedSec, 900, "10 min before the break + 5 min after it")
        XCTAssertEqual(back.addedFocusedSec, 300)
        XCTAssertEqual(back.session.breakUntilMs, 0)
        XCTAssertTrue(hasBreakEnded(back))
        XCTAssertEqual(back.creditedFromMs, 900_000, "focus resumes when the break ends")
    }

    func testBreakEndedIsReportedExactlyOnce() {
        var session = FocusEngine.startSession(task: "", presetId: "code", durationMin: 25, nowMs: 0)
        session = FocusEngine.startBreak(session, nowMs: 60_000, breakMinutes: 5)

        let during = tick(session, at: 200_000, allowLargeGap: false)
        XCTAssertFalse(hasBreakEnded(during))
        XCTAssertEqual(during.addedFocusedSec, 0)

        let crossing = tick(during.session, at: 361_000, allowLargeGap: false)
        XCTAssertTrue(hasBreakEnded(crossing))
        XCTAssertEqual(crossing.addedFocusedSec, 1)

        let after = tick(crossing.session, at: 362_000, allowLargeGap: false)
        XCTAssertFalse(hasBreakEnded(after))
        XCTAssertEqual(after.session.focusedSec, crossing.session.focusedSec + 1)
    }

    func testForegroundTicksDuringABreakNeverCreditFocus() {
        var session = FocusEngine.startSession(task: "", presetId: "code", durationMin: 25, nowMs: 0)
        session = FocusEngine.startBreak(session, nowMs: 0, breakMinutes: 5)
        var credited = 0
        for second in 1...299 {
            let r = tick(session, at: Int64(second) * 1_000, allowLargeGap: false)
            credited += r.addedFocusedSec
            session = r.session
        }
        XCTAssertEqual(credited, 0)
        XCTAssertEqual(session.focusedSec, 0)
    }

    func testSessionThatEndsAfterAnExpiredBreakIsDatedAtItsRealEnd() {
        // 25 min goal, 20 min done, 5 min break from 20:00, app away until 40:00.
        var session = FocusEngine.startSession(task: "", presetId: "code", durationMin: 25, nowMs: 0)
        session = tick(session, at: 1_200_000).session
        session = FocusEngine.startBreak(session, nowMs: 1_200_000, breakMinutes: 5)
        let r = tick(session, at: 2_400_000)
        XCTAssertFalse(r.session.active)
        XCTAssertEqual(r.session.focusedSec, 1_500)
        XCTAssertEqual(r.addedFocusedSec, 300)
        guard case .sessionCompleted(let summary, _)? = r.effects.last else {
            return XCTFail("expected the session to complete")
        }
        // Break ended at 25:00, five more minutes of focus: the goal was reached at 30:00.
        XCTAssertEqual(summary.completedAtMs, 1_800_000)
    }

    func testClockMovedBackwardsDoesNotFreezeTheSession() {
        var session = FocusEngine.startSession(task: "", presetId: "code", durationMin: 25, nowMs: 1_000_000)
        session.lastTickAtMs = 5_000_000                    // saved before the clock went back
        let r = tick(session, at: 1_000_000)
        XCTAssertEqual(r.session.lastTickAtMs, 1_000_000)
        XCTAssertEqual(tick(r.session, at: 1_060_000).session.focusedSec, 60)
    }
}

/// IOS-19: focus seen after midnight used to be credited to the day the app was reopened.
final class DaySplitTests: XCTestCase {

    private var utc: Calendar {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(secondsFromGMT: 0)!
        return cal
    }

    private func ms(_ day: Int, _ hour: Int, _ minute: Int, _ second: Int = 0) -> Int64 {
        let date = utc.date(from: DateComponents(year: 2026, month: 6, day: day, hour: hour, minute: minute, second: second))!
        return Int64(date.timeIntervalSince1970 * 1_000)
    }

    func testCreditSpanningMidnightIsSplitAcrossDays() {
        let credits = FocusEngine.splitByDay(fromMs: ms(9, 23, 50), seconds: 1_800, calendar: utc)
        XCTAssertEqual(credits, [
            DayCredit(dateKey: "2026-06-09", seconds: 600),
            DayCredit(dateKey: "2026-06-10", seconds: 1_200)
        ])
    }

    func testCreditWithinOneDayStaysOnThatDay() {
        XCTAssertEqual(
            FocusEngine.splitByDay(fromMs: ms(10, 9, 0), seconds: 1_500, calendar: utc),
            [DayCredit(dateKey: "2026-06-10", seconds: 1_500)]
        )
        XCTAssertEqual(FocusEngine.splitByDay(fromMs: ms(10, 9, 0), seconds: 0, calendar: utc), [])
    }

    func testSplitAlwaysAddsUpWithSubSecondStarts() {
        let start = ms(9, 23, 59, 59) + 500                  // half a second before midnight
        let credits = FocusEngine.splitByDay(fromMs: start, seconds: 2, calendar: utc)
        XCTAssertEqual(credits.map(\.seconds).reduce(0, +), 2)
        XCTAssertEqual(credits.last?.dateKey, "2026-06-10")
    }

    func testBackgroundSessionAcrossMidnightCountsOnBothDaysAndCompletesOnTheRightDay() {
        var session = FocusEngine.startSession(task: "", presetId: "code", durationMin: 30, nowMs: ms(9, 23, 50))
        // Reopened the next morning: the session ended at 00:20.
        let r = FocusEngine.evaluateTick(session: session, settings: Settings(), petName: "Pip", nowMs: ms(10, 8, 0))
        session = r.session
        let stats = FocusEngine.addFocusToStats([:], credits: FocusEngine.splitByDay(fromMs: r.creditedFromMs, seconds: r.addedFocusedSec, calendar: utc))
        XCTAssertEqual(stats["2026-06-09"]?.focusedSec, 600)
        XCTAssertEqual(stats["2026-06-10"]?.focusedSec, 1_200)
        guard case .sessionCompleted(let summary, _)? = r.effects.last else {
            return XCTFail("expected the session to complete")
        }
        XCTAssertEqual(summary.completedAtMs, ms(10, 0, 20), "dated at the real end, not at 08:00")
        XCTAssertFalse(session.active)
    }
}

final class StatsRedrawTests: XCTestCase {
    func testStatsRedrawOnlyWhenAShownValueChanges() {
        let a = ["2026-06-10": DailyStat(dateKey: "2026-06-10", focusedSec: 125)]
        var b = a
        b["2026-06-10"]?.focusedSec = 170
        XCTAssertTrue(FocusEngine.statsLookTheSame(a, b), "2:05 and 2:50 both show 2 min")
        b["2026-06-10"]?.focusedSec = 180
        XCTAssertFalse(FocusEngine.statsLookTheSame(a, b), "3 min is a new number on screen")

        var c = a
        c["2026-06-10"]?.sessionsCompleted = 1
        XCTAssertFalse(FocusEngine.statsLookTheSame(a, c))

        // The first second of a new day shows nothing yet.
        XCTAssertTrue(FocusEngine.statsLookTheSame([:], ["2026-06-11": DailyStat(dateKey: "2026-06-11", focusedSec: 1)]))
    }

    func testSessionPresetFromParts() {
        let presets = AppCatalog.defaultPresets()
        XCTAssertEqual(SessionFlow.sessionPreset(presets: presets, activePresetId: "code", sessionPresetId: "study").id, "study")
        XCTAssertEqual(SessionFlow.sessionPreset(presets: presets, activePresetId: "work", sessionPresetId: "gone").id, "work")
    }
}
