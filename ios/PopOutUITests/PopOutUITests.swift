import XCTest

/// Drives the real app on a simulator to check what the screens show. Every launch uses its own
/// throwaway data (see AppDelegate.launchStore), so tests never touch the app's real data.
final class PopOutUITests: XCTestCase {
    private var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
    }

    override func tearDown() {
        app.terminate()
    }

    /// `fresh` starts like a first install; otherwise the data of the previous launch stays.
    private func launch(fresh: Bool = true, _ extra: [String] = []) {
        app.launchArguments = ["-popout-data", "uitests", "-popout-lang", "en"] + (fresh ? ["-popout-fresh"] : []) + extra
        app.launch()
    }

    private func openTab(_ name: String) {
        let tab = app.tabBars.buttons[name]
        XCTAssertTrue(tab.waitForExistence(timeout: 10), "tab \(name)")
        tab.tap()
    }

    // MARK: - IOS-09: iOS doesn't promise what it can't do

    func testSettingsHasNoNudgeOnlyTimings() {
        launch()
        openTab("Settings")
        XCTAssertTrue(app.switches["Haptics"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["Grace delay"].exists)
        XCTAssertFalse(app.staticTexts["Repeat nudge"].exists)
        XCTAssertFalse(app.staticTexts["Idle pause"].exists)
    }

    // MARK: - IOS-12: Profiles edit only what iOS uses

    func testProfilesShowOnlyWhatIOSCanShield() {
        launch()
        openTab("Profiles")
        let timerOnly = app.buttons["Timer only"]
        XCTAssertTrue(timerOnly.waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["Allowed Apps"].exists)
        XCTAssertFalse(app.staticTexts["Blocked IPs / CIDR"].exists)

        // Code uses App Shield; the Simulator has no Screen Time and says so instead of pretending.
        XCTAssertTrue(app.buttons["App Shield"].isSelected)
        XCTAssertTrue(app.staticTexts["Screen Time covers the apps you pick while you focus."].exists)
        XCTAssertTrue(app.staticTexts["Needs a real iPhone"].exists)

        timerOnly.tap()
        XCTAssertTrue(timerOnly.isSelected)
        XCTAssertTrue(app.staticTexts["A focus timer with your pet. Nothing is blocked."].exists)
        XCTAssertFalse(app.staticTexts["Needs a real iPhone"].exists)
    }
}
