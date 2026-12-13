import XCTest
@testable import PopOutCore

/// Plays the part of the iPhone: carries out the flow's commands and remembers what is on.
/// Only `saved` survives the app being killed; shields, alerts and Live Activities live in iOS.
private struct FakePhone {
    var shield: BlockMode?
    /// Whose picks were shielded, and how.
    var shieldTarget: ShieldTarget?
    var resumeTarget: ShieldTarget?
    /// What the app last shielded; the monitor extension puts back the same apps.
    var lastShield: BlockMode?
    var pendingAlerts: [String: SessionAlert] = [:]
    var liveActivity: LiveActivitySnapshot?
    var liveActivityStarts = 0
    var endedLiveActivity: LiveActivitySnapshot?
    var releaseWindow: ShieldReleaseWindow?
    var resumeWindow: ShieldResumeWindow?
    var notice: OverlayNotice?
    var celebrations = 0
    var saved: PersistedState?

    mutating func apply(_ step: SessionStep) {
        for command in step.commands {
            switch command {
            case .applyShield(let target):
                shield = target.mode
                lastShield = target.mode
                shieldTarget = target
            case .clearShield: shield = nil
            case .scheduleAlerts(let alerts):
                pendingAlerts = Dictionary(uniqueKeysWithValues: alerts.map { ($0.id, $0) })
            case .cancelAlerts: pendingAlerts = pendingAlerts.filter { $0.value.kind == .restOver }
            case .removeDeliveredAlerts: break
            case .startLiveActivity(let s):
                liveActivity = s
                liveActivityStarts += 1
            case .updateLiveActivity(let s): liveActivity = s
            case .endLiveActivity(let final):
                endedLiveActivity = final
                liveActivity = nil
            case .scheduleShieldRelease(let window): releaseWindow = window
            case .cancelShieldRelease: releaseWindow = nil
            case .scheduleShieldResume(let window, let target):
                resumeWindow = window
                resumeTarget = target
            case .cancelShieldResume: resumeWindow = nil
            case .showNotice(let n): notice = n
            case .clearNotice: notice = nil
            case .celebrate: celebrations += 1
            case .save: saved = step.state
            }
        }
    }

    /// What iOS does on its own while time passes: the Screen Time monitor shields the apps
    /// again when a break ends and lifts the shields at the end of its window, and due alerts
    /// are delivered.
    mutating func letTimePass(until nowMs: Int64) {
        if let resume = resumeWindow, resume.startMs <= nowMs {
            if ShieldResumeWindow.shouldReapplyShields(
                resumeStartMs: resume.startMs, releaseEndMs: releaseWindow?.endMs, nowMs: resume.startMs
            ) {
                shield = lastShield
            }
            resumeWindow = nil
        }
        if let window = releaseWindow, window.endMs <= nowMs {
            shield = nil
            releaseWindow = nil
        }
        pendingAlerts = pendingAlerts.filter { $0.value.fireAtMs > nowMs }
    }
}

private struct Harness {
    var state: PersistedState
    var session = FocusSession()
    var phone = FakePhone()
    var authorized = true
    var selectedApps = 3
    /// Picks per profile; a profile not listed has `selectedApps`.
    var selectedAppsByPreset: [String: Int] = [:]
    var calendar: Calendar

    init(state: PersistedState = PersistedState()) {
        self.state = state
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(secondsFromGMT: 0)!
        calendar = cal
    }

    @discardableResult
    mutating func send(_ event: SessionEvent, atMs nowMs: Int64) -> SessionStep {
        phone.letTimePass(until: nowMs)
        let world = SessionWorld(
            nowMs: nowMs, petId: "pip", petName: "Pip",
            shieldAuthorized: authorized, shieldSelectionCount: selectedApps,
            shieldSelectionCounts: selectedAppsByPreset, calendar: calendar
        )
        let step = SessionFlow.handle(event, state: state, session: session, world: world)
        state = step.state
        session = step.session
        phone.apply(step)
        return step
    }

    /// iOS ends the app: only what was saved comes back.
    mutating func killAndRelaunch(atMs nowMs: Int64) -> SessionStep {
        state = phone.saved ?? PersistedState()
        session = FocusSession()
        phone.notice = nil
        return send(.launch, atMs: nowMs)
    }
}

private let minute: Int64 = 60_000
/// 2026-06-10 09:00 UTC, so stats land on a known day.
private let t0: Int64 = 1_781_082_000_000

final class SessionFlowTests: XCTestCase {

    // MARK: - IOS-05: the running session is saved and restored

    func testPersistedStateRoundTripsActiveSession() throws {
        var session = FocusEngine.startSession(task: "Essay", presetId: "study", durationMin: 45, nowMs: t0)
        session.focusedSec = 300
        session.breakUntilMs = t0 + 10 * minute
        let state = PersistedState(activePresetId: "study", activeSession: session)
        let decoded = StateCodec.decode(try StateCodec.encode(state))
        XCTAssertEqual(decoded.activeSession, session)
        XCTAssertEqual(decoded, state)
    }

    func testOnlyARunningSessionIsRestoredFromTheFile() throws {
        var finished = FocusEngine.startSession(task: "", presetId: "code", durationMin: 25, nowMs: t0)
        finished.active = false
        let decoded = StateCodec.decode(try StateCodec.encode(PersistedState(activeSession: finished)))
        XCTAssertNil(decoded.activeSession)
        XCTAssertNil(StateCodec.decode(Data("{}".utf8)).activeSession, "older files have no session")
    }

    func testStartingSavesTheSessionAndTurnsEverythingOn() {
        var h = Harness()
        let step = h.send(.start(task: "Essay", durationMin: 25, presetId: "code"), atMs: t0)
        XCTAssertTrue(h.session.active)
        XCTAssertEqual(h.phone.saved?.activeSession, h.session, "saved right away, not only on backgrounding")
        XCTAssertEqual(h.phone.shield, .softApp)
        XCTAssertEqual(h.phone.pendingAlerts["popout_session_done"]?.fireAtMs, t0 + 25 * minute)
        XCTAssertEqual(h.phone.pendingAlerts["popout_milestone_50"]?.fireAtMs, t0 + 750_000)
        XCTAssertEqual(h.phone.liveActivityStarts, 1)
        XCTAssertEqual(h.phone.liveActivity?.endsAtMs, t0 + 25 * minute)
        XCTAssertEqual(h.phone.releaseWindow?.endMs, t0 + 25 * minute)
        XCTAssertTrue(step.commands.contains(.removeDeliveredAlerts))
    }

