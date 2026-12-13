import Foundation

// The focus session as a set of rules: an event comes in (start, break, a tick, the app coming
// back), the session and saved state change, and a list of commands says what the iPhone must do
// (shields, alerts, Live Activity, saving). The app only carries the commands out, so the whole
// flow, including what happens after iOS ends the app in the background, is tested with swift test.

/// Something that happened to the session.
public enum SessionEvent: Equatable, Sendable {
    /// The app process started: restore a saved session, or clean up what a lost one left behind.
    case launch
    case start(task: String, durationMin: Int, presetId: String)
    /// End Session, or "Lift All Shields Now". Always leaves nothing running.
    case stop
    case startBreak(minutes: Int)
    /// The Resume button.
    case endBreak
    /// The once-a-second clock while the app is on screen.
    case tick
    case foreground
    case background
    /// Moves the running session to another profile.
    case switchPreset(String)
    /// The profile, pet, language or Screen Time setup changed: bring everything up to date.
    case refresh
    /// "5-min break" on the session alert.
    case notificationBreak
    /// "Another round" on the session alert.
    case notificationAgain
    /// "Reset statistics" in Settings: erases the stats and the last session summary. A running
    /// session keeps going, and only its focus from now on is counted.
    case resetStatistics
}

/// What the app must do outside its own state.
public enum SessionCommand: Equatable, Sendable {
    case applyShield(ShieldTarget)
    case clearShield
    /// Replaces every pending session alert with these.
    case scheduleAlerts([SessionAlert])
    /// Cancels the running session's pending alerts. The reminder at the end of an
    /// after-session rest stays: it belongs to no session.
    case cancelAlerts
    /// Removes delivered session alerts, whose buttons would act on an old session.
    case removeDeliveredAlerts
    /// A Live Activity for a new session; any older one is ended first.
    case startLiveActivity(LiveActivitySnapshot)
    /// Updates the Live Activity, adopting one left by an earlier launch (or starting one).
    case updateLiveActivity(LiveActivitySnapshot)
    /// Ends every Live Activity: with a final "done" state that stays a while, or at once.
    case endLiveActivity(final: LiveActivitySnapshot?)
    /// Asks Screen Time to lift the shields when this window ends, even if the app isn't running.
    case scheduleShieldRelease(ShieldReleaseWindow)
    case cancelShieldRelease
    /// Asks Screen Time to shield the picked apps again when a break ends, even if the app
    /// isn't running then.
    case scheduleShieldResume(ShieldResumeWindow, ShieldTarget)
    case cancelShieldResume
    case showNotice(OverlayNotice)
    case clearNotice
    /// The success haptic for a finished session.
    case celebrate
    case save
}

/// What the flow needs to know about the world besides the session itself.
public struct SessionWorld: Sendable {
    public var nowMs: Int64
    public var petId: String
    public var petName: String
    public var shieldAuthorized: Bool
    /// How many apps, categories and sites are picked for App Shield, when a profile has no
    /// entry in `shieldSelectionCounts`.
    public var shieldSelectionCount: Int
    /// The same count for each profile (by id); each profile picks its own apps.
    public var shieldSelectionCounts: [String: Int]
    public var calendar: Calendar

    public init(
        nowMs: Int64,
        petId: String,
        petName: String,
        shieldAuthorized: Bool,
        shieldSelectionCount: Int,
        shieldSelectionCounts: [String: Int] = [:],
        calendar: Calendar = .current
    ) {
        self.nowMs = nowMs
        self.petId = petId
        self.petName = petName
        self.shieldAuthorized = shieldAuthorized
        self.shieldSelectionCount = shieldSelectionCount
        self.shieldSelectionCounts = shieldSelectionCounts
        self.calendar = calendar
    }

    public func selectionCount(for presetId: String) -> Int {
        shieldSelectionCounts[presetId] ?? shieldSelectionCount
    }
}

/// Which profile's picks to shield, and how.
public struct ShieldTarget: Equatable, Sendable {
    public let presetId: String
    public let mode: BlockMode

    public init(presetId: String, mode: BlockMode) {
        self.presetId = presetId
        self.mode = mode
    }

