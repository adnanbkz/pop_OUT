import ActivityKit
import FamilyControls
import Observation
import UserNotifications
import PopOutCore
import UserNotifications
import XCTest
@testable import PopOut

// The session rules are tested in PopOutCore (swift test). These tests cover the thin layer
// that hands their results to iOS: alerts and their buttons, the Live Activity's content, and
// the runtime that saves and restores a session. They run inside the app on a simulator.

@MainActor
final class SessionAlertDeliveryTests: XCTestCase {
    func testGoalAlertCarriesTheNextStepButtons() {
        let done = SessionAlert(kind: .done, fireAtMs: 61_000, title: "Goal reached", body: "25m on Essay")
        let request = NotificationManager.request(for: done, nowMs: 1_000)
        XCTAssertEqual(request.identifier, "popout_session_done")
        XCTAssertEqual(request.content.title, "Goal reached")
        XCTAssertEqual(request.content.categoryIdentifier, SessionAlert.nextStepCategory)
        XCTAssertEqual((request.trigger as? UNTimeIntervalNotificationTrigger)?.timeInterval, 60)
    }

    func testOtherAlertsHaveNoButtons() {
        let halfway = SessionAlert(kind: .milestone, fireAtMs: 10_000, title: "Halfway", body: "")
        XCTAssertEqual(NotificationManager.request(for: halfway, nowMs: 0).content.categoryIdentifier, "")
        let breakOver = SessionAlert(kind: .breakOver, fireAtMs: 10_000, title: "Back to it", body: "")
        XCTAssertEqual(NotificationManager.request(for: breakOver, nowMs: 0).content.categoryIdentifier, "")
    }

    func testAnAlertThatIsAlreadyDueStillFires() {
        let late = SessionAlert(kind: .done, fireAtMs: 1_000, title: "", body: "")
        let trigger = NotificationManager.request(for: late, nowMs: 5_000).trigger as? UNTimeIntervalNotificationTrigger
        XCTAssertEqual(trigger?.timeInterval, 1)
    }

    func testButtonsAreTranslatedAndOnlyAnotherRoundOpensTheApp() {
        let category = NotificationManager.nextStepCategory(lang: .es)
        XCTAssertEqual(category.identifier, SessionAlert.nextStepCategory)
        XCTAssertEqual(category.actions.map(\.identifier), [SessionAlert.breakActionId, SessionAlert.againActionId])
        XCTAssertEqual(category.actions.map(\.title), ["Pausa de 5 min", "Otra ronda"])
        XCTAssertFalse(category.actions[0].options.contains(.foreground), "the break starts without opening the app")
        XCTAssertTrue(category.actions[1].options.contains(.foreground))
    }
}

@MainActor
final class LiveActivityContentTests: XCTestCase {
    private func snapshot(endsAtMs: Int64, isDone: Bool) -> LiveActivitySnapshot {
        LiveActivitySnapshot(
            taskName: "Essay", goalSec: 1_500, presetName: "Code", endsAtMs: endsAtMs, focusEndsAtMs: endsAtMs,
            isOnBreak: false, isDone: isDone, shieldActive: true, petId: "pip", petName: "Pip",
            doneText: "Goal reached", breakText: "On a break", breakOverText: "Break's over"
        )
    }

    func testRunningActivityGoesStaleAtTheEndOfItsCountdown() {
        let content = LiveActivityManager.content(for: snapshot(endsAtMs: 1_800_000_000_000, isDone: false))
        let end = Date(timeIntervalSince1970: 1_800_000_000)
        XCTAssertEqual(content.staleDate, end, "iOS redraws it as done instead of sitting at 0:00")
        XCTAssertEqual(content.state.endDate, end)
        XCTAssertEqual(content.state.doneText, "Goal reached")
    }

    func testFinalDoneStateNeverGoesStale() {
        let content = LiveActivityManager.content(for: snapshot(endsAtMs: 1_800_000_000_000, isDone: true))
        XCTAssertNil(content.staleDate)
        XCTAssertTrue(content.state.isDone)
    }

    func testActivityFromAnOlderVersionStillDecodes() throws {
        let old = Data(#"{"endDate": 800000000, "petId": "miso"}"#.utf8)
        let state = try JSONDecoder().decode(PopOutActivityAttributes.ContentState.self, from: old)
        XCTAssertEqual(state.focusEndDate, state.endDate)
        XCTAssertEqual(state.petId, "miso")
        XCTAssertFalse(state.isDone)
    }
}

@MainActor
final class AppRuntimeTests: XCTestCase {
    private var directory: URL!

    override func setUp() async throws {
        directory = FileManager.default.temporaryDirectory.appendingPathComponent("popout-tests-\(UUID().uuidString)")
    }