    func testRelaunchAfterKillContinuesWithTheTimeThatPassed() {
        var h = Harness()
        h.send(.start(task: "Essay", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.background, atMs: t0 + minute)

        let step = h.killAndRelaunch(atMs: t0 + 10 * minute)
        XCTAssertTrue(h.session.active)
        XCTAssertEqual(h.session.task, "Essay")
        XCTAssertEqual(h.session.focusedSec, 600)
        XCTAssertEqual(h.state.stats["2026-06-10"]?.focusedSec, 600)
        XCTAssertEqual(h.phone.shield, .softApp)
        XCTAssertEqual(h.phone.liveActivity?.endsAtMs, t0 + 25 * minute)
        XCTAssertEqual(h.phone.liveActivityStarts, 1, "the old Live Activity is adopted, not doubled")
        XCTAssertTrue(step.commands.contains { if case .updateLiveActivity = $0 { return true }; return false })
    }

    func testRelaunchAfterTheGoalCompletesTheSessionAndCleansUp() {
        var h = Harness()
        h.send(.start(task: "Essay", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.background, atMs: t0 + minute)

        let step = h.killAndRelaunch(atMs: t0 + 2 * 60 * minute)
        XCTAssertFalse(h.session.active)
        XCTAssertTrue(h.session.completed)
        XCTAssertEqual(h.state.lastSessionSummary?.reachedGoal, true)
        XCTAssertEqual(h.state.lastSessionSummary?.completedAtMs, t0 + 25 * minute)
        XCTAssertEqual(h.state.stats["2026-06-10"]?.focusedSec, 1_500)
        XCTAssertEqual(h.state.stats["2026-06-10"]?.sessionsCompleted, 1)
        XCTAssertNil(h.phone.shield)
        XCTAssertTrue(h.phone.pendingAlerts.isEmpty)
        XCTAssertNil(h.phone.liveActivity)
        XCTAssertEqual(h.phone.endedLiveActivity?.isDone, true, "ends on a done state, not at 0:00")
        XCTAssertNil(h.phone.releaseWindow)
        XCTAssertNil(h.phone.saved?.activeSession)
        XCTAssertNotNil(h.phone.notice, "the pet's done message is shown on the completion card")
        XCTAssertFalse(step.commands.contains(.celebrate), "no haptic just for opening the app")
    }

    // L1-2: nothing of pop_OUT runs at the goal while it is closed (the Screen Time monitor can't
    // reach the app's storage), so the session stays in the file until pop_OUT runs again. The
    // privacy policy says so; this checks that every way pop_OUT runs again removes it at once.
    func testASessionThatReachedItsGoalWhileAwayIsRemovedAsSoonAsTheAppRunsAgain() {
        let ways: [(String, (inout Harness, Int64) -> Void)] = [
            ("opened after iOS closed it", { h, now in _ = h.killAndRelaunch(atMs: now) }),
            ("back on screen", { h, now in h.send(.foreground, atMs: now) }),
            ("5-min break on the alert", { h, now in h.send(.notificationBreak, atMs: now) }),
            ("Break on the Lock Screen", { h, now in h.send(LiveActivityAction.takeBreak.event, atMs: now) }),
            ("Resume on the Lock Screen", { h, now in h.send(LiveActivityAction.resume.event, atMs: now) }),
            ("End on the Lock Screen", { h, now in h.send(LiveActivityAction.end.event, atMs: now) }),
        ]
        for (way, runAgain) in ways {
            var h = Harness()
            h.send(.start(task: "PRIVATE TASK", durationMin: 25, presetId: "code"), atMs: t0)
            h.send(.background, atMs: t0 + minute)
            h.phone.letTimePass(until: t0 + 40 * minute)
            XCTAssertEqual(h.phone.saved?.activeSession?.task, "PRIVATE TASK", "still saved while nothing runs")

            runAgain(&h, t0 + 40 * minute)
            XCTAssertNil(h.phone.saved?.activeSession, way)
            XCTAssertEqual(h.phone.saved?.lastSessionSummary?.reachedGoal, true, way)
            XCTAssertEqual(h.phone.saved?.stats["2026-06-10"]?.sessionsCompleted, 1, way)
        }

        // "Another round" on the alert ends the old session and starts a new one.
        var h = Harness()
        h.send(.start(task: "PRIVATE TASK", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.background, atMs: t0 + minute)
        h.send(.notificationAgain, atMs: t0 + 40 * minute)
        XCTAssertEqual(h.phone.saved?.activeSession?.startedAtMs, t0 + 40 * minute)
        XCTAssertEqual(h.phone.saved?.stats["2026-06-10"]?.sessionsCompleted, 1)
    }

    // The same on the real file: once pop_OUT opens again, the file holds no session.
    func testTheFileHoldsNoSessionOnceTheAppOpensAfterTheGoal() throws {
        let dir = FileManager.default.temporaryDirectory
            .appendingPathComponent("popout-tests-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: dir) }
        let store = StateFileStore(directory: dir)

        var h = Harness()
        h.send(.start(task: "PRIVATE TASK", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.background, atMs: t0 + minute)
        store.save(try XCTUnwrap(h.phone.saved))
        func savedJSON() throws -> [String: Any] {
            try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: store.fileURL)) as? [String: Any])
        }
        XCTAssertNotNil(try savedJSON()["activeSession"])

        // iOS closed the app; it opens again 40 minutes after the start.
        var reopened = Harness(state: store.load { PersistedState() })
        reopened.send(.launch, atMs: t0 + 40 * minute)
        store.save(try XCTUnwrap(reopened.phone.saved))
        XCTAssertNil(try savedJSON()["activeSession"])
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: dir.path), [StateFileStore.fileName])
    }

    func testLaunchWithoutASessionRemovesWhatALostSessionLeftBehind() {
        var h = Harness()
        h.phone.shield = .strictShield
        h.phone.pendingAlerts = ["popout_session_done": SessionAlert(kind: .done, fireAtMs: t0 + minute, title: "", body: "")]
        h.phone.liveActivity = LiveActivitySnapshot(
            taskName: "", goalSec: 1_500, presetName: "", endsAtMs: t0, focusEndsAtMs: t0, isOnBreak: false,
            isDone: false, shieldActive: true, petId: "pip", petName: "Pip", doneText: "", breakText: "", breakOverText: ""
        )
        let step = h.send(.launch, atMs: t0)
        XCTAssertEqual(step.commands, [.clearShield, .cancelAlerts, .endLiveActivity(final: nil), .cancelShieldRelease, .cancelShieldResume])
        XCTAssertNil(h.phone.shield)
        XCTAssertTrue(h.phone.pendingAlerts.isEmpty)
        XCTAssertNil(h.phone.liveActivity)
    }

    // MARK: - IOS-06: shields are lifted at the end even if the app never comes back

