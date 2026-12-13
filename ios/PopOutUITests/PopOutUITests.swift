import XCTest

/// Drives the real app on a simulator to check what the screens show. Every launch uses its own
/// throwaway data (see AppDelegate.launchStore), so tests never touch the app's real data.
final class PopOutUITests: XCTestCase {
    // Generous waits: the first test after a build can run on a busy Simulator.
    private var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
    }

    override func tearDown() {
        app.terminate()
    }

    /// `fresh` starts like a first install; otherwise the data of the previous launch stays.
    /// A fresh launch closes the welcome sheet unless the test wants to look at it.
    private func launch(fresh: Bool = true, keepWelcome: Bool = false, _ extra: [String] = []) {
        app.launchArguments = ["-popout-data", "uitests", "-popout-lang", "en"] + (fresh ? ["-popout-fresh"] : []) + extra
        app.launch()
        if fresh && !keepWelcome {
            let start = app.buttons["Get started"]
            XCTAssertTrue(start.waitForExistence(timeout: 10), "a first launch shows the welcome")
            start.tap()
        }
    }

    /// A button whose label contains `text` (a symbol next to the text may add a word).
    private func button(_ text: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    /// Taps "Start Focus" and answers iOS's notification question if it shows up.
    private func startFocus() {
        let start = button("Start Focus")
        XCTAssertTrue(start.waitForExistence(timeout: 15))
        start.tap()
        let alert = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        if alert.waitForExistence(timeout: 3) {
            alert.buttons.element(boundBy: 0).tap()
        }
        XCTAssertTrue(button("End Session").waitForExistence(timeout: 15))
    }

    /// Closes a confirmation dialog without choosing. Newer iOS shows it as a popover with no
    /// Cancel button (a tap outside closes it); older iOS shows a sheet with Cancel.
    private func dismissDialog() {
        let outside = app.otherElements["PopoverDismissRegion"]
        if outside.exists { outside.tap() } else { app.buttons["Cancel"].tap() }
    }

    private func openTab(_ name: String) {
        let tab = app.tabBars.buttons[name]
        XCTAssertTrue(tab.waitForExistence(timeout: 10), "tab \(name)")
        tab.tap()
        // On a busy Simulator a tap that lands while a dialog is still closing can be lost.
        if !isSelected(tab, within: 3) { tab.tap() }
        XCTAssertTrue(isSelected(tab, within: 10), "tab \(name) opens")
    }

    private func isSelected(_ element: XCUIElement, within timeout: TimeInterval) -> Bool {
        let selected = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isSelected == true"), object: element)
        return XCTWaiter().wait(for: [selected], timeout: timeout) == .completed
    }

    // MARK: - IOS-09: iOS doesn't promise what it can't do

    func testSettingsHasNoNudgeOnlyTimings() {
        launch()
        openTab("Settings")
        XCTAssertTrue(app.switches["Haptics"].waitForExistence(timeout: 15))
        XCTAssertFalse(app.staticTexts["Grace delay"].exists)
        XCTAssertFalse(app.staticTexts["Repeat nudge"].exists)
        XCTAssertFalse(app.staticTexts["Idle pause"].exists)
    }

    // MARK: - IOS-12: Profiles edit only what iOS uses

    func testProfilesShowOnlyWhatIOSCanShield() {
        launch()
        openTab("Profiles")
        let timerOnly = app.buttons["Timer only"]
        XCTAssertTrue(timerOnly.waitForExistence(timeout: 15))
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

    // MARK: - IOS-27: deleting a profile asks first, and never during its session

    func testDeletingAProfileAsksFirstAndNeverDuringItsSession() {
        launch()
        openTab("Profiles")
        app.buttons["New Profile"].tap()
        let name = app.textFields.firstMatch
        XCTAssertTrue(name.waitForExistence(timeout: 15))
        name.tap()
        name.typeText("Gym")
        app.buttons["Add"].tap()
        // Same as above: a tap while the keyboard is still moving can be lost.
        if !name.waitForNonExistence(timeout: 5) { app.buttons["Add"].tap() }

        let trash = app.buttons["Delete profile"]
        XCTAssertTrue(trash.waitForExistence(timeout: 15))
        trash.tap()
        XCTAssertTrue(app.staticTexts["Delete Gym?"].waitForExistence(timeout: 15))
        dismissDialog()
        XCTAssertTrue(trash.waitForExistence(timeout: 15), "nothing is deleted without a yes")

        // A session runs on Gym: its profile can't be deleted.
        openTab("Focus")
        startFocus()
        openTab("Profiles")
        XCTAssertTrue(button("Gym").waitForExistence(timeout: 15))
        XCTAssertFalse(app.buttons["Delete profile"].exists)

        openTab("Focus")
        button("End Session").tap()
        openTab("Profiles")
        XCTAssertTrue(trash.waitForExistence(timeout: 15))
        trash.tap()
        app.buttons["Delete"].tap()
        XCTAssertFalse(button("Gym").waitForExistence(timeout: 2))
    }

    // MARK: - IOS-14: a welcome on the first launch only, honest about iOS

    func testTheWelcomeShowsOnceAndExplainsWhatIOSAllows() {
        launch(keepWelcome: true)
        XCTAssertTrue(app.staticTexts["Welcome to pop_OUT"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["iOS doesn't let apps see which app you're using, so pop_OUT can't nudge you when you drift."].exists)
        XCTAssertTrue(app.staticTexts["Notifications"].exists)
        XCTAssertTrue(app.staticTexts["Needs a real iPhone"].exists, "Screen Time on the Simulator says so")
        app.buttons["Get started"].tap()
        XCTAssertFalse(app.staticTexts["Welcome to pop_OUT"].waitForExistence(timeout: 2))

        app.terminate()
        launch(fresh: false)
        XCTAssertTrue(app.tabBars.buttons["Focus"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["Welcome to pop_OUT"].waitForExistence(timeout: 2), "only once")
    }

    // MARK: - IOS-18: Insights show only numbers pop_OUT really has on iOS

    func testInsightsShowSessionsInsteadOfAlwaysEmptyDistractions() {
        launch()
        openTab("Insights")
        XCTAssertTrue(app.staticTexts["Your sessions"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Sessions (7 days)"].exists)
        XCTAssertTrue(app.staticTexts["Complete a focus session to see local stats."].exists)
        XCTAssertFalse(app.staticTexts["Top Distractions"].exists)
        XCTAssertFalse(app.staticTexts["Shielded"].exists)
    }

    // MARK: - IOS-21: statistics can be erased in the app, after a yes

    func testResetStatisticsAsksFirst() {
        launch()
        openTab("Settings")
        let reset = button("Reset statistics")
        XCTAssertTrue(reset.waitForExistence(timeout: 15))
        reset.tap()
        XCTAssertTrue(app.staticTexts["Reset statistics?"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.buttons["Reset"].exists)
        dismissDialog()
        XCTAssertFalse(app.staticTexts["Reset statistics?"].waitForExistence(timeout: 2))
    }

    // MARK: - IOS-UP-03: any length, remembered for next time

    func testACustomLengthIsRememberedAfterARelaunch() {
        launch()
        let custom = button("Custom")
        XCTAssertTrue(custom.waitForExistence(timeout: 15))
        XCTAssertTrue(button("25 min").isSelected, "a first launch offers 25 minutes")
        custom.tap()
        let wheel = app.pickerWheels.firstMatch
        XCTAssertTrue(wheel.waitForExistence(timeout: 15))
        wheel.adjust(toPickerWheelValue: "50 min")
        app.buttons["Done"].tap()
        XCTAssertTrue(button("50 min").waitForExistence(timeout: 15))
        XCTAssertTrue(button("50 min").isSelected)

        startFocus()
        button("End Session").tap()
        app.terminate()
        launch(fresh: false)
        XCTAssertTrue(button("50 min").waitForExistence(timeout: 15))
        XCTAssertTrue(button("50 min").isSelected)
    }

    // MARK: - IOS-22: VoiceOver can reach and tell apart every control

    func testVoiceOverLabelsAndSelectedStates() {
        launch()
        let pat = app.buttons["Pat Pip"]
        XCTAssertTrue(pat.waitForExistence(timeout: 15), "the pet is a button")
        pat.tap()
        XCTAssertTrue(button("Code").isSelected, "the chosen profile says so")
        XCTAssertFalse(button("Work").isSelected)

        openTab("Settings")
        XCTAssertTrue(app.buttons["English"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.buttons["English"].isSelected)
        XCTAssertFalse(app.buttons["Español"].isSelected)

        openTab("Insights")
        let bars = app.descendants(matching: .any).matching(NSPredicate(format: "value == %@", "0 minutes"))
        XCTAssertTrue(bars.firstMatch.waitForExistence(timeout: 15), "each day's bar reads its minutes")
        XCTAssertEqual(bars.count, 7)

        // The icons in New Profile have names, not the symbols' English file names.
        openTab("Profiles")
        app.buttons["New Profile"].tap()
        let energy = app.buttons["Energy"]
        XCTAssertTrue(energy.waitForExistence(timeout: 15))
        XCTAssertFalse(energy.isSelected)
        energy.tap()
        XCTAssertTrue(isSelected(energy, within: 5), "the chosen icon says so")
        XCTAssertEqual(energy.label, "Energy")
    }

    // MARK: - IOS-17: text follows the iPhone's text size

    func testLabelsGrowWithLargerTextSizes() {
        launch()
        openTab("Settings")
        let label = app.staticTexts["Language"]
        XCTAssertTrue(label.waitForExistence(timeout: 15))
        let normal = label.frame.height
        // A day of the Insights chart: its bar plus its weekday letters.
        openTab("Insights")
        let day = app.descendants(matching: .any).matching(NSPredicate(format: "value == %@", "0 minutes")).firstMatch
        XCTAssertTrue(day.waitForExistence(timeout: 15))
        let normalDay = day.frame.height
        app.terminate()

        launch(fresh: false, ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL"])
        openTab("Settings")
        XCTAssertTrue(label.waitForExistence(timeout: 15))
        XCTAssertGreaterThan(label.frame.height, normal * 1.5, "Larger Accessibility Sizes make labels bigger")
        openTab("Insights")
        XCTAssertTrue(day.waitForExistence(timeout: 15))
        XCTAssertGreaterThan(day.frame.height, normalDay + 6, "the weekday letters grow too")
    }
}