    public var plan: ShieldPlan { ShieldPlan(mode: mode) }
}

/// What Screen Time covers for a profile. iOS can't block by app name or IP address, only the
/// apps, categories and sites picked in Apple's own picker (as opaque tokens).
public enum ShieldPlan: Equatable, Sendable {
    /// "Timer only": nothing is shielded.
    case none
    /// App Shield: the picked apps, categories and sites are covered.
    case pickedOnly
    /// Strict Shield: every app and site is covered except the ones the user allowed.
    case allExceptAllowed

    public init(mode: BlockMode) {
        switch mode {
        case .gentle: self = .none
        case .softApp: self = .pickedOnly
        case .strictShield: self = .allExceptAllowed
        }
    }

    /// Which of the profile's two picks this plan uses.
    public var pickKind: ShieldPickKind? {
        switch self {
        case .none: return nil
        case .pickedOnly: return .shielded
        case .allExceptAllowed: return .allowed
        }
    }
}

/// A profile keeps two picks: the apps App Shield covers, and the apps Strict Shield leaves open.
public enum ShieldPickKind: String, Codable, CaseIterable, Sendable {
    case shielded
    case allowed
}

/// Each profile's picks from Screen Time's picker. Generic over the selection type so the rules
/// are tested here without Screen Time's token types; the app uses FamilyActivitySelection.
public struct ProfileShieldPicks<Selection: Codable & Equatable & Sendable>: Codable, Equatable, Sendable {
    public struct Picks: Codable, Equatable, Sendable {
        public var shielded: Selection?
        public var allowed: Selection?
    }

    public private(set) var byPreset: [String: Picks] = [:]

    public init() {}

    public func selection(presetId: String, kind: ShieldPickKind) -> Selection? {
        let picks = byPreset[presetId]
        switch kind {
        case .shielded: return picks?.shielded
        case .allowed: return picks?.allowed
        }
    }

    public mutating func set(_ selection: Selection, presetId: String, kind: ShieldPickKind) {
        var picks = byPreset[presetId] ?? Picks()
        switch kind {
        case .shielded: picks.shielded = selection
        case .allowed: picks.allowed = selection
        }
        byPreset[presetId] = picks
    }

    /// A deleted profile's picks go with it.
    public mutating func removePreset(_ presetId: String) {
        byPreset[presetId] = nil
    }

    /// Earlier versions kept one selection for every profile. It becomes each profile's
    /// shielded apps, so nobody loses what they picked.
    public static func migrating(legacy: Selection, presetIds: [String]) -> ProfileShieldPicks {
        var picks = ProfileShieldPicks()
        for id in presetIds { picks.set(legacy, presetId: id, kind: .shielded) }
        return picks
    }
}

public struct SessionStep: Equatable, Sendable {
    public var state: PersistedState
    public var session: FocusSession
    public var commands: [SessionCommand]
}

/// A local notification for the session.
public struct SessionAlert: Equatable, Sendable {
    public enum Kind: String, CaseIterable, Sendable {
        case milestone = "popout_milestone_50"
        case done = "popout_session_done"
        case breakOver = "popout_break_end"
        case restOver = "popout_rest_over"
    }

    /// The notification category whose buttons are "5-min break" and "Another round".
    public static let nextStepCategory = "popout_done"
    public static let breakActionId = "popout_action_break"
    public static let againActionId = "popout_action_again"

    public var kind: Kind
    public var fireAtMs: Int64
    public var title: String
    public var body: String

    /// The alerts of a running session; `cancelAlerts` removes only these.
    public static let sessionKinds: [Kind] = [.milestone, .done, .breakOver]

    public var id: String { kind.rawValue }
    /// The end of a session and the end of the rest after it offer the next step.
    public var offersNextStep: Bool { kind == .done || kind == .restOver }

    /// The session event for a button on an alert; nil for a plain tap on the alert itself.
    public static func event(forAction actionId: String) -> SessionEvent? {
        switch actionId {
        case breakActionId: return .notificationBreak
        case againActionId: return .notificationAgain
        default: return nil
        }
    }