    func testScreenTimeLiftsShieldsAtTheGoalWhileTheAppIsAway() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.background, atMs: t0 + minute)
        h.phone.letTimePass(until: t0 + 25 * minute)
        XCTAssertNil(h.phone.shield)
    }

    func testReleaseWindowIsAtLeastFifteenMinutesAndEndsOnTime() {
        let long = ShieldReleaseWindow.ending(at: t0 + 45 * minute, nowMs: t0)
        XCTAssertEqual(long, ShieldReleaseWindow(startMs: t0, endMs: t0 + 45 * minute))
        let short = ShieldReleaseWindow.ending(at: t0 + 5 * minute, nowMs: t0)
        XCTAssertEqual(short?.endMs, t0 + 5 * minute)
        XCTAssertEqual(short?.startMs, t0 - 10 * minute, "starts in the past to reach 15 minutes")
        XCTAssertNil(ShieldReleaseWindow.ending(at: t0, nowMs: t0))
    }

    func testMonitorIgnoresTheEndOfAWindowTheAppHasReplaced() {
        XCTAssertTrue(ShieldReleaseWindow.shouldLiftShields(currentWindowEndMs: nil, nowMs: t0))
        XCTAssertTrue(ShieldReleaseWindow.shouldLiftShields(currentWindowEndMs: t0, nowMs: t0))
        XCTAssertFalse(ShieldReleaseWindow.shouldLiftShields(currentWindowEndMs: t0 + 5 * minute, nowMs: t0),
                       "a break moved the end later: keep the shields for the new window")
    }

    func testNoReleaseIsScheduledWhenNothingIsShielded() {
        var h = Harness()
        h.authorized = false
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        XCTAssertNil(h.phone.releaseWindow)
        XCTAssertEqual(h.phone.liveActivity?.shieldActive, false)
    }

    // MARK: - IOS-08: a break that runs out on its own resumes everything

    func testBreakEndingInTheBackgroundResumesShieldsAlertsAndLiveActivity() {
        var h = Harness()
        h.send(.start(task: "Essay", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.foreground, atMs: t0 + 10 * minute)
        h.send(.startBreak(minutes: 5), atMs: t0 + 10 * minute)
        XCTAssertNil(h.phone.shield, "shields are lifted for the break")
        XCTAssertEqual(h.phone.liveActivity?.isOnBreak, true)
        XCTAssertEqual(h.phone.liveActivity?.endsAtMs, t0 + 15 * minute)
        XCTAssertEqual(h.phone.liveActivity?.focusEndsAtMs, t0 + 30 * minute)
        XCTAssertEqual(h.phone.pendingAlerts["popout_break_end"]?.fireAtMs, t0 + 15 * minute)
        XCTAssertEqual(h.phone.pendingAlerts["popout_session_done"]?.fireAtMs, t0 + 30 * minute,
                       "the goal alert stays scheduled across the break")
        XCTAssertEqual(h.phone.releaseWindow?.endMs, t0 + 30 * minute, "the goal moved by the break")
        XCTAssertEqual(h.phone.resumeWindow?.startMs, t0 + 15 * minute)
        h.send(.background, atMs: t0 + 10 * minute + 500)

        // Back at 20:00: the break ended at 15:00, so 5 more minutes of focus count.
        h.send(.foreground, atMs: t0 + 20 * minute)
        XCTAssertEqual(h.session.focusedSec, 900)
        XCTAssertEqual(h.session.breakUntilMs, 0)
        XCTAssertEqual(h.phone.shield, .softApp)
        XCTAssertEqual(h.phone.liveActivity?.isOnBreak, false)
        XCTAssertEqual(h.phone.liveActivity?.endsAtMs, t0 + 30 * minute)
        XCTAssertEqual(h.phone.pendingAlerts["popout_session_done"]?.fireAtMs, t0 + 30 * minute)
        XCTAssertEqual(h.phone.releaseWindow?.endMs, t0 + 30 * minute)
    }

    func testShieldsComeBackWhenABreakEndsWhileTheAppSleeps() {
        var h = Harness()
        h.send(.start(task: "Essay", durationMin: 25, presetId: "study"), atMs: t0)
        h.send(.startBreak(minutes: 5), atMs: t0 + 10 * minute)
        h.send(.background, atMs: t0 + 10 * minute + 500)
        // The app is never woken: only Screen Time acts.
        h.phone.letTimePass(until: t0 + 14 * minute)
        XCTAssertNil(h.phone.shield, "still on the break")
        h.phone.letTimePass(until: t0 + 15 * minute + 1_000)
        XCTAssertEqual(h.phone.shield, .strictShield, "the break is over: the same apps are shielded")
        h.phone.letTimePass(until: t0 + 30 * minute)
        XCTAssertNil(h.phone.shield, "and lifted at the goal")
    }

    func testResumingEarlyOrStoppingCancelsTheShieldResume() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.startBreak(minutes: 5), atMs: t0 + 10 * minute)
        h.send(.endBreak, atMs: t0 + 12 * minute)
        XCTAssertNil(h.phone.resumeWindow)
        XCTAssertEqual(h.phone.shield, .softApp)
        XCTAssertEqual(h.phone.releaseWindow?.endMs, t0 + 27 * minute)

        h.send(.startBreak(minutes: 5), atMs: t0 + 13 * minute)
        XCTAssertNotNil(h.phone.resumeWindow)
        h.send(.stop, atMs: t0 + 14 * minute)
        h.phone.letTimePass(until: t0 + 40 * minute)
        XCTAssertNil(h.phone.shield, "a stopped session never shields again")
    }

    func testNoShieldResumeWhenNothingIsShielded() {
        var h = Harness()
        h.selectedApps = 0
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.startBreak(minutes: 5), atMs: t0 + minute)
        XCTAssertNil(h.phone.resumeWindow)
        var gentle = Harness()
        gentle.send(.start(task: "", durationMin: 25, presetId: "writing"), atMs: t0)
        gentle.send(.startBreak(minutes: 5), atMs: t0 + minute)
        XCTAssertNil(gentle.phone.resumeWindow)
    }

    func testResumeWindowRules() {
        let window = ShieldResumeWindow.after(breakEndsAtMs: t0, focusEndsAtMs: t0 + 5 * minute)
        XCTAssertEqual(window?.startMs, t0)
        XCTAssertEqual(window?.endMs, t0 + 15 * minute, "Screen Time needs 15 minutes")
        XCTAssertEqual(ShieldResumeWindow.after(breakEndsAtMs: t0, focusEndsAtMs: t0 + 40 * minute)?.endMs, t0 + 40 * minute)
        XCTAssertNil(ShieldResumeWindow.after(breakEndsAtMs: t0, focusEndsAtMs: t0 + 30_000), "not worth it for seconds")

        XCTAssertTrue(ShieldResumeWindow.shouldReapplyShields(resumeStartMs: t0, releaseEndMs: t0 + 10 * minute, nowMs: t0 + 2_000))
        XCTAssertFalse(ShieldResumeWindow.shouldReapplyShields(resumeStartMs: nil, releaseEndMs: t0 + 10 * minute, nowMs: t0),
                       "cancelled by the app")
        XCTAssertFalse(ShieldResumeWindow.shouldReapplyShields(resumeStartMs: t0, releaseEndMs: nil, nowMs: t0),
                       "nothing would lift them again")
        XCTAssertFalse(ShieldResumeWindow.shouldReapplyShields(resumeStartMs: t0, releaseEndMs: t0 + 30_000, nowMs: t0),
                       "a late callback near or after the goal must not shield")
        XCTAssertFalse(ShieldResumeWindow.shouldReapplyShields(resumeStartMs: t0 + 5 * minute, releaseEndMs: t0 + 20 * minute, nowMs: t0),
                       "the app moved the break's end later")
    }

    func testBreakEndingWhileOnScreenResumesOnTheNextTick() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.startBreak(minutes: 5), atMs: t0 + minute)
        h.send(.tick, atMs: t0 + 5 * minute)
        XCTAssertNil(h.phone.shield)
        h.send(.tick, atMs: t0 + 6 * minute + 1_000)
        XCTAssertEqual(h.phone.shield, .softApp)
        XCTAssertEqual(h.phone.liveActivity?.isOnBreak, false)
    }

    func testDoneAlertCountsTheWholeGoalAfterResume() {
        var h = Harness()
        h.send(.start(task: "Essay", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.foreground, atMs: t0 + 20 * minute)
        h.send(.startBreak(minutes: 5), atMs: t0 + 20 * minute)
        h.send(.endBreak, atMs: t0 + 22 * minute)
        let done = h.phone.pendingAlerts["popout_session_done"]
        XCTAssertEqual(done?.fireAtMs, t0 + 27 * minute)
        XCTAssertTrue(done?.body.contains("25") == true, "says 25 minutes, not the 5 that were left: \(done?.body ?? "")")
        XCTAssertNil(h.phone.pendingAlerts["popout_milestone_50"], "halfway was already passed")
    }

    func testResumeAfterTheBreakAlreadyRanOutKeepsTheFocusSinceItsEnd() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.startBreak(minutes: 5), atMs: t0)
        h.send(.endBreak, atMs: t0 + 8 * minute)
        XCTAssertEqual(h.session.focusedSec, 180, "3 minutes since the break ended at 5:00")
        XCTAssertEqual(h.phone.shield, .softApp)
    }

    // MARK: - IOS-10: the running session keeps its own profile

    func testSelectingAnotherProfileDoesNotChangeTheRunningSession() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        h.state.activePresetId = "writing"                      // picked in Profiles to edit it
        h.send(.startBreak(minutes: 5), atMs: t0 + minute)
        h.send(.endBreak, atMs: t0 + 2 * minute)
        XCTAssertEqual(h.phone.shield, .softApp, "still Code's shield, not Writing's Nudge")
        XCTAssertEqual(h.phone.liveActivity?.presetName, "Code")
        XCTAssertEqual(SessionFlow.sessionPreset(state: h.state, session: h.session).id, "code")
    }

    func testSwitchPresetMovesTheRunningSession() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.switchPreset("writing"), atMs: t0 + minute)
        XCTAssertEqual(h.session.presetId, "writing")
        XCTAssertEqual(h.state.activePresetId, "writing")
        XCTAssertNil(h.phone.shield, "Writing only nudges")
        XCTAssertEqual(h.phone.liveActivity?.presetName, "Writing")
        XCTAssertNil(h.phone.releaseWindow)
        XCTAssertEqual(h.phone.saved?.activeSession?.presetId, "writing")
    }

    func testSessionPresetFallsBackWhenItsProfileIsGone() {
        var state = PersistedState()
        state.activePresetId = "study"
        let session = FocusEngine.startSession(task: "", presetId: "deleted", durationMin: 25, nowMs: t0)
        XCTAssertEqual(SessionFlow.sessionPreset(state: state, session: session).id, "study")
    }

    // MARK: - IOS-11: the shield is only "on" when it really is

    func testShieldStatus() {
        XCTAssertEqual(ShieldStatus.resolve(mode: .softApp, authorized: false, selectedCount: 0), .needsPermission)
        XCTAssertEqual(ShieldStatus.resolve(mode: .strictShield, authorized: false, selectedCount: 3), .needsPermission)
        XCTAssertEqual(ShieldStatus.resolve(mode: .softApp, authorized: true, selectedCount: 0), .noAppsSelected)
        XCTAssertEqual(ShieldStatus.resolve(mode: .strictShield, authorized: true, selectedCount: 3), .active)
        XCTAssertEqual(ShieldStatus.resolve(mode: .strictShield, authorized: true, selectedCount: 0), .active,
                       "Strict Shield covers everything except the allowed apps, even with none allowed")
        XCTAssertEqual(ShieldStatus.resolve(mode: .gentle, authorized: true, selectedCount: 3), .off)
        XCTAssertEqual(ShieldStatus.resolve(mode: .gentle, authorized: false, selectedCount: 0), .off)
    }

    func testLiveActivityShowsTheShieldOnlyWhenAppsAreReallyShielded() {
        var h = Harness()
        h.selectedApps = 0
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        XCTAssertEqual(h.phone.liveActivity?.shieldActive, false)
        h.selectedApps = 2
        h.send(.refresh, atMs: t0 + minute)
        XCTAssertEqual(h.phone.liveActivity?.shieldActive, true)
        h.send(.startBreak(minutes: 5), atMs: t0 + 2 * minute)
        XCTAssertEqual(h.phone.liveActivity?.shieldActive, false, "nothing is shielded during a break")
    }

    // MARK: - IOS-25: the pet speaks, then goes back to idle

    func testMilestoneMessageShowsForAFewSecondsThenThePetRelaxes() {
        var h = Harness()
        h.send(.start(task: "Essay", durationMin: 4, presetId: "code"), atMs: t0)
        h.send(.tick, atMs: t0 + minute)                       // 25%
        let notice = try? XCTUnwrap(h.phone.notice)
        XCTAssertEqual(notice?.title, "25% done")
        XCTAssertEqual(CompanionPresence.visibleNotice(notice, nowMs: t0 + minute + 5_000), notice)
        XCTAssertEqual(CompanionPresence.runningMood(notice: notice, onBreak: false, nowMs: t0 + minute + 5_000), .celebrate)
        XCTAssertNil(CompanionPresence.visibleNotice(notice, nowMs: t0 + minute + 6_000))
        XCTAssertEqual(CompanionPresence.runningMood(notice: notice, onBreak: false, nowMs: t0 + minute + 30_000), .idle)
        XCTAssertEqual(CompanionPresence.runningMood(notice: nil, onBreak: true, nowMs: t0), .happy)
    }

    // MARK: - Stop

    func testStoppingCleansUpAndForgetsTheSession() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.foreground, atMs: t0 + 7 * minute)
        XCTAssertNotNil(h.phone.notice, "the 25% milestone")
        h.send(.stop, atMs: t0 + 7 * minute)
        XCTAssertNil(h.phone.notice, "no milestone line on the stopped-early card")
        XCTAssertFalse(h.session.active)
        XCTAssertEqual(h.state.lastSessionSummary?.reachedGoal, false)
        XCTAssertEqual(h.state.lastSessionSummary?.focusedSec, 420)
        XCTAssertNil(h.phone.shield)
        XCTAssertTrue(h.phone.pendingAlerts.isEmpty)
        XCTAssertNil(h.phone.liveActivity)
        XCTAssertNil(h.phone.endedLiveActivity, "ended at once, with no done state")
        XCTAssertNil(h.phone.releaseWindow)
        XCTAssertNil(h.phone.saved?.activeSession)
        XCTAssertEqual(h.killAndRelaunch(atMs: t0 + 6 * minute).session.active, false)
    }

    // MARK: - IOS-UP-03: the last length is offered again

    func testStartingRemembersTheLengthAndSavesIt() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 50, presetId: "work"), atMs: t0)
        XCTAssertEqual(h.state.settings.lastDurationMin, 50)
        XCTAssertEqual(h.phone.saved?.settings.lastDurationMin, 50)
        XCTAssertEqual(h.phone.saved?.activePresetId, "work", "the profile is remembered too")
    }

    // MARK: - IOS-18: Insights count sessions ended early too

    func testAStoppedSessionCountsAsASessionWithoutReachingItsGoal() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.stop, atMs: t0 + 10 * minute)
        h.send(.start(task: "", durationMin: 5, presetId: "code"), atMs: t0 + 20 * minute)
        h.send(.foreground, atMs: t0 + 26 * minute)
        // A start tapped by mistake and stopped at once isn't a session.
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0 + 30 * minute)
        h.send(.stop, atMs: t0 + 30 * minute + 20_000)

        let day = FocusEngine.dateKey(for: Date(timeIntervalSince1970: TimeInterval(t0) / 1_000), calendar: h.calendar)
        XCTAssertEqual(h.state.stats[day]?.sessionsStopped, 1)
        XCTAssertEqual(h.state.stats[day]?.sessionsCompleted, 1)
        let today = Date(timeIntervalSince1970: TimeInterval(t0) / 1_000)
        let insights = FocusEngine.computeInsights(stats: h.state.stats, today: today, calendar: h.calendar)
        XCTAssertEqual(insights.weekSessions, 2)
        XCTAssertEqual(insights.weekCompleted, 1)
        // The 20 seconds of the mistaken start aren't in the average either.
        XCTAssertEqual(insights.averageSessionSec, (10 * 60 + 5 * 60) / 2)
    }

    // The running session's minutes used to be divided among the finished ones: one 25-minute
    // session plus 20 minutes into the next showed an average of 45 minutes.
    func testTheAverageCountsOnlyFinishedSessions() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.foreground, atMs: t0 + 25 * minute)
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0 + 30 * minute)
        h.send(.foreground, atMs: t0 + 50 * minute)
        XCTAssertTrue(h.session.active)

        let today = Date(timeIntervalSince1970: TimeInterval(t0) / 1_000)
        var insights = FocusEngine.computeInsights(stats: h.state.stats, today: today, calendar: h.calendar)
        XCTAssertEqual(insights.weekFocusedSec, 45 * 60, "the running session's time still shows in the totals")
        XCTAssertEqual(insights.averageSessionSec, 25 * 60)

        h.send(.stop, atMs: t0 + 50 * minute)
        insights = FocusEngine.computeInsights(stats: h.state.stats, today: today, calendar: h.calendar)
        XCTAssertEqual(insights.averageSessionSec, (25 + 20) * 60 / 2)
    }

    // MARK: - Reset statistics

    // A reset during a session used to bring the erased minutes back: at the goal the whole
    // session went into the average, so Insights showed 5 minutes today but a 25-minute average.
    func testAResetDuringASessionCountsOnlyTheFocusAfterIt() {
        var h = Harness()
        h.send(.start(task: "Essay", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.foreground, atMs: t0 + 20 * minute)
        let reset = h.send(.resetStatistics, atMs: t0 + 20 * minute)
        XCTAssertTrue(h.state.stats.isEmpty)
        XCTAssertNil(h.state.lastSessionSummary)
        XCTAssertTrue(h.session.active, "the session keeps going")
        XCTAssertEqual(h.phone.shield, .softApp)
        XCTAssertNotNil(h.phone.pendingAlerts["popout_session_done"])
        XCTAssertNotNil(h.phone.liveActivity)
        XCTAssertFalse(reset.commands.contains(.removeDeliveredAlerts), "the running session's alerts stay")

        h.send(.foreground, atMs: t0 + 25 * minute)
        XCTAssertTrue(h.session.completed)
        XCTAssertEqual(h.state.lastSessionSummary?.focusedSec, 25 * 60, "the session's own summary is whole")
        let today = Date(timeIntervalSince1970: TimeInterval(t0) / 1_000)
        let insights = FocusEngine.computeInsights(stats: h.state.stats, today: today, calendar: h.calendar)
        XCTAssertEqual(insights.todayFocusedSec, 5 * 60)
        XCTAssertEqual(insights.averageSessionSec, 5 * 60)
        XCTAssertEqual(insights.weekCompleted, 1)
    }

    func testAResetIsRememberedThroughARelaunchAndAStop() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 45, presetId: "code"), atMs: t0)
        // No tick since the start: the reset counts the 20 minutes first, then erases them.
        h.send(.resetStatistics, atMs: t0 + 20 * minute)
        XCTAssertEqual(h.session.focusSecBeforeStatsReset, 20 * 60)
        h.send(.background, atMs: t0 + 21 * minute)

        h.killAndRelaunch(atMs: t0 + 30 * minute)
        XCTAssertEqual(h.session.focusSecBeforeStatsReset, 20 * 60, "saved with the session")
        h.send(.stop, atMs: t0 + 30 * minute)
        let day = h.state.stats["2026-06-10"]
        XCTAssertEqual(day?.focusedSec, 10 * 60)
        XCTAssertEqual(day?.sessionsStopped, 1)
        XCTAssertEqual(day?.endedSessionsFocusedSec, 10 * 60)
    }

    func testASessionStoppedUnderAMinuteAfterAResetIsNotCounted() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.resetStatistics, atMs: t0 + 20 * minute)
        h.send(.stop, atMs: t0 + 20 * minute + 30_000)
        XCTAssertEqual(h.state.stats["2026-06-10"]?.focusedSec, 30)
        XCTAssertEqual(h.state.stats["2026-06-10"]?.endedSessions, 0, "like a start tapped by mistake")
        XCTAssertEqual(h.state.lastSessionSummary?.focusedSec, 20 * 60 + 30)
    }

    // After a reset, the finished session's task name still showed on the summary card, in the
    // goal alert in Notification Center and on the Lock Screen's "done" state for 15 minutes.
    func testAResetAfterASessionRemovesWhatStillShowsItsTask() {
        var h = Harness()
        h.send(.start(task: "Essay", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.foreground, atMs: t0 + 25 * minute)
        XCTAssertEqual(h.session.completedSummary?.task, "Essay")
        XCTAssertEqual(h.phone.endedLiveActivity?.taskName, "Essay")
        XCTAssertNotNil(h.phone.notice)

        let step = h.send(.resetStatistics, atMs: t0 + 26 * minute)
        XCTAssertNil(h.session.completedSummary, "the summary card goes")
        XCTAssertFalse(h.session.completed)
        XCTAssertNil(h.phone.notice)
        XCTAssertTrue(step.commands.contains(.removeDeliveredAlerts), "the goal alert names the task")
        XCTAssertTrue(step.commands.contains(.endLiveActivity(final: nil)), "the done state goes at once")
        XCTAssertNil(h.phone.endedLiveActivity)
        XCTAssertNotNil(h.phone.saved)
        XCTAssertNil(h.phone.saved?.lastSessionSummary)
        XCTAssertTrue(h.phone.saved?.stats.isEmpty ?? false)
    }

    func testStopWithNothingRunningStillLiftsEverything() {
        var h = Harness()
        h.phone.shield = .softApp
        h.send(.stop, atMs: t0)
        XCTAssertNil(h.phone.shield)
    }

    func testCompletingOnScreenCelebratesOnce() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 1, presetId: "code"), atMs: t0)
        h.send(.tick, atMs: t0 + minute)
        h.send(.tick, atMs: t0 + minute + 1_000)
        XCTAssertEqual(h.phone.celebrations, 1)
        XCTAssertEqual(h.state.stats["2026-06-10"]?.sessionsCompleted, 1)
    }

    func testNoLiveActivityWhenTurnedOff() {
        var h = Harness()
        h.state.settings.liveActivityEnabled = false
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        XCTAssertNil(h.phone.liveActivity)
        XCTAssertEqual(h.phone.liveActivityStarts, 0)
    }

    // MARK: - IOS-UP-07: buttons on the session alert

    func testFiveMinuteBreakButtonAfterTheGoalRemindsWhenTheRestIsOver() {
        var h = Harness()
        h.send(.start(task: "Essay", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.background, atMs: t0 + minute)
        h.send(.notificationBreak, atMs: t0 + 26 * minute)
        XCTAssertFalse(h.session.active)
        let rest = h.phone.pendingAlerts["popout_rest_over"]
        XCTAssertEqual(rest?.fireAtMs, t0 + 31 * minute)
        XCTAssertEqual(rest?.title, "Break's over")
        XCTAssertEqual(rest?.offersNextStep, true)
    }

    func testRestReminderSurvivesARelaunchUntilTheNextSession() {
        var h = Harness()
        h.send(.start(task: "Essay", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.background, atMs: t0 + minute)
        h.send(.notificationBreak, atMs: t0 + 26 * minute)
        // iOS closes the app during the rest and the user opens it again.
        h.killAndRelaunch(atMs: t0 + 28 * minute)
        XCTAssertEqual(h.phone.pendingAlerts["popout_rest_over"]?.fireAtMs, t0 + 31 * minute)
        h.send(.stop, atMs: t0 + 28 * minute)
        XCTAssertNotNil(h.phone.pendingAlerts["popout_rest_over"], "lifting shields isn't about the rest")
        h.send(.start(task: "Next", durationMin: 25, presetId: "code"), atMs: t0 + 29 * minute)
        XCTAssertNil(h.phone.pendingAlerts["popout_rest_over"], "a new session replaces the reminder")
    }

    func testAnotherRoundStartsTheSameSessionAgain() {
        var h = Harness()
        h.send(.start(task: "Essay", durationMin: 45, presetId: "study"), atMs: t0)
        h.state.activePresetId = "code"
        h.send(.notificationAgain, atMs: t0 + 50 * minute)
        XCTAssertTrue(h.session.active)
        XCTAssertEqual(h.session.task, "Essay")
        XCTAssertEqual(h.session.presetId, "study")
        XCTAssertEqual(h.session.durationSec, 45 * 60)
        XCTAssertEqual(h.session.startedAtMs, t0 + 50 * minute)
        XCTAssertEqual(h.state.stats["2026-06-10"]?.sessionsCompleted, 1, "the first one still counts")
        XCTAssertEqual(h.phone.liveActivityStarts, 2)
    }

    // "Reset statistics" erases the last session too; the goal alert can still be in
    // Notification Center, and its button used to do nothing at all.
    func testAnotherRoundStillStartsAfterTheStatsWereErased() {
        var h = Harness()
        h.send(.start(task: "Essay", durationMin: 50, presetId: "study"), atMs: t0)
        h.send(.foreground, atMs: t0 + 50 * minute)
        h.state.lastSessionSummary = nil
        h.state.stats = [:]
        h.state.activePresetId = "work"
        h.send(.notificationAgain, atMs: t0 + 55 * minute)
        XCTAssertTrue(h.session.active)
        XCTAssertEqual(h.session.presetId, "work", "the selected profile")
        XCTAssertEqual(h.session.durationSec, 50 * 60, "the last length")
        XCTAssertEqual(h.session.task, "", "the erased task name doesn't come back")
    }

    func testAlertButtonsDoNotDisturbASessionThatIsStillRunning() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        let started = h.session.startedAtMs
        h.send(.notificationAgain, atMs: t0 + minute)
        XCTAssertEqual(h.session.startedAtMs, started)
        h.send(.notificationBreak, atMs: t0 + 2 * minute)
        XCTAssertEqual(h.session.breakUntilMs, t0 + 7 * minute, "acts like the in-app break button")
    }

    func testAlertsCarryTheirCategoryFlags() {
        let session = FocusEngine.startSession(task: "", presetId: "code", durationMin: 25, nowMs: t0)
        let alerts = SessionFlow.alerts(for: session, lang: .es, petName: "Pip", nowMs: t0)
        XCTAssertEqual(alerts.map(\.kind), [.milestone, .done])
        XCTAssertEqual(alerts.map(\.offersNextStep), [false, true])
        XCTAssertEqual(alerts.last?.title, "Objetivo logrado")
    }

    func testAlertButtonsMapToSessionEvents() {
        XCTAssertEqual(SessionAlert.event(forAction: SessionAlert.breakActionId), .notificationBreak)
        XCTAssertEqual(SessionAlert.event(forAction: SessionAlert.againActionId), .notificationAgain)
        XCTAssertNil(SessionAlert.event(forAction: "com.apple.UNNotificationDefaultActionIdentifier"))
        XCTAssertTrue(SessionAlert.showsWhileAppIsOpen(id: SessionAlert.Kind.restOver.rawValue))
        XCTAssertFalse(SessionAlert.showsWhileAppIsOpen(id: SessionAlert.Kind.done.rawValue))
        XCTAssertFalse(SessionAlert.showsWhileAppIsOpen(id: "something_else"))
    }

    func testProjectedEndAccountsForTheBreak() {
        var session = FocusEngine.startSession(task: "", presetId: "code", durationMin: 25, nowMs: t0)
        XCTAssertEqual(FocusEngine.projectedEndMs(session), t0 + 25 * minute)
        session = FocusEngine.startBreak(session, nowMs: t0 + 5 * minute, breakMinutes: 5)
        XCTAssertEqual(FocusEngine.projectedEndMs(session), t0 + 35 * minute)
    }

    // MARK: - IOS-UP-01: Break, Resume and End on the Live Activity

    func testLiveActivityCarriesItsButtonLabelsInTheAppsLanguage() {
        var h = Harness()
        h.state.settings.lang = .es
        h.send(.start(task: "Ensayo", durationMin: 25, presetId: "code"), atMs: t0)
        XCTAssertEqual(h.phone.liveActivity?.breakButtonText, "Pausa 5m")
        XCTAssertEqual(h.phone.liveActivity?.resumeButtonText, "Seguir")
        XCTAssertEqual(h.phone.liveActivity?.endButtonText, "Terminar")
    }

    func testLiveActivityButtonsWorkWhileTheAppSleeps() {
        var h = Harness()
        h.send(.start(task: "Essay", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.background, atMs: t0 + minute)

        // Break, tapped on the Lock Screen at 10:00 with the app suspended since 1:00.
        h.send(LiveActivityAction.takeBreak.event, atMs: t0 + 10 * minute)
        XCTAssertEqual(h.session.focusedSec, 600, "the time in other apps counted first")
        XCTAssertNil(h.phone.shield, "shields are lifted for the break")
        XCTAssertEqual(h.phone.liveActivity?.isOnBreak, true)
        XCTAssertEqual(h.phone.liveActivity?.endsAtMs, t0 + 15 * minute)
        XCTAssertEqual(h.phone.saved?.activeSession?.breakUntilMs, t0 + 15 * minute, "saved, so a relaunch keeps the break")

        // Resume at 12:00, three minutes early.
        h.send(LiveActivityAction.resume.event, atMs: t0 + 12 * minute)
        XCTAssertEqual(h.phone.shield, .softApp)
        XCTAssertEqual(h.phone.liveActivity?.isOnBreak, false)
        XCTAssertEqual(h.phone.liveActivity?.endsAtMs, t0 + 27 * minute, "the goal moved by the two-minute break")

        // End at 20:00.
        h.send(LiveActivityAction.end.event, atMs: t0 + 20 * minute)
        XCTAssertFalse(h.session.active)
        XCTAssertEqual(h.state.lastSessionSummary?.focusedSec, 18 * 60)
        XCTAssertNil(h.phone.shield)
        XCTAssertNil(h.phone.liveActivity)
        XCTAssertTrue(h.phone.pendingAlerts.isEmpty)
        XCTAssertNil(h.phone.saved?.activeSession)
    }

    // CODEX-22: Break on the Lock Screen, then pop_OUT sleeps through the break and the rest of
    // the focus. iOS draws the activity only when the app updates it and once more on its own,
    // at its stale date; nothing else is sure to redraw it. That one redraw used to be spent on
    // the break's end, so the goal was never drawn: 0:00 with Break and End buttons.
    func testABreakTheAppSleepsThroughStillEndsOnGoalReached() throws {
        var h = Harness()
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.background, atMs: t0 + minute)
        h.send(LiveActivityAction.takeBreak.event, atMs: t0 + 10 * minute)
        let shown = try XCTUnwrap(h.phone.liveActivity)
        XCTAssertEqual(shown.endsAtMs, t0 + 15 * minute)
        XCTAssertEqual(shown.focusEndsAtMs, t0 + 30 * minute)

        // The app's update, drawn at once: the break, with the focus countdown waiting for it.
        XCTAssertEqual(drawn(shown, atMs: t0 + 10 * minute, stale: false), .onBreak)
        let countdown = LiveActivityCountdown.focusLeft(
            phase: .onBreak, now: date(t0 + 10 * minute), breakEnd: date(shown.endsAtMs), focusEnd: date(shown.focusEndsAtMs)
        )
        XCTAssertEqual(countdown, date(t0 + 15 * minute)...date(t0 + 30 * minute), "runs on by itself after the break")

        // iOS's own redraw is at the goal, and it draws "goal reached".
        let staleAt = try XCTUnwrap(shown.staleAtMs)
        XCTAssertEqual(staleAt, t0 + 30 * minute, "not at the break's end")
        XCTAssertEqual(drawn(shown, atMs: staleAt, stale: true), .done)
        XCTAssertEqual(LiveActivityAction.available(in: .done), [], "no Break or End left over")
    }

    func testTheFinalStateHasNoStaleDate() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.foreground, atMs: t0 + 26 * minute)
        XCTAssertEqual(h.phone.endedLiveActivity?.isDone, true)
        XCTAssertNil(h.phone.endedLiveActivity?.staleAtMs, "nothing left to redraw")
    }

    private func date(_ ms: Int64) -> Date {
        Date(timeIntervalSince1970: TimeInterval(ms) / 1_000)
    }

    /// The phase the widget picks when iOS draws `snapshot` at `atMs`.
    private func drawn(_ snapshot: LiveActivitySnapshot, atMs: Int64, stale: Bool) -> LiveActivityPhase {
        LiveActivityPhase.resolve(
            isDone: snapshot.isDone, isOnBreak: snapshot.isOnBreak, isStale: stale,
            now: date(atMs), endDate: date(snapshot.endsAtMs), focusEndDate: date(snapshot.focusEndsAtMs)
        )
    }

    func testABreakTappedAfterTheGoalOnlyFinishesTheSession() {
        var h = Harness()
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        h.send(.background, atMs: t0 + minute)
        // The activity still showed the countdown when the goal passed.
        h.send(LiveActivityAction.takeBreak.event, atMs: t0 + 26 * minute)
        XCTAssertFalse(h.session.active)
        XCTAssertEqual(h.state.lastSessionSummary?.reachedGoal, true)
        XCTAssertEqual(h.phone.endedLiveActivity?.isDone, true, "the activity shows the goal, not a break")
    }
}

