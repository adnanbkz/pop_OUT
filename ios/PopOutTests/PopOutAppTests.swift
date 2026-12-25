import ActivityKit
import FamilyControls
import ImageIO
import Observation
import PopOutCore
import SwiftUI
import UIKit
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

    // CODEX-22: iOS gives each update one redraw of its own. During a break it was spent on the
    // break's end, so a session that also reached its goal while pop_OUT slept stayed at 0:00
    // with Break and End buttons. It goes to the goal now; the widget draws the break's end
    // from the dates.
    func testABreakGoesStaleAtTheGoalNotAtTheBreakEnd() {
        var onBreak = snapshot(endsAtMs: 1_800_000_000_000, isDone: false)
        onBreak.isOnBreak = true
        onBreak.focusEndsAtMs = 1_800_001_200_000
        let content = LiveActivityManager.content(for: onBreak)
        XCTAssertEqual(content.staleDate, Date(timeIntervalSince1970: 1_800_001_200), "iOS draws the goal on its own")
        XCTAssertEqual(content.state.endDate, Date(timeIntervalSince1970: 1_800_000_000), "the widget still knows when the break ends")
        XCTAssertTrue(content.state.isOnBreak)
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
        XCTAssertEqual(LiveActivityAction.shown(in: .focus, labels: state.buttonLabels), [], "no labels, no buttons")
    }

    // MARK: - IOS-UP-01: buttons on the Live Activity

    func testButtonLabelsReachTheActivity() {
        var running = snapshot(endsAtMs: 1_800_000_000_000, isDone: false)
        running.breakButtonText = "Pausa 5m"
        running.resumeButtonText = "Seguir"
        running.endButtonText = "Terminar"
        let state = LiveActivityManager.content(for: running).state
        XCTAssertEqual(state.buttonLabels, [.takeBreak: "Pausa 5m", .resume: "Seguir", .end: "Terminar"])
        XCTAssertEqual(LiveActivityAction.shown(in: .focus, labels: state.buttonLabels), [.takeBreak, .end])
    }

    // iOS can read these names out or show them (for example if a button fails), so they come
    // in every language the app has, like the rest of its text.
    func testButtonIntentNamesAreTranslated() {
        func shown(_ title: LocalizedStringResource, in code: String) -> String {
            var resource = title
            resource.locale = Locale(identifier: code)
            return String(localized: resource)
        }
        let titles = [TakeBreakIntent.title, ResumeFocusIntent.title, EndSessionIntent.title]
        XCTAssertEqual(titles.map { shown($0, in: "en") }, ["Take a 5-minute break", "Resume focus", "End session"])
        for code in ["es", "zh-Hans", "ar", "fr"] {
            for title in titles {
                XCTAssertNotEqual(shown(title, in: code), shown(title, in: "en"), "\(code): \(title.key)")
            }
        }
        XCTAssertEqual(shown(EndSessionIntent.title, in: "es"), "Terminar la sesión")
    }

    func testButtonIntentsStayOutOfShortcutsAndSpotlight() {
        XCTAssertFalse(TakeBreakIntent.isDiscoverable)
        XCTAssertFalse(ResumeFocusIntent.isDiscoverable)
        XCTAssertFalse(EndSessionIntent.isDiscoverable)
        XCTAssertFalse(TakeBreakIntent.openAppWhenRun, "a break starts without opening the app")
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

    func testLiveActivityButtonsActLikeTheAppsOwn() async {
        let runtime = launch()
        runtime.startFocusSession(task: "Essay", durationMin: 25)
        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)

        await runtime.handleLiveActivityAction(.takeBreak)
        XCTAssertGreaterThan(runtime.session.breakUntilMs, nowMs + 4 * 60_000, "a five-minute break")
        XCTAssertTrue(runtime.sessionInfo.active)

        await runtime.handleLiveActivityAction(.resume)
        XCTAssertEqual(runtime.session.breakUntilMs, 0)

        await runtime.handleLiveActivityAction(.end)
        XCTAssertFalse(runtime.session.active)
        XCTAssertEqual(runtime.lastSessionSummary?.reachedGoal, false)
        XCTAssertFalse(AppRuntime(store: LocalStore(directory: directory)).session.active, "saved as ended")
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
        // Every kind of approval counts as on, including newer ones such as
        // .approvedWithDataAccess (iOS 26.4), which used to read as "denied".
        for raw in 0...8 {
            guard let status = AuthorizationStatus(rawValue: raw), status != .notDetermined, status != .denied else { continue }
            XCTAssertEqual(ScreenTimeShieldManager.permission(from: status), .granted, "\(status)")
        }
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

    // MARK: - IOS-21: importing, deleting pets and erasing stats

    private func png(width: Int, height: Int) -> Data {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: width, height: height), format: format).pngData { ctx in
            UIColor.systemTeal.setFill()
            ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
        }
    }

    private func pixelSize(of url: URL) -> (Int, Int)? {
        guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
              let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any],
              let w = props[kCGImagePropertyPixelWidth] as? Int,
              let h = props[kCGImagePropertyPixelHeight] as? Int else { return nil }
        return (w, h)
    }

    func testABigSheetIsSavedAt1024By1280NotAtTheScreensScale() throws {
        let runtime = launch()
        XCTAssertNil(runtime.importCustomSprite(data: png(width: 2048, height: 2560)))
        let pet = try XCTUnwrap(runtime.customPets.last)
        XCTAssertEqual(runtime.settings.petId, pet.id, "the new pet is chosen")
        let size = try XCTUnwrap(pixelSize(of: XCTUnwrap(runtime.customSpriteURL(for: pet))))
        XCTAssertEqual(size.0, 1024)
        XCTAssertEqual(size.1, 1280)
    }

    func testPicturesThatArentSpriteSheetsAreRefused() {
        let runtime = launch()
        XCTAssertEqual(runtime.importCustomSprite(data: png(width: 1200, height: 1200)), .wrongShape)
        XCTAssertEqual(runtime.importCustomSprite(data: png(width: 120, height: 150)), .tooSmall)
        XCTAssertEqual(runtime.importCustomSprite(data: Data("not a picture".utf8)), .unreadable)
        XCTAssertTrue(runtime.customPets.isEmpty)
    }

    func testDeletingAPetRemovesItsPictureAndPipTakesOver() throws {
        let runtime = launch()
        runtime.importCustomSprite(data: png(width: 512, height: 640))
        let pet = try XCTUnwrap(runtime.customPets.last)
        let url = try XCTUnwrap(runtime.customSpriteURL(for: pet))
        XCTAssertTrue(FileManager.default.fileExists(atPath: url.path))

        runtime.deleteCustomPet(pet.id)
        XCTAssertFalse(FileManager.default.fileExists(atPath: url.path))
        XCTAssertTrue(runtime.customPets.isEmpty)
        XCTAssertEqual(runtime.settings.petId, "pip")
        XCTAssertTrue(AppRuntime(store: LocalStore(directory: directory)).customPets.isEmpty, "saved")
    }

    func testImportedPetsNeverShareAName() throws {
        let runtime = launch()
        runtime.updateSettings { $0.lang = .en }
        for _ in 0..<3 { runtime.importCustomSprite(data: png(width: 256, height: 320)) }
        XCTAssertEqual(runtime.customPets.map(\.name), ["Pet 1", "Pet 2", "Pet 3"])
        runtime.deleteCustomPet(try XCTUnwrap(runtime.customPets.first { $0.name == "Pet 2" }).id)
        runtime.importCustomSprite(data: png(width: 256, height: 320))
        XCTAssertEqual(runtime.customPets.map(\.name), ["Pet 1", "Pet 3", "Pet 2"])
    }

    func testResetStatisticsErasesTheHistory() {
        let runtime = launch()
        runtime.startFocusSession(task: "", durationMin: 25)
        runtime.now = { Date().addingTimeInterval(120) }
        runtime.stopFocusSession()
        XCTAssertFalse(runtime.stats.isEmpty)
        XCTAssertNotNil(runtime.lastSessionSummary)

        XCTAssertNotNil(runtime.sessionInfo.completedSummary)

        runtime.resetStatistics()
        XCTAssertTrue(runtime.stats.isEmpty)
        XCTAssertNil(runtime.lastSessionSummary)
        XCTAssertNil(runtime.sessionInfo.completedSummary, "the Focus tab's summary card goes too")
        XCTAssertFalse(runtime.sessionInfo.completed)
        let reloaded = AppRuntime(store: LocalStore(directory: directory))
        XCTAssertTrue(reloaded.stats.isEmpty, "erased from the saved file too")

        // An old goal alert's "Another round" still starts a session.
        runtime.handleNotificationResponse(actionId: SessionAlert.againActionId)
        XCTAssertTrue(runtime.session.active)
        runtime.stopFocusSession()
    }

    // The rules are tested in PopOutCore; this checks the runtime keeps where the reset happened.
    func testAResetDuringASessionKeepsItRunningAndCountsFromThen() {
        let runtime = launch()
        var clock = Date()
        runtime.now = { clock }
        runtime.startFocusSession(task: "Essay", durationMin: 25)
        clock += 120
        runtime.resetStatistics()
        XCTAssertTrue(runtime.session.active)
        XCTAssertTrue(runtime.stats.isEmpty)
        XCTAssertEqual(runtime.session.focusSecBeforeStatsReset, 120)
        XCTAssertEqual(launch().session.focusSecBeforeStatsReset, 120, "saved with the session")
        runtime.stopFocusSession()
    }

    // MARK: - Erasing leaves no copy behind

    private var stateFile: StateFileStore { StateFileStore(directory: directory) }

    /// Every file in the app's data folder whose bytes contain `text`.
    private func filesContaining(_ text: String) -> [String] {
        let needle = Data(text.utf8)
        let files = FileManager.default.enumerator(at: directory, includingPropertiesForKeys: nil)?
            .compactMap { $0 as? URL } ?? []
        return files.filter { (try? Data(contentsOf: $0))?.range(of: needle) != nil }.map(\.lastPathComponent)
    }

    /// A launch after the data file was cut short (a crash while writing): the app sets the file
    /// aside as a damaged copy, which still holds the old stats and the last task's name.
    private func launchAfterTheFileWasDamaged() throws -> AppRuntime {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        var old = PersistedState()
        old.stats = ["2026-12-01": DailyStat(dateKey: "2026-12-01", focusedSec: 1_500, sessionsCompleted: 1)]
        old.lastSessionSummary = SessionSummary(
            task: "SECRET TASK NAME", presetId: "code", focusedSec: 1_500, goalSec: 1_500,
            distractCount: 0, blockedCount: 0, completedAtMs: 1_764_590_000_000, reachedGoal: true
        )
        let data = try StateCodec.encode(old)
        try data.prefix(data.count - 20).write(to: stateFile.fileURL)
        let runtime = launch()
        XCTAssertTrue(runtime.stats.isEmpty, "the damaged file was set aside")
        XCTAssertEqual(stateFile.backupURLs().count, 1)
        XCTAssertEqual(filesContaining("SECRET TASK NAME").count, 1)
        return runtime
    }

    // Reset statistics used to leave the erased stats and task name in the damaged copy until
    // pop_OUT was uninstalled.
    func testResetStatisticsAlsoDeletesTheDamagedCopies() throws {
        let runtime = try launchAfterTheFileWasDamaged()
        runtime.resetStatistics()
        XCTAssertTrue(stateFile.backupURLs().isEmpty)
        XCTAssertEqual(filesContaining("SECRET TASK NAME"), [])
        XCTAssertEqual(filesContaining("2026-12-01"), [])
    }

    func testDeletingAProfileAlsoDeletesTheDamagedCopies() throws {
        let runtime = try launchAfterTheFileWasDamaged()
        runtime.createPreset(name: "Gym", iconKey: "bolt", accentHex: 0x22C58B)
        runtime.deletePreset(runtime.activePresetId)
        XCTAssertTrue(stateFile.backupURLs().isEmpty)
        XCTAssertEqual(filesContaining("SECRET TASK NAME"), [])
    }

    func testDeletingAPetAlsoDeletesTheDamagedCopies() throws {
        let runtime = try launchAfterTheFileWasDamaged()
        runtime.importCustomSprite(data: png(width: 256, height: 320))
        runtime.deleteCustomPet(try XCTUnwrap(runtime.customPets.last).id)
        XCTAssertTrue(stateFile.backupURLs().isEmpty)
        XCTAssertEqual(filesContaining("SECRET TASK NAME"), [])
    }

    // A pet whose entry in the data file can't be read is dropped from Pets, so its picture
    // could never be deleted from the app. It used to stay on the phone until uninstall.
    func testPicturesNoPetUsesAreDeletedAtLaunch() throws {
        let runtime = launch()
        runtime.importCustomSprite(data: png(width: 256, height: 320))
        runtime.importCustomSprite(data: png(width: 256, height: 320))
        let kept = try XCTUnwrap(runtime.customPets.first)
        let dropped = try XCTUnwrap(runtime.customPets.last)
        let keptURL = try XCTUnwrap(runtime.customSpriteURL(for: kept))
        let droppedURL = try XCTUnwrap(runtime.customSpriteURL(for: dropped))

        // Break only the second pet's entry (no name): the rest of the file still loads.
        var json = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: stateFile.fileURL)) as? [String: Any])
        var pets = try XCTUnwrap(json["customPets"] as? [[String: Any]])
        pets[1].removeValue(forKey: "name")
        json["customPets"] = pets
        try JSONSerialization.data(withJSONObject: json).write(to: stateFile.fileURL)

        let relaunched = launch()
        XCTAssertEqual(relaunched.customPets.map(\.id), [kept.id])
        XCTAssertTrue(FileManager.default.fileExists(atPath: keptURL.path), "a listed pet keeps its picture")
        XCTAssertFalse(FileManager.default.fileExists(atPath: droppedURL.path))

        // A file that can't be read at all is set aside, and the pictures of its pets stay with
        // it, also at the next launch. They go when the copy is erased.
        try Data("{ not json".utf8).write(to: stateFile.fileURL)
        XCTAssertTrue(launch().customPets.isEmpty)
        let later = launch()
        XCTAssertTrue(FileManager.default.fileExists(atPath: keptURL.path))
        later.resetStatistics()
        XCTAssertFalse(FileManager.default.fileExists(atPath: keptURL.path))
    }

    func testASaveThatFailsIsSaidUntilOneWorks() throws {
        let runtime = launch()
        XCTAssertFalse(runtime.saveFailed)
        try? FileManager.default.removeItem(at: directory)
        try Data("in the way".utf8).write(to: directory)  // a file where the folder should be
        runtime.updateSettings { $0.hapticsEnabled.toggle() }
        XCTAssertTrue(runtime.saveFailed)

        try FileManager.default.removeItem(at: directory)
        runtime.updateSettings { $0.hapticsEnabled.toggle() }
        XCTAssertFalse(runtime.saveFailed)
    }

    // MARK: - IOS-20: pet pictures stay small in memory

    private func pngFile(width: Int, height: Int) throws -> URL {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let url = directory.appendingPathComponent("sheet-\(width)x\(height).png")
        try png(width: width, height: height).write(to: url)
        return url
    }

    func testAnOversizedSheetIsDecodedAtMost1024By1280AndNeverScaledUp() throws {
        let big = try XCTUnwrap(SpriteSheetCache.decode(pngFile(width: 3072, height: 3840), maxPixels: SpriteSheetCache.maxSheetPixels))
        XCTAssertEqual(big.width, 1024)
        XCTAssertEqual(big.height, 1280)
        let small = try XCTUnwrap(SpriteSheetCache.decode(pngFile(width: 512, height: 640), maxPixels: SpriteSheetCache.maxSheetPixels))
        XCTAssertEqual(small.width, 512)
        XCTAssertEqual(small.height, 640)
    }

    func testABuiltInPetIsCutIntoItsTwentyFramesAndAStillIsSmall() throws {
        let cache = SpriteSheetCache(notificationCenter: NotificationCenter())
        let pip = AppCatalog.builtInPets[0]
        let set = try XCTUnwrap(cache.frames(for: pip, customURL: nil))
        XCTAssertEqual(set.frames.count, 20)
        XCTAssertEqual(set.frame(col: 3, row: 4)?.width, 256)

        cache.removeAll()
        let still = try XCTUnwrap(cache.still(for: pip, customURL: nil, row: 0, pixels: 216))
        XCTAssertLessThanOrEqual(still.width, 216)
        XCTAssertFalse(cache.hasFrames(petId: pip.id), "a still doesn't keep the whole sheet")
    }

    func testAMemoryWarningDropsEveryDecodedSheet() throws {
        let center = NotificationCenter()
        let cache = SpriteSheetCache(notificationCenter: center)
        let pip = AppCatalog.builtInPets[0]
        XCTAssertNotNil(cache.frames(for: pip, customURL: nil))
        XCTAssertTrue(cache.hasFrames(petId: pip.id))
        center.post(name: UIApplication.didReceiveMemoryWarningNotification, object: nil)
        XCTAssertFalse(cache.hasFrames(petId: pip.id))
    }

    // MARK: - IOS-17: each design size grows like the nearest text style

    // MARK: - IOS-22: every profile icon has a name VoiceOver can read, in every language

    func testEveryProfileIconHasATranslatedName() {
        for lang in Lang.allCases {
            let names = presetIconKeys.map { I18n.t(lang, presetIconLabelKey($0)) }
            XCTAssertFalse(names.contains { $0.hasPrefix("preset_") }, "\(lang): \(names)")
            XCTAssertEqual(Set(names).count, presetIconKeys.count, "\(lang): each icon sounds different")
        }
        XCTAssertEqual(presetIconKeys.map { I18n.t(.en, presetIconLabelKey($0)) }, ["Code", "Work", "Study", "Writing", "Energy"])
    }

    func testDesignSizesFollowTheNearestTextStyle() {
        XCTAssertEqual(FontScale.textStyle(for: 11), .caption2)
        XCTAssertEqual(FontScale.textStyle(for: 12), .caption)
        XCTAssertEqual(FontScale.textStyle(for: 13), .footnote)
        XCTAssertEqual(FontScale.textStyle(for: 14), .subheadline)
        XCTAssertEqual(FontScale.textStyle(for: 15), .subheadline)
        XCTAssertEqual(FontScale.textStyle(for: 16), .callout)
        XCTAssertEqual(FontScale.textStyle(for: 18), .body)
        XCTAssertEqual(FontScale.textStyle(for: 24), .title2)
        XCTAssertEqual(FontScale.textStyle(for: 26), .title)
        XCTAssertEqual(FontScale.textStyle(for: 40), .largeTitle)
    }
}