    /// While pop_OUT is open the screen already shows the session (and the pet speaks), so only
    /// the end-of-rest reminder, which nothing on screen shows, appears as a banner.
    public static func showsWhileAppIsOpen(id: String) -> Bool {
        Kind(rawValue: id) == .restOver
    }

    public init(kind: Kind, fireAtMs: Int64, title: String, body: String) {
        self.kind = kind
        self.fireAtMs = fireAtMs
        self.title = title
        self.body = body
    }
}

/// Everything the Lock Screen and Dynamic Island show, already in the app's language.
public struct LiveActivitySnapshot: Equatable, Sendable {
    public var taskName: String
    public var goalSec: Int
    public var presetName: String
    /// What the timer counts down to now: the end of the break while on break.
    public var endsAtMs: Int64
    /// When the focus goal is reached (after the break, if there is one).
    public var focusEndsAtMs: Int64
    public var isOnBreak: Bool
    public var isDone: Bool
    public var shieldActive: Bool
    public var petId: String
    public var petName: String
    public var doneText: String
    public var breakText: String
    public var breakOverText: String
    /// Labels of the Live Activity's buttons (see LiveActivityAction).
    public var breakButtonText: String
    public var resumeButtonText: String
    public var endButtonText: String

    public init(
        taskName: String,
        goalSec: Int,
        presetName: String,
        endsAtMs: Int64,
        focusEndsAtMs: Int64,
        isOnBreak: Bool,
        isDone: Bool,
        shieldActive: Bool,
        petId: String,
        petName: String,
        doneText: String,
        breakText: String,
        breakOverText: String,
        breakButtonText: String = "",
        resumeButtonText: String = "",
        endButtonText: String = ""
    ) {
        self.taskName = taskName
        self.goalSec = goalSec
        self.presetName = presetName
        self.endsAtMs = endsAtMs
        self.focusEndsAtMs = focusEndsAtMs
        self.isOnBreak = isOnBreak
        self.isDone = isDone
        self.shieldActive = shieldActive
        self.petId = petId
        self.petName = petName
        self.doneText = doneText
        self.breakText = breakText
        self.breakOverText = breakOverText
        self.breakButtonText = breakButtonText
        self.resumeButtonText = resumeButtonText
        self.endButtonText = endButtonText
    }

    /// When iOS redraws the activity on its own (its "stale date"): at the goal, even during a
    /// break. iOS does this only once per update, and the goal is the moment that must always
    /// show, because the "goal reached" state stays. The end of a break needs no redraw: the
    /// widget draws it from the dates (see LiveActivityCountdown). The final state never changes.
    public var staleAtMs: Int64? {
        isDone ? nil : focusEndsAtMs
    }
}

/// Whether the profile's shield is really protecting anything.
public enum ShieldStatus: String, Equatable, Sendable {
    /// The profile only nudges.
    case off
    case active
    /// Screen Time access isn't granted (or this build can't get it, like the Simulator).
    case needsPermission
    /// Screen Time is on but no apps, categories or sites were picked.
    case noAppsSelected

    /// `selectedCount` is what App Shield covers. Strict Shield covers everything but the
    /// allowed apps, so it is on as soon as Screen Time is.
    public static func resolve(mode: BlockMode, authorized: Bool, selectedCount: Int) -> ShieldStatus {
        if mode == .gentle { return .off }
        if !authorized { return .needsPermission }
        if mode == .strictShield { return .active }
        return selectedCount > 0 ? .active : .noAppsSelected
    }
}

/// The time window Screen Time watches so it can lift the shields at the session's end.
public struct ShieldReleaseWindow: Equatable, Sendable {
    /// Screen Time refuses to watch windows shorter than 15 minutes.
    public static let minimumLengthMs: Int64 = 15 * 60_000
    /// The name the app and the PopOutMonitor extension both use for the window.
    public static let activityName = "io.github.adnanbkz.popout.session"

    /// Asked by the monitor extension when a window ends. If the window Screen Time now holds
    /// ends later, the app has moved the session's end (after a break) and the shields stay.
    public static func shouldLiftShields(currentWindowEndMs: Int64?, nowMs: Int64) -> Bool {
        guard let end = currentWindowEndMs else { return true }
        return end - nowMs <= 60_000
    }

    public let startMs: Int64
    public let endMs: Int64