/// IOS-13: the Live Activity used to sit at 0:00 after a session ended in the background.
final class LiveActivityPhaseTests: XCTestCase {
    private let end = Date(timeIntervalSince1970: 1_000)
    private let focusEnd = Date(timeIntervalSince1970: 2_000)

    private func phase(done: Bool = false, onBreak: Bool = false, stale: Bool = false, at seconds: TimeInterval) -> LiveActivityPhase {
        LiveActivityPhase.resolve(
            isDone: done, isOnBreak: onBreak, isStale: stale,
            now: Date(timeIntervalSince1970: seconds), endDate: end, focusEndDate: onBreak ? focusEnd : end
        )
    }

    func testFocusCountdownTurnsIntoGoalReachedWhenStale() {
        XCTAssertEqual(phase(at: 500), .focus)
        XCTAssertEqual(phase(stale: true, at: 1_000), .done)
        XCTAssertEqual(phase(at: 1_001), .done, "past the end even if iOS hasn't flagged it yet")
    }

    func testBreakThatRunsOutShowsTheRestOfTheFocusBlock() {
        XCTAssertEqual(phase(onBreak: true, at: 500), .onBreak)
        XCTAssertEqual(phase(onBreak: true, at: 1_000), .breakOver, "drawn again after the break, before the goal")
        XCTAssertEqual(phase(onBreak: true, at: 2_000), .done)
    }

