import XCTest
@testable import PopOutCore

/// IOS-UP-01: the buttons and progress bar on the Lock Screen and Dynamic Island.
final class LiveActivityButtonTests: XCTestCase {
    func testEachButtonActsLikeTheAppsOwn() {
        XCTAssertEqual(LiveActivityAction.takeBreak.event, .startBreak(minutes: 5))
        XCTAssertEqual(LiveActivityAction.resume.event, .endBreak)
        XCTAssertEqual(LiveActivityAction.end.event, .stop)
    }

    func testButtonsFollowThePhase() {
        XCTAssertEqual(LiveActivityAction.available(in: .focus), [.takeBreak, .end])
        XCTAssertEqual(LiveActivityAction.available(in: .onBreak), [.resume, .end])
        XCTAssertEqual(LiveActivityAction.available(in: .breakOver), [.takeBreak, .end], "focus counts again")
        XCTAssertEqual(LiveActivityAction.available(in: .done), [], "a tap opens the app instead")
    }

    func testAnActivityWithoutLabelsShowsNoButtons() {
        let labels: [LiveActivityAction: String] = [.takeBreak: "5m Break", .resume: "Resume", .end: "End Session"]
        XCTAssertEqual(LiveActivityAction.shown(in: .onBreak, labels: labels), [.resume, .end])
        XCTAssertEqual(LiveActivityAction.shown(in: .focus, labels: [:]), [], "started by an older version")
        XCTAssertEqual(LiveActivityAction.shown(in: .focus, labels: [.takeBreak: "", .end: "End"]), [.end])
    }

    func testTheBarStartsWhereZeroPercentWouldHaveBeen() {
        let focusEnd = Date(timeIntervalSince1970: 10_000)
        let interval = LiveActivityProgress.focusInterval(goalSec: 1_500, focusEnd: focusEnd)
        XCTAssertEqual(interval.lowerBound, Date(timeIntervalSince1970: 8_500))
        XCTAssertEqual(interval.upperBound, focusEnd)
        let empty = LiveActivityProgress.focusInterval(goalSec: 0, focusEnd: focusEnd)
        XCTAssertEqual(empty.lowerBound, empty.upperBound)
    }

    func testTheBarStandsStillDuringABreak() {
        // 25-minute goal, a break ending at 15:00 with 15 minutes still to go: 40% done.
        let fraction = LiveActivityProgress.fractionDone(
            goalSec: 1_500,
            breakEnd: Date(timeIntervalSince1970: 900),
            focusEnd: Date(timeIntervalSince1970: 1_800)
        )
        XCTAssertEqual(fraction, 0.4, accuracy: 0.0001)
        XCTAssertEqual(LiveActivityProgress.fractionDone(goalSec: 0, breakEnd: .distantPast, focusEnd: .distantPast), 1)
        XCTAssertEqual(LiveActivityProgress.fractionDone(
            goalSec: 60, breakEnd: Date(timeIntervalSince1970: 0), focusEnd: Date(timeIntervalSince1970: 600)
        ), 0, "never below zero")
    }
}