    /// A window ending at `endMs`. A short session gets a window that started in the past, which
    /// keeps it 15 minutes long without moving its end. Nil when the end has already passed.
    public static func ending(at endMs: Int64, nowMs: Int64) -> ShieldReleaseWindow? {
        guard endMs > nowMs else { return nil }
        return ShieldReleaseWindow(startMs: min(nowMs, endMs - minimumLengthMs), endMs: endMs)
    }
}

/// The time window Screen Time watches so the shields come back when a break ends, even if
/// pop_OUT is suspended or closed by then. The PopOutMonitor extension re-applies them when the
/// window starts; the release window still lifts them at the goal.
public struct ShieldResumeWindow: Equatable, Sendable {
    /// The name the app and the PopOutMonitor extension both use for the window.
    public static let activityName = "io.github.adnanbkz.popout.resume"
    /// The window for Strict Shield, which covers everything except the allowed apps. Its own
    /// name tells the extension which way to shield.
    public static let strictActivityName = "io.github.adnanbkz.popout.resume.strict"
    /// The window carries the picked apps under this event name, so the extension knows what
    /// to shield without any storage shared with the app.
    public static let pickedAppsEventName = "io.github.adnanbkz.popout.picked"
    /// The same for the apps Strict Shield leaves open.
    public static let allowedAppsEventName = "io.github.adnanbkz.popout.allowed"

    /// The Screen Time window name for a plan; nil when nothing is shielded.
    public static func activityName(for plan: ShieldPlan) -> String? {
        switch plan {
        case .none: return nil
        case .pickedOnly: return activityName
        case .allExceptAllowed: return strictActivityName
        }
    }

    /// Asked by the extension: which plan a window that just started puts back.
    public static func plan(forActivityName name: String) -> ShieldPlan? {
        switch name {
        case activityName: return .pickedOnly
        case strictActivityName: return .allExceptAllowed
        default: return nil
        }
    }

    /// The end of the break: the moment the shields come back.
    public let startMs: Int64
    /// Only there because Screen Time needs windows of 15 minutes or more.
    public let endMs: Int64

    /// The window for a break ending at `breakEndsAtMs` in a session whose goal is reached at
    /// `focusEndsAtMs`. Nil when less than a minute of focus is left after the break.
    public static func after(breakEndsAtMs: Int64, focusEndsAtMs: Int64) -> ShieldResumeWindow? {
        guard focusEndsAtMs - breakEndsAtMs > 60_000 else { return nil }
        return ShieldResumeWindow(
            startMs: breakEndsAtMs,
            endMs: max(focusEndsAtMs, breakEndsAtMs + ShieldReleaseWindow.minimumLengthMs)
        )
    }

    /// Asked by the monitor extension when a resume window starts. It shields again only if
    /// this is still the window the app asked for (the app cancels it when the break ends early
    /// or the session stops) and the session's release window has more than a minute to go, so
    /// a late callback can never shield apps after the goal.
    public static func shouldReapplyShields(resumeStartMs: Int64?, releaseEndMs: Int64?, nowMs: Int64) -> Bool {
        guard let start = resumeStartMs, let end = releaseEndMs else { return false }
        return start - nowMs <= 60_000 && end - nowMs > 60_000
    }
}

/// When the pet shows a message, and how it looks meanwhile.
public enum CompanionPresence {
    /// How long a milestone message stays above the pet.
    public static let noticeShownMs: Int64 = 6_000

    public static func visibleNotice(_ notice: OverlayNotice?, nowMs: Int64) -> OverlayNotice? {
        guard let notice else { return nil }
        let age = nowMs - notice.createdAtMs
        return (age >= 0 && age < noticeShownMs) ? notice : nil
    }

    /// The running pet celebrates only while its message is up, then goes back to idle.
    public static func runningMood(notice: OverlayNotice?, onBreak: Bool, nowMs: Int64) -> Mood {
        if onBreak { return .happy }
        return visibleNotice(notice, nowMs: nowMs)?.mood ?? .idle
    }
}

public enum SessionFlow {
    /// How long the after-session rest from the "5-min break" button lasts.
    public static let restMinutes = 5