    // CODEX-22: a break goes stale at the goal, so stale means the goal, never "break over".
    func testAStaleBreakIsTheGoal() {
        XCTAssertEqual(phase(onBreak: true, stale: true, at: 1_999), .done, "even if the clock reads a moment before it")
        XCTAssertEqual(phase(onBreak: true, stale: true, at: 2_000), .done)
    }

    func testTheFocusCountdownWaitsForTheBreak() {
        let onBreak = LiveActivityCountdown.focusLeft(phase: .onBreak, now: Date(timeIntervalSince1970: 500), breakEnd: end, focusEnd: focusEnd)
        XCTAssertEqual(onBreak, end...focusEnd, "stands at the focus left until the break ends, then counts down")
        let focus = LiveActivityCountdown.focusLeft(phase: .breakOver, now: Date(timeIntervalSince1970: 1_200), breakEnd: end, focusEnd: focusEnd)
        XCTAssertEqual(focus, Date(timeIntervalSince1970: 1_200)...focusEnd)
        let late = LiveActivityCountdown.focusLeft(phase: .focus, now: Date(timeIntervalSince1970: 3_000), breakEnd: end, focusEnd: focusEnd)
        XCTAssertEqual(late.lowerBound, late.upperBound, "never a backwards interval")
        let breakLeft = LiveActivityCountdown.breakLeft(now: Date(timeIntervalSince1970: 500), breakEnd: end)
        XCTAssertEqual(breakLeft, Date(timeIntervalSince1970: 500)...end)
        let overBreak = LiveActivityCountdown.breakLeft(now: Date(timeIntervalSince1970: 1_500), breakEnd: end)
        XCTAssertEqual(overBreak.lowerBound, overBreak.upperBound, "reads 0:00 once the break is over")
    }

