import XCTest
@testable import PopOutCore

final class PermissionTests: XCTestCase {
    func testTheButtonDoesWhatTheStateAllows() {
        XCTAssertEqual(PermissionState.notDetermined.action(canAskAgain: false), .request)
        // Notifications: iOS asks once, then only iOS Settings can turn them on.
        XCTAssertEqual(PermissionState.denied.action(canAskAgain: false), .openSettings)
        // Screen Time can be asked again after "Don't Allow".
        XCTAssertEqual(PermissionState.denied.action(canAskAgain: true), .request)
        XCTAssertEqual(PermissionState.granted.action(canAskAgain: true), .none)
        XCTAssertEqual(PermissionState.unavailable.action(canAskAgain: true), .none)
    }

    func testReadyDependsOnWhatTheProfileNeeds() {
        XCTAssertTrue(SetupReadiness.isReady(mode: .gentle, notifications: .granted, screenTime: .unavailable),
                      "a timer-only profile doesn't need Screen Time")
        XCTAssertFalse(SetupReadiness.isReady(mode: .softApp, notifications: .granted, screenTime: .denied))
        XCTAssertFalse(SetupReadiness.isReady(mode: .strictShield, notifications: .granted, screenTime: .notDetermined))
        XCTAssertTrue(SetupReadiness.isReady(mode: .strictShield, notifications: .granted, screenTime: .granted))
        XCTAssertFalse(SetupReadiness.isReady(mode: .gentle, notifications: .denied, screenTime: .granted),
                       "without notifications a session can end unnoticed")
    }

    func testOnlyTheFirstStartAsksForNotifications() {
        XCTAssertTrue(SetupReadiness.asksForNotificationsAtStart(.notDetermined))
        XCTAssertFalse(SetupReadiness.asksForNotificationsAtStart(.denied))
        XCTAssertFalse(SetupReadiness.asksForNotificationsAtStart(.granted))
    }

    func testOlderSettingsShowTheWelcomeOnceAndNewOnesRememberIt() throws {
        let old = try JSONDecoder().decode(Settings.self, from: Data(#"{"lang":"es","theme":"paper"}"#.utf8))
        XCTAssertFalse(old.onboardingDone)
        XCTAssertEqual(old.lang, .es)
        var seen = Settings()
        seen.onboardingDone = true
        let again = try JSONDecoder().decode(Settings.self, from: JSONEncoder().encode(seen))
        XCTAssertTrue(again.onboardingDone)
    }
}