    public static func handle(
        _ event: SessionEvent,
        state: PersistedState,
        session: FocusSession,
        world: SessionWorld
    ) -> SessionStep {
        var flow = Flow(state: state, session: session, world: world)
        flow.handle(event)
        return flow.finish()
    }

    /// The profile the running session uses. It stays the same when another profile is selected
    /// for editing; only `switchPreset` changes it.
    public static func sessionPreset(state: PersistedState, session: FocusSession) -> Preset {
        sessionPreset(presets: state.presets, activePresetId: state.activePresetId, sessionPresetId: session.presetId)
    }

    /// The same, from the parts a screen already has (so it doesn't depend on the whole state).
    public static func sessionPreset(presets: [Preset], activePresetId: String, sessionPresetId: String) -> Preset {
        presets.first { $0.id == sessionPresetId }
            ?? presets.first { $0.id == activePresetId }
            ?? presets.first
            ?? AppCatalog.defaultPresets()[0]
    }

    /// A profile can be deleted when it is one of the user's own, it isn't the last one, and
    /// no running session uses it (the session's shields, alerts and Live Activity follow it).
    public static func canDeletePreset(_ id: String, presets: [Preset], runningPresetId: String?) -> Bool {
        id.hasPrefix("custom_")
            && presets.count > 1
            && presets.contains { $0.id == id }
            && runningPresetId != id
    }

    /// The alerts a running session needs from now on: the end of a break, the halfway point
    /// and the goal, at the real times they will happen (breaks included).
    public static func alerts(for session: FocusSession, lang: Lang, petName: String, nowMs: Int64) -> [SessionAlert] {
        guard session.active else { return [] }
        var alerts: [SessionAlert] = []
        // Focus counts again from the last tick, or from the end of the break.
        let focusFromMs = max(session.lastTickAtMs, session.breakUntilMs)

        if session.breakUntilMs > nowMs {
            let line = CompanionBrain.react(lang: lang, kind: .firm, app: I18n.t(lang, "focus_on_break"), task: session.task, pet: petName)
            alerts.append(SessionAlert(kind: .breakOver, fireAtMs: session.breakUntilMs, title: line.title, body: line.body))
        }

        let half = session.durationSec / 2
        if session.durationSec >= 600 && session.focusedSec < half {
            let line = CompanionBrain.react(lang: lang, kind: .milestone, task: session.task, mins: max(1, half / 60), pct: 50, pet: petName)
            let fireAt = focusFromMs + Int64(half - session.focusedSec) * 1_000
            alerts.append(SessionAlert(kind: .milestone, fireAtMs: fireAt, title: line.title, body: line.body))
        }

        let remaining = session.durationSec - session.focusedSec
        if remaining > 0 {
            // The whole goal, not just what was left when this was scheduled.
            let line = CompanionBrain.react(lang: lang, kind: .done, task: session.task, mins: max(1, session.durationSec / 60), pct: 100, pet: petName)
            let fireAt = focusFromMs + Int64(remaining) * 1_000
            alerts.append(SessionAlert(kind: .done, fireAtMs: fireAt, title: line.title, body: line.body))
        }
        return alerts.filter { $0.fireAtMs > nowMs }
    }

    public static func restOverAlert(lang: Lang, petName: String, fireAtMs: Int64) -> SessionAlert {
        SessionAlert(
            kind: .restOver,
            fireAtMs: fireAtMs,
            title: I18n.t(lang, "break_over"),
            body: I18n.t(lang, "rest_over_body").replacingOccurrences(of: "{pet}", with: petName)
        )
    }
}

extension FocusEngine {
    /// When a running session reaches its goal if it keeps going: the remaining focus time,
    /// counted from the last tick or from the end of the break.
    public static func projectedEndMs(_ session: FocusSession) -> Int64 {
        let remaining = max(0, session.durationSec - session.focusedSec)
        return max(session.lastTickAtMs, session.breakUntilMs) + Int64(remaining) * 1_000
    }
}

private struct Flow {
    var state: PersistedState
    var session: FocusSession
    let world: SessionWorld
    var commands: [SessionCommand] = []
    var needsSave = false
    /// Set once resync ran, so one event doesn't send the same commands twice.
    var resynced = false