    func testFinalStateIsAlwaysDone() {
        XCTAssertEqual(phase(done: true, at: 0), .done)
        XCTAssertEqual(phase(done: true, onBreak: true, at: 0), .done)
    }

    // MARK: - IOS-12: each profile shields its own picks, and the two shields differ

    func testEachModeHasItsOwnPlan() {
        XCTAssertEqual(ShieldPlan(mode: .gentle), .none)
        XCTAssertNil(ShieldPlan.none.pickKind)
        XCTAssertEqual(ShieldPlan(mode: .softApp), .pickedOnly)
        XCTAssertEqual(ShieldPlan.pickedOnly.pickKind, .shielded)
        XCTAssertEqual(ShieldPlan(mode: .strictShield), .allExceptAllowed)
        XCTAssertEqual(ShieldPlan.allExceptAllowed.pickKind, .allowed)
    }

    func testEachProfileKeepsItsOwnPicks() throws {
        var picks = ProfileShieldPicks<[String]>()
        picks.set(["YouTube"], presetId: "code", kind: .shielded)
        picks.set(["Notes"], presetId: "study", kind: .allowed)
        XCTAssertEqual(picks.selection(presetId: "code", kind: .shielded), ["YouTube"])
        XCTAssertNil(picks.selection(presetId: "code", kind: .allowed))
        XCTAssertNil(picks.selection(presetId: "study", kind: .shielded))
        XCTAssertEqual(picks.selection(presetId: "study", kind: .allowed), ["Notes"])

        let decoded = try JSONDecoder().decode(ProfileShieldPicks<[String]>.self, from: JSONEncoder().encode(picks))
        XCTAssertEqual(decoded, picks)

        picks.removePreset("code")
        XCTAssertNil(picks.selection(presetId: "code", kind: .shielded), "a deleted profile's picks go with it")
    }