    override func tearDown() async throws {
        try? FileManager.default.removeItem(at: directory)
    }

    /// A runtime with its own data folder, like a fresh launch of the app.
    private func launch() -> AppRuntime {
        let runtime = AppRuntime(store: LocalStore(directory: directory))
        // Tests must not leave Live Activities on the simulator.
        runtime.updateSettings { $0.liveActivityEnabled = false }
        return runtime
    }

    func testRunningSessionSurvivesARelaunch() {
        let first = launch()
        first.selectPreset("study")
        first.startFocusSession(task: "Essay", durationMin: 25)
        XCTAssertTrue(first.session.active)

        let second = launch()
        XCTAssertTrue(second.session.active, "the session was saved, not only kept in memory")
        XCTAssertEqual(second.session.task, "Essay")
        XCTAssertEqual(second.sessionPreset.id, "study")

        second.stopFocusSession()
        XCTAssertFalse(launch().session.active)
    }

    func testBrowsingProfilesKeepsTheSessionsOwn() {
        let runtime = launch()
        runtime.selectPreset("code")
        runtime.startFocusSession(task: "", durationMin: 25)
        runtime.selectPreset("writing")
        XCTAssertEqual(runtime.activePreset.id, "writing")
        XCTAssertEqual(runtime.sessionPreset.id, "code")

        runtime.switchSessionPreset("writing")
        XCTAssertEqual(runtime.sessionPreset.id, "writing")
        XCTAssertEqual(runtime.shieldStatus, .off, "Writing only nudges")
    }

    func testSimulatorNeverClaimsAShield() {
        let runtime = launch()
        runtime.selectPreset("study")
        runtime.startFocusSession(task: "", durationMin: 25)
        XCTAssertEqual(runtime.shieldStatus, .needsPermission)
        XCTAssertFalse(runtime.screenTime.shieldActive)
    }

    func testTappingAnAlertOpensTheFocusTab() {
        let runtime = launch()
        runtime.selectedTab = .insights
        runtime.handleNotificationResponse(actionId: UNNotificationDefaultActionIdentifier)
        XCTAssertEqual(runtime.selectedTab, .focus)
        XCTAssertFalse(runtime.session.active)
    }

    func testBreakButtonDuringASessionStartsTheBreak() {
        let runtime = launch()
        runtime.startFocusSession(task: "", durationMin: 25)
        runtime.handleNotificationResponse(actionId: SessionAlert.breakActionId)
        XCTAssertGreaterThan(runtime.session.breakUntilMs, Int64(Date().timeIntervalSince1970 * 1000))
    }

    func testAnotherRoundStartsTheLastSessionAgain() {
        let runtime = launch()
        runtime.selectPreset("work")
        runtime.startFocusSession(task: "Report", durationMin: 45)
        runtime.stopFocusSession()
        runtime.selectPreset("code")
        runtime.selectedTab = .pets

        runtime.handleNotificationResponse(actionId: SessionAlert.againActionId)
        XCTAssertTrue(runtime.session.active)
        XCTAssertEqual(runtime.session.task, "Report")
        XCTAssertEqual(runtime.session.durationSec, 45 * 60)
        XCTAssertEqual(runtime.sessionPreset.id, "work")
        XCTAssertEqual(runtime.selectedTab, .focus)
        runtime.stopFocusSession()
    }

    func testATickRedrawsOnlyTheClock() {
        let runtime = launch()
        var clock = Date(timeIntervalSince1970: 1_800_000_000)
        runtime.now = { clock }
        runtime.startFocusSession(task: "Essay", durationMin: 25)
        clock += 1
        runtime.tick()

        var screensChanged: [String] = []
        withObservationTracking {
            _ = runtime.settings
            _ = runtime.presets
            _ = runtime.activePresetId
            _ = runtime.customPets
            _ = runtime.stats
            _ = runtime.sessionInfo
            _ = runtime.notice
            _ = runtime.sessionPreset
            _ = runtime.insights
        } onChange: {
            screensChanged.append("changed")
        }
        var clockChanged = false
        withObservationTracking {
            _ = runtime.session
        } onChange: {
            clockChanged = true
        }

        clock += 1
        runtime.tick()
        XCTAssertTrue(clockChanged, "the countdown moves")
        XCTAssertEqual(runtime.session.focusedSec, 2)
        XCTAssertTrue(screensChanged.isEmpty, "nothing but the clock redraws on a tick")
        runtime.stopFocusSession()
    }