    init(state: PersistedState, session: FocusSession, world: SessionWorld) {
        self.state = state
        self.session = session
        self.world = world
    }

    private var now: Int64 { world.nowMs }
    private var lang: Lang { state.settings.lang }
    private var onBreak: Bool { session.active && session.breakUntilMs > now }

    mutating func handle(_ event: SessionEvent) {
        switch event {
        case .launch:
            session = state.activeSession ?? FocusSession()
            if session.active {
                // Count the time the app was away; a session whose goal passed meanwhile ends here.
                reconcile(allowLargeGap: true, celebrate: false)
                if !resynced { resync() }
            } else {
                // Nothing is running, so shields, alerts or a Live Activity left behind by a
                // session the app lost must go.
                cleanUpEverything()
            }

        case let .start(task, durationMin, presetId):
            guard !session.active else { return }
            start(task: task, durationMin: durationMin, presetId: presetId)

        case .stop:
            if session.active {
                reconcile(allowLargeGap: true)
                // The goal was reached just now; completing it already cleaned up.
                guard session.active else { return }
                session = FocusEngine.stopSessionEarly(session, nowMs: now)
                state.lastSessionSummary = session.completedSummary
                // Counted for Insights' "goals reached": this one ended before its goal.
                let stopDay = Date(timeIntervalSince1970: TimeInterval(now) / 1_000)
                state.stats = FocusEngine.recordSessionStopped(
                    state.stats,
                    dateKey: FocusEngine.dateKey(for: stopDay, calendar: world.calendar),
                    focusedSec: countedFocusSec(session.completedSummary?.focusedSec ?? session.focusedSec)
                )
                // An old milestone line ("Halfway there") must not end up on the summary card.
                commands.append(.clearNotice)
            }
            cleanUpEverything()
            needsSave = true

        case let .startBreak(minutes):
            beginBreak(minutes: minutes)

        case .endBreak:
            guard session.active else { return }
            // A break that already ran out is settled here, its focus time counted.
            reconcile(allowLargeGap: true)
            guard onBreak else { return }
            session = FocusEngine.endBreak(session, nowMs: now)
            resync()

        case .tick:
            reconcile(allowLargeGap: false)

        case .foreground:
            guard session.active else { return }
            reconcile(allowLargeGap: true)
            if !resynced { resync() }

        case .background:
            guard session.active else { return }
            reconcile(allowLargeGap: true)
            needsSave = true

        case let .switchPreset(id):
            guard state.presets.contains(where: { $0.id == id }) else { return }
            state.activePresetId = id
            needsSave = true
            guard session.active else { return }
            session.presetId = id
            resync()

        case .refresh:
            resync()

        case .notificationBreak:
            reconcile(allowLargeGap: true)
            if session.active {
                beginBreak(minutes: SessionFlow.restMinutes)
            } else {
                // The session is over: remind the user when the rest is up.
                let fireAt = now + Int64(SessionFlow.restMinutes) * 60_000
                commands.append(.scheduleAlerts([SessionFlow.restOverAlert(lang: lang, petName: world.petName, fireAtMs: fireAt)]))
            }

        case .notificationAgain:
            reconcile(allowLargeGap: true)
            guard !session.active else { return }
            if let last = state.lastSessionSummary {
                start(task: last.task, durationMin: max(1, last.goalSec / 60), presetId: last.presetId)
            } else {
                // The last session was erased with the statistics after its alert arrived. The
                // button still starts a round: the selected profile at the last length.
                start(task: "", durationMin: state.settings.lastDurationMin, presetId: state.activePresetId)
            }

        case .resetStatistics:
            // Counts the running session up to now first, so the reset starts exactly here.
            reconcile(allowLargeGap: true)
            state.stats = [:]
            state.lastSessionSummary = nil
            if session.active {
                session.focusSecBeforeStatsReset = session.focusedSec
            } else {
                // A finished session's summary card, its goal alert in Notification Center and
                // its "done" Live Activity all show the task name that was just erased.
                session = FocusSession()
                commands.append(.clearNotice)
                commands.append(.removeDeliveredAlerts)
                commands.append(.endLiveActivity(final: nil))
            }
            needsSave = true
        }
    }