    func testTheOldSingleSelectionBecomesEveryProfilesShieldedApps() {
        let picks = ProfileShieldPicks.migrating(legacy: ["TikTok"], presetIds: ["code", "work"])
        XCTAssertEqual(picks.selection(presetId: "code", kind: .shielded), ["TikTok"])
        XCTAssertEqual(picks.selection(presetId: "work", kind: .shielded), ["TikTok"])
        XCTAssertNil(picks.selection(presetId: "work", kind: .allowed))
    }

    func testASessionShieldsItsOwnProfilesPicks() {
        var h = Harness()
        h.selectedAppsByPreset = ["code": 0, "work": 2]
        h.send(.start(task: "", durationMin: 25, presetId: "code"), atMs: t0)
        XCTAssertEqual(h.phone.shieldTarget, ShieldTarget(presetId: "code", mode: .softApp))
        XCTAssertEqual(h.phone.liveActivity?.shieldActive, false, "Code has no apps picked")

        h.send(.switchPreset("work"), atMs: t0 + minute)
        XCTAssertEqual(h.phone.shieldTarget, ShieldTarget(presetId: "work", mode: .softApp))
        XCTAssertEqual(h.phone.liveActivity?.shieldActive, true)
    }

    func testStrictShieldIsOnWithNothingAllowedAndComesBackAfterABreak() {
        var h = Harness()
        h.selectedAppsByPreset = ["study": 0]
        h.send(.start(task: "", durationMin: 45, presetId: "study"), atMs: t0)
        XCTAssertEqual(h.phone.shieldTarget?.plan, .allExceptAllowed)
        XCTAssertEqual(h.phone.liveActivity?.shieldActive, true)
        XCTAssertNotNil(h.phone.releaseWindow, "the shields still come off at the goal")

        h.send(.startBreak(minutes: 5), atMs: t0 + 10 * minute)
        XCTAssertEqual(h.phone.resumeTarget, ShieldTarget(presetId: "study", mode: .strictShield))
    }