    func testShownStatsCatchUpOnceAMinute() {
        let runtime = launch()
        var clock = Date(timeIntervalSince1970: 1_800_000_000)
        runtime.now = { clock }
        runtime.startFocusSession(task: "", durationMin: 25)
        var statsChanged = false
        withObservationTracking { _ = runtime.stats } onChange: { statsChanged = true }
        for _ in 0..<59 {
            clock += 1
            runtime.tick()
        }
        XCTAssertFalse(statsChanged)
        XCTAssertEqual(runtime.state.stats.values.map(\.focusedSec).reduce(0, +), 59, "the saved stats stay exact")
        clock += 1
        runtime.tick()
        XCTAssertTrue(statsChanged, "the first whole minute shows up")
        runtime.stopFocusSession()
    }

    // MARK: - IOS-12: each profile keeps its own Screen Time picks

    func testEachProfileKeepsItsOwnScreenTimePicks() {
        let runtime = launch()
        runtime.createPreset(name: "Gym", iconKey: "bolt", accentHex: 0x22C58B)
        let id = runtime.activePresetId
        XCTAssertEqual(runtime.activePreset.allowApps + runtime.activePreset.blockApps, [],
                       "no bundle IDs that iOS can't use")
        runtime.screenTime.setSelection(FamilyActivitySelection(), presetId: id, kind: .allowed)

        let reloaded = ScreenTimeShieldManager(store: LocalStore(directory: directory), presetIds: [])
        XCTAssertNotNil(reloaded.picks.selection(presetId: id, kind: .allowed), "saved with the app's data")
        XCTAssertNil(reloaded.picks.selection(presetId: id, kind: .shielded))
        XCTAssertNil(reloaded.picks.selection(presetId: "code", kind: .allowed), "other profiles are untouched")

        runtime.deletePreset(id)
        XCTAssertNil(runtime.screenTime.picks.selection(presetId: id, kind: .allowed), "a deleted profile's picks go")
    }

    func testTheOldSingleSelectionMovesIntoEveryProfile() throws {
        let legacy = try PropertyListEncoder().encode(FamilyActivitySelection())
        UserDefaults.standard.set(legacy, forKey: ScreenTimeShieldManager.legacySelectionKey)
        let manager = ScreenTimeShieldManager(store: LocalStore(directory: directory), presetIds: ["code", "work"])
        XCTAssertNotNil(manager.picks.selection(presetId: "code", kind: .shielded))
        XCTAssertNotNil(manager.picks.selection(presetId: "work", kind: .shielded))
        XCTAssertNil(UserDefaults.standard.data(forKey: ScreenTimeShieldManager.legacySelectionKey), "moved, not copied")
    }

    func testStrictShieldNeedsOnlyScreenTime() {
        let runtime = launch()
        runtime.selectPreset("study")
        runtime.startFocusSession(task: "", durationMin: 25)
        // The Simulator has no Screen Time; on an iPhone with it, Strict Shield is on with no picks.
        XCTAssertEqual(runtime.shieldStatus, .needsPermission)
        XCTAssertEqual(ShieldStatus.resolve(mode: .strictShield, authorized: true, selectedCount: 0), .active)
        runtime.stopFocusSession()
    }

    // MARK: - IOS-14: permissions in the app's words

    func testNotificationStatusMapsToWhatTheButtonCanDo() {
        XCTAssertEqual(NotificationManager.permission(from: .notDetermined), .notDetermined)
        XCTAssertEqual(NotificationManager.permission(from: .denied), .denied)
        XCTAssertEqual(NotificationManager.permission(from: .authorized), .granted)
        XCTAssertEqual(NotificationManager.permission(from: .provisional), .granted)
        // After a "no", iOS won't ask again: the row opens iOS Settings.
        XCTAssertEqual(NotificationManager.permission(from: .denied).action(canAskAgain: false), .openSettings)
    }

    func testScreenTimeStatusMapsAndTheSimulatorSaysItCantHaveIt() {
        XCTAssertEqual(ScreenTimeShieldManager.permission(from: .notDetermined), .notDetermined)
        XCTAssertEqual(ScreenTimeShieldManager.permission(from: .denied), .denied)
        XCTAssertEqual(ScreenTimeShieldManager.permission(from: .approved), .granted)
        let runtime = launch()
        XCTAssertEqual(runtime.screenTime.permission, .unavailable)
        XCTAssertTrue(runtime.screenTime.requiresPhysicalDeviceProvisioning)
    }

    func testTheWelcomeIsRememberedWithTheAppsData() {
        let runtime = launch()
        XCTAssertFalse(runtime.settings.onboardingDone)
        runtime.finishOnboarding()
        let reloaded = AppRuntime(store: LocalStore(directory: directory))
        XCTAssertTrue(reloaded.settings.onboardingDone)
    }
}