    mutating func finish() -> SessionStep {
        state.activeSession = session.active ? session : nil
        if needsSave { commands.append(.save) }
        return SessionStep(state: state, session: session, commands: commands)
    }

    // MARK: - Steps

    /// The part of a finished session's focus that goes into the stats: all of it, unless the
    /// statistics were reset during the session, and then only what came after the reset.
    private func countedFocusSec(_ focusedSec: Int) -> Int {
        max(0, focusedSec - session.focusSecBeforeStatsReset)
    }

    private mutating func start(task: String, durationMin: Int, presetId: String) {
        let preset = state.presets.contains(where: { $0.id == presetId }) ? presetId : state.activePresetId
        session = FocusEngine.startSession(task: task, presetId: preset, durationMin: durationMin, nowMs: now)
        state.activePresetId = preset
        // Offered again next time, so a returning user starts with one tap.
        state.settings.lastDurationMin = FocusDuration.clamped(durationMin)
        needsSave = true
        commands.append(.clearNotice)
        commands.append(.removeDeliveredAlerts)
        resync(freshLiveActivity: true)
    }

    private mutating func beginBreak(minutes: Int) {
        guard session.active, !onBreak else { return }
        // Count the focus up to now first; the session may even end here.
        reconcile(allowLargeGap: true)
        guard session.active else { return }
        session = FocusEngine.startBreak(session, nowMs: now, breakMinutes: minutes)
        resync()
    }

    /// Credits the time since the last tick and reacts to what happened meanwhile.
    private mutating func reconcile(allowLargeGap: Bool, celebrate: Bool = true) {
        guard session.active else { return }
        let result = FocusEngine.evaluateTick(
            session: session,
            settings: state.settings,
            petName: world.petName,
            nowMs: now,
            allowLargeBackgroundGap: allowLargeGap
        )
        session = result.session
        let credits = FocusEngine.splitByDay(fromMs: result.creditedFromMs, seconds: result.addedFocusedSec, calendar: world.calendar)
        state.stats = FocusEngine.addFocusToStats(state.stats, credits: credits)

        for effect in result.effects {
            switch effect {
            case .showNotice(let notice):
                commands.append(.showNotice(notice))
                needsSave = true
            case .breakEnded:
                // Shields, alerts and the countdown come back. Skipped when the same tick also
                // finished the session.
                if session.active { resync() }
            case let .sessionCompleted(summary, notice):
                complete(summary: summary, notice: notice, celebrate: celebrate)
            }
        }
    }

    private mutating func complete(summary: SessionSummary, notice: OverlayNotice, celebrate: Bool) {
        state.lastSessionSummary = summary
        let doneDay = Date(timeIntervalSince1970: TimeInterval(summary.completedAtMs) / 1_000)
        state.stats = FocusEngine.recordSessionCompleted(
            state.stats,
            dateKey: FocusEngine.dateKey(for: doneDay, calendar: world.calendar),
            focusedSec: countedFocusSec(summary.focusedSec)
        )
        commands.append(.showNotice(notice))
        commands.append(.clearShield)
        commands.append(.cancelAlerts)
        commands.append(.cancelShieldRelease)
        commands.append(.cancelShieldResume)
        if state.settings.liveActivityEnabled {
            var final = liveSnapshot(status: .off)
            final.endsAtMs = summary.completedAtMs
            final.focusEndsAtMs = summary.completedAtMs
            final.isOnBreak = false
            final.isDone = true
            commands.append(.endLiveActivity(final: final))
        } else {
            commands.append(.endLiveActivity(final: nil))
        }
        if celebrate { commands.append(.celebrate) }
        needsSave = true
    }