    func testResumeWindowNameTellsTheExtensionWhichWayToShield() {
        for plan in [ShieldPlan.pickedOnly, .allExceptAllowed] {
            let name = ShieldResumeWindow.activityName(for: plan)
            XCTAssertEqual(name.flatMap(ShieldResumeWindow.plan(forActivityName:)), plan)
        }
        XCTAssertNil(ShieldResumeWindow.activityName(for: .none))
        XCTAssertNil(ShieldResumeWindow.plan(forActivityName: ShieldReleaseWindow.activityName),
                     "the release window never shields")
    }

    // MARK: - IOS-27: deleting a profile

    func testOnlyAnUnusedCustomProfileCanBeDeleted() {
        let custom = Preset(id: "custom_ab12", name: "Gym", iconKey: "bolt", accentHex: 0, allowApps: [], distractApps: [], blockApps: [], blockIps: [])
        let presets = AppCatalog.defaultPresets() + [custom]
        XCTAssertTrue(SessionFlow.canDeletePreset("custom_ab12", presets: presets, runningPresetId: nil))
        XCTAssertTrue(SessionFlow.canDeletePreset("custom_ab12", presets: presets, runningPresetId: "code"))
        XCTAssertFalse(SessionFlow.canDeletePreset("custom_ab12", presets: presets, runningPresetId: "custom_ab12"),
                       "the running session's profile stays")
        XCTAssertFalse(SessionFlow.canDeletePreset("code", presets: presets, runningPresetId: nil), "built-in profiles stay")
        XCTAssertFalse(SessionFlow.canDeletePreset("custom_ab12", presets: [custom], runningPresetId: nil), "the last one stays")
        XCTAssertFalse(SessionFlow.canDeletePreset("custom_gone", presets: presets, runningPresetId: nil))
    }
}