    /// Makes shields, alerts, the Live Activity and the background release match the session.
    /// Every command is safe to repeat, so this runs whenever something may be out of date.
    private mutating func resync(freshLiveActivity: Bool = false) {
        guard session.active else { return }
        resynced = true
        let preset = SessionFlow.sessionPreset(state: state, session: session)
        let status = ShieldStatus.resolve(
            mode: preset.blockMode,
            authorized: world.shieldAuthorized,
            selectedCount: world.selectionCount(for: preset.id)
        )
        let target = ShieldTarget(presetId: preset.id, mode: preset.blockMode)

        // Shields are lifted during a break and back on as soon as it ends.
        if onBreak || preset.blockMode == .gentle {
            commands.append(.clearShield)
        } else {
            commands.append(.applyShield(target))
        }

        commands.append(.scheduleAlerts(SessionFlow.alerts(for: session, lang: lang, petName: world.petName, nowMs: now)))

        if state.settings.liveActivityEnabled {
            let snapshot = liveSnapshot(status: status)
            commands.append(freshLiveActivity ? .startLiveActivity(snapshot) : .updateLiveActivity(snapshot))
        } else {
            commands.append(.endLiveActivity(final: nil))
        }

        // Without this, shields applied by the app stay on after the goal if the app is in the
        // background then. It stays scheduled during a break, because the shields come back
        // when the break ends and must still come off at the goal.
        let focusEnd = FocusEngine.projectedEndMs(session)
        let release = status == .active ? ShieldReleaseWindow.ending(at: focusEnd, nowMs: now) : nil
        if let release {
            commands.append(.scheduleShieldRelease(release))
        } else {
            commands.append(.cancelShieldRelease)
        }
        // A break usually ends while the user is in other apps and pop_OUT is asleep; Screen
        // Time then puts the shields back on its own.
        if onBreak, release != nil,
           let resume = ShieldResumeWindow.after(breakEndsAtMs: session.breakUntilMs, focusEndsAtMs: focusEnd) {
            commands.append(.scheduleShieldResume(resume, target))
        } else {
            commands.append(.cancelShieldResume)
        }
        needsSave = true
    }

    private mutating func cleanUpEverything() {
        commands.append(.clearShield)
        commands.append(.cancelAlerts)
        commands.append(.endLiveActivity(final: nil))
        commands.append(.cancelShieldRelease)
        commands.append(.cancelShieldResume)
    }

    private func liveSnapshot(status: ShieldStatus) -> LiveActivitySnapshot {
        let preset = SessionFlow.sessionPreset(state: state, session: session)
        let focusEnd = FocusEngine.projectedEndMs(session)
        return LiveActivitySnapshot(
            taskName: session.task.isEmpty ? I18n.t(lang, "nav_focus") : session.task,
            goalSec: session.durationSec,
            presetName: preset.localizedTitle(lang),
            endsAtMs: onBreak ? session.breakUntilMs : focusEnd,
            focusEndsAtMs: focusEnd,
            isOnBreak: onBreak,
            isDone: false,
            shieldActive: !onBreak && status == .active,
            petId: world.petId,
            petName: world.petName,
            doneText: CompanionBrain.react(lang: lang, kind: .done).title,
            breakText: I18n.t(lang, "focus_on_break"),
            breakOverText: I18n.t(lang, "break_over"),
            // The same words as the app's own buttons, which they act like.
            breakButtonText: I18n.t(lang, "focus_break_5m"),
            resumeButtonText: I18n.t(lang, "focus_end_break"),
            endButtonText: I18n.t(lang, "focus_stop")
        )
    }
}

/// What the Live Activity shows at a given moment. The widget picks it when iOS draws the
/// activity: when the app updates it, and once more on its own when it goes stale, at the goal
/// (see LiveActivitySnapshot.staleAtMs). So a session that ends while the app is not running
/// still shows "goal reached" instead of sitting at 0:00, even if a break ran out before.
public enum LiveActivityPhase: Equatable, Sendable {
    case focus
    /// Also right after the break, if iOS doesn't draw it again: its countdown already runs on.
    case onBreak
    /// The break ended while the app was away and iOS drew the activity again before the goal;
    /// the rest of the focus block counts down.
    case breakOver
    case done

    public static func resolve(isDone: Bool, isOnBreak: Bool, isStale: Bool, now: Date, endDate: Date, focusEndDate: Date) -> LiveActivityPhase {
        // Stale means the goal's time has come, even if the clock reads a moment before it.
        if isDone || isStale || now >= focusEndDate { return .done }
        if isOnBreak { return now < endDate ? .onBreak : .breakOver }
        return .focus
    }
}
