import Foundation
import Observation
import PopOutCore
import SwiftUI
import UIKit

enum AppTab: String, CaseIterable, Identifiable {
    case focus
    case presets
    case pets
    case insights
    case settings

    var id: String { rawValue }
}

/// The parts of the session that change only on real events (start, break, end, a new profile).
/// Screens that don't show the clock read this, so the once-a-second tick doesn't redraw them.
struct SessionInfo: Equatable {
    var active: Bool
    var completed: Bool
    var task: String
    var presetId: String
    var durationSec: Int
    var breakUntilMs: Int64
    var completedSummary: SessionSummary?

    init(_ session: FocusSession) {
        active = session.active
        completed = session.completed
        task = session.task
        presetId = session.presetId
        durationSec = session.durationSec
        breakUntilMs = session.breakUntilMs
        completedSummary = session.completedSummary
    }
}

/// The app's state and the bridge to iOS. It is @Observable, so each screen redraws only when
/// a property it actually reads changes. The saved data is split into parts for that reason.
@MainActor
@Observable
final class AppRuntime {
    private(set) var settings: Settings
    private(set) var presets: [Preset]
    /// The profile selected in the app (for editing and for the next session).
    private(set) var activePresetId: String
    private(set) var customPets: [PetDescriptor]
    /// The stats the screens show. While a session runs they are only refreshed when a number on
    /// screen changes (whole minutes), not on every one-second tick.
    private(set) var stats: [String: DailyStat]
    private(set) var lastSessionSummary: SessionSummary?

    /// The running session, updated every second while the app is open. Only the clock reads it.
    private(set) var session = FocusSession()
    /// Everything else the screens need from the session.
    private(set) var sessionInfo = SessionInfo(FocusSession())
    /// The last save didn't reach the disk (the iPhone is full). The next one tries again.
    private(set) var saveFailed = false
    var notice: OverlayNotice?
    var selectedTab: AppTab = .focus

    let store: LocalStore
    let notifications = NotificationManager()
    let screenTime: ScreenTimeShieldManager
    let liveActivity = LiveActivityManager()

    /// The exact stats (the shown ones may lag by up to a minute).
    @ObservationIgnored private var exactStats: [String: DailyStat]
    /// The session as last saved, which a relaunch restores.
    @ObservationIgnored private var savedSession: FocusSession?
    @ObservationIgnored private var lastDiskFlushAt: Date = .distantPast
    @ObservationIgnored private var tickTimer: Timer?
    @ObservationIgnored private var isForeground = false
    /// The clock, replaceable in tests.
    @ObservationIgnored var now: () -> Date = Date.init

    init(store: LocalStore = LocalStore()) {
        self.store = store
        let loaded = store.load(systemLang: Lang.fromPreferred(Locale.preferredLanguages))
        settings = loaded.settings
        presets = loaded.presets
        activePresetId = loaded.activePresetId
        customPets = loaded.customPets
        stats = loaded.stats
        exactStats = loaded.stats
        lastSessionSummary = loaded.lastSessionSummary
        savedSession = loaded.activeSession
        screenTime = ScreenTimeShieldManager(store: store, presetIds: loaded.presets.map(\.id))
        notifications.refreshStatus()
        liveActivity.refreshAvailability()
        notifications.registerNextStepButtons(lang: settings.lang)
        // Restores a session iOS ended in the background, or cleans up after one that was lost.
        send(.launch)
        // Granting Screen Time or notifications mid-session shields the apps and schedules the
        // alerts at once.
        notifications.onAuthorizationChange = { [weak self] in self?.permissionsChanged() }
        screenTime.onAuthorizationChange = { [weak self] in self?.permissionsChanged() }
        #if DEBUG
        applyLaunchArgumentsIfPresent()
        #endif
    }

    /// Everything that is saved, put together.
    var state: PersistedState {
        PersistedState(
            settings: settings,
            presets: presets,
            activePresetId: activePresetId,
            customPets: customPets,
            stats: exactStats,
            lastSessionSummary: lastSessionSummary,
            activeSession: savedSession
        )
    }

    /// Takes over a new state, touching only the parts that changed so screens that don't read
    /// them stay as they are. A tick only refreshes the shown stats when a shown number changed.
    private func apply(_ new: PersistedState, fromTick: Bool = false) {
        if new.settings != settings { settings = new.settings }
        if new.presets != presets { presets = new.presets }
        if new.activePresetId != activePresetId { activePresetId = new.activePresetId }
        if new.customPets != customPets { customPets = new.customPets }
        if new.lastSessionSummary != lastSessionSummary { lastSessionSummary = new.lastSessionSummary }
        exactStats = new.stats
        if new.stats != stats && !(fromTick && FocusEngine.statsLookTheSame(new.stats, stats)) {
            stats = new.stats
        }
        savedSession = new.activeSession
    }

    private func setSession(_ new: FocusSession) {
        if new != session { session = new }
        let info = SessionInfo(new)
        if info != sessionInfo { sessionInfo = info }
    }

    var allPets: [PetDescriptor] {
        AppCatalog.builtInPets + customPets
    }

    var activePet: PetDescriptor {
        allPets.first(where: { $0.id == settings.petId }) ?? AppCatalog.builtInPets[0]
    }

    /// The profile selected in the app (for editing and for the next session).
    var activePreset: Preset {
        presets.first(where: { $0.id == activePresetId }) ?? presets.first ?? AppCatalog.defaultPresets()[0]
    }

    /// The profile the running session uses, which may differ from the selected one.
    var sessionPreset: Preset {
        SessionFlow.sessionPreset(presets: presets, activePresetId: activePresetId, sessionPresetId: sessionInfo.presetId)
    }

    /// Whether the running session's apps are really shielded, and if not, why.
    var shieldStatus: ShieldStatus {
        let preset = sessionPreset
        return ShieldStatus.resolve(
            mode: preset.blockMode,
            authorized: screenTime.authorized,
            selectedCount: screenTime.count(presetId: preset.id, kind: .shielded)
        )
    }

    var insights: InsightsSummary {
        FocusEngine.computeInsights(stats: stats, lang: settings.lang, today: now())
    }

    func customSpriteURL(for pet: PetDescriptor) -> URL? {
        guard let fn = pet.customFileName else { return nil }
        return store.customSpriteURL(fileName: fn)
    }

    func saveNow() {
        lastDiskFlushAt = now()
        let failed = !store.save(state)
        if failed != saveFailed { saveFailed = failed }
    }

    /// Saves after the user erased something, and deletes the old copies of a damaged data
    /// file too, which still hold what was just erased.
    private func saveErasing() {
        saveNow()
        store.removeDamagedCopies(keeping: customPets)
    }

    func updateSettings(_ transform: (inout Settings) -> Void) {
        let before = settings
        var after = settings
        transform(&after)
        guard after != before else { return }
        settings = after
        saveNow()
        if before.lang != after.lang {
            notifications.registerNextStepButtons(lang: after.lang)
        }
        // The Live Activity and alerts show the pet and the language, so they follow changes.
        if before.petId != after.petId || before.lang != after.lang || before.liveActivityEnabled != after.liveActivityEnabled {
            send(.refresh)
        }
    }

    /// Selects a profile to edit and to use for the next session. A running session keeps its own.
    func selectPreset(_ id: String) {
        guard presets.contains(where: { $0.id == id }) else { return }
        activePresetId = id
        saveNow()
    }

    /// Moves the running session to another profile (and selects it).
    func switchSessionPreset(_ id: String) {
        send(.switchPreset(id))
    }

    func updatePreset(_ id: String, _ transform: (inout Preset) -> Void) {
        guard let idx = presets.firstIndex(where: { $0.id == id }) else { return }
        var preset = presets[idx]
        transform(&preset)
        guard preset != presets[idx] else { return }
        presets[idx] = preset
        saveNow()
        if session.active && session.presetId == id {
            send(.refresh)
        }
    }

    /// A tap on a session alert or one of its buttons ("5-min break", "Another round").
    func handleNotificationResponse(actionId: String) {
        if let event = SessionAlert.event(forAction: actionId) {
            if event == .notificationAgain { selectedTab = .focus }
            send(event)
        } else {
            // A plain tap opens the app on the session.
            selectedTab = .focus
        }
    }

    /// A Break, Resume or End button on the Lock Screen or in the Dynamic Island. It does what
    /// the app's own button does; iOS runs it here, usually with the app in the background, and
    /// keeps the app awake until the Live Activity shows the result.
    func handleLiveActivityAction(_ action: LiveActivityAction) async {
        send(action.event)
        await liveActivity.settle()
    }

    /// The header pill says "Ready" when the iPhone can do what the profile needs.
    var isSetupReady: Bool {
        SetupReadiness.isReady(
            mode: sessionPreset.blockMode,
            notifications: notifications.permission,
            screenTime: screenTime.permission
        )
    }

    func finishOnboarding() {
        updateSettings { $0.onboardingDone = true }
    }

    private func permissionsChanged() {
        if session.active { send(.refresh) }
    }

    /// A profile's Screen Time picks changed: a running session shields the new ones.
    func shieldSelectionChanged() {
        if session.active { send(.refresh) }
    }

    func createPreset(name: String, iconKey: String, accentHex: UInt32) {
        let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let preset = Preset(
            id: "custom_\(UUID().uuidString.prefix(8).lowercased())",
            name: clean.isEmpty ? I18n.t(settings.lang, "preset_default_name") : String(clean.prefix(20)),
            iconKey: iconKey,
            accentHex: accentHex,
            // iOS shields only what is picked in Screen Time's own picker, per profile; these
            // lists are for the other platforms and stay empty here.
            allowApps: [],
            distractApps: [],
            blockApps: [],
            blockIps: [],
            blockMode: .softApp
        )
        presets.append(preset)
        activePresetId = preset.id
        saveNow()
    }

    /// Whether the trash button may show for this profile (see SessionFlow.canDeletePreset).
    func canDeletePreset(_ id: String) -> Bool {
        SessionFlow.canDeletePreset(id, presets: presets, runningPresetId: sessionInfo.active ? sessionInfo.presetId : nil)
    }

    func deletePreset(_ id: String) {
        guard canDeletePreset(id) else { return }
        presets.removeAll { $0.id == id }
        if activePresetId == id {
            activePresetId = presets.first?.id ?? "code"
        }
        screenTime.removePicks(presetId: id)
        saveErasing()
    }

    /// Adds a picked picture as a pet and selects it. Returns why it can't, if it can't.
    @discardableResult
    func importCustomSprite(data: Data) -> LocalStore.SpriteImportError? {
        // Imported pets are numbered in the app's language ("Mascota 2"), never twice the same.
        let name = PetDescriptor.nextImportedName(
            template: I18n.t(settings.lang, "pet_default_name"),
            takenNames: customPets.map(\.name)
        )
        switch store.importCustomSprite(data: data, name: name) {
        case .failure(let error):
            return error
        case .success(let created):
            customPets.append(created)
            saveNow()
            updateSettings { $0.petId = created.id }
            return nil
        }
    }

    /// Deletes an imported pet and its picture. If it was the chosen pet, Pip takes over.
    func deleteCustomPet(_ id: String) {
        guard let pet = customPets.first(where: { $0.id == id }) else { return }
        customPets.removeAll { $0.id == id }
        if let fileName = pet.customFileName { store.deleteCustomSprite(fileName: fileName) }
        SpriteSheetCache.shared.evict(petId: id)
        saveErasing()
        if settings.petId == id {
            updateSettings { $0.petId = AppCatalog.builtInPets[0].id }
        }
    }

    /// Erases the focus history kept on this iPhone (days, streak, sessions, the last summary).
    /// A running session keeps going and counts from now on (see SessionFlow).
    func resetStatistics() {
        send(.resetStatistics)
        store.removeDamagedCopies(keeping: customPets)
    }

    func startFocusSession(task: String, durationMin: Int) {
        // The first Start asks for notifications; once allowed, the session's alerts are
        // scheduled again (permissionsChanged), so this one ends with an alert too.
        if SetupReadiness.asksForNotificationsAtStart(notifications.permission) {
            notifications.requestAuthorization()
        }
        send(.start(task: task, durationMin: durationMin, presetId: activePreset.id))
        triggerHaptic(.medium)
    }

    func stopFocusSession() {
        send(.stop)
        triggerHaptic(.medium)
    }

    func resetCompletedSession() {
        setSession(FocusSession())
        notice = nil
    }

    func startBreak5m() {
        send(.startBreak(minutes: 5))
        triggerHaptic(.light)
    }

    func endBreak() {
        send(.endBreak)
        triggerHaptic(.light)
    }

    func emergencyLiftAllShields() {
        send(.stop)
        triggerHaptic(.medium)
    }

    func handleScenePhaseChange(_ phase: ScenePhase) {
        switch phase {
        case .active:
            isForeground = true
            notifications.refreshStatus()
            screenTime.refreshStatus()
            liveActivity.refreshAvailability()
            send(.foreground)
        case .inactive, .background:
            // The on-screen clock stops; time away is counted from timestamps on return.
            isForeground = false
            send(.background)
        @unknown default:
            break
        }
    }

    func localizedPresetTitle(_ preset: Preset) -> String {
        preset.localizedTitle(settings.lang)
    }

    func triggerHaptic(_ style: UIImpactFeedbackGenerator.FeedbackStyle) {
        guard settings.hapticsEnabled else { return }
        let gen = UIImpactFeedbackGenerator(style: style)
        gen.impactOccurred()
    }

    func triggerSelectionHaptic() {
        guard settings.hapticsEnabled else { return }
        UISelectionFeedbackGenerator().selectionChanged()
    }

    // MARK: - Session flow

    /// Runs one event through the session rules in PopOutCore and carries out the result.
    private func send(_ event: SessionEvent) {
        let step = SessionFlow.handle(event, state: state, session: session, world: currentWorld())
        // Only real changes are published, so screens don't redraw for nothing.
        apply(step.state, fromTick: event == .tick)
        setSession(step.session)
        for command in step.commands {
            perform(command)
        }
        updateForegroundClock()
    }

    private func perform(_ command: SessionCommand) {
        switch command {
        case .applyShield(let target):
            screenTime.applyShield(target)
        case .clearShield:
            screenTime.clearShield()
        case .scheduleAlerts(let alerts):
            notifications.replaceSessionAlerts(alerts, nowMs: currentEpochMs())
        case .cancelAlerts:
            notifications.cancelSessionAlerts()
        case .removeDeliveredAlerts:
            notifications.removeDeliveredSessionNotifications()
        case .startLiveActivity(let snapshot):
            liveActivity.start(snapshot)
        case .updateLiveActivity(let snapshot):
            liveActivity.show(snapshot)
        case .endLiveActivity(let final):
            liveActivity.end(final: final)
        case .scheduleShieldRelease(let window):
            ShieldReleaseScheduler.schedule(window)
        case .cancelShieldRelease:
            ShieldReleaseScheduler.cancel()
        case .scheduleShieldResume(let window, let target):
            screenTime.scheduleShieldResume(window, target: target)
        case .cancelShieldResume:
            ShieldReleaseScheduler.cancelResume()
        case .showNotice(let newNotice):
            notice = newNotice
            // VoiceOver users hear what the pet says; the bubble alone would be missed.
            AccessibilityNotification.Announcement("\(newNotice.title). \(newNotice.body)").post()
        case .clearNotice:
            notice = nil
        case .celebrate:
            if settings.hapticsEnabled {
                UINotificationFeedbackGenerator().notificationOccurred(.success)
            }
        case .save:
            saveNow()
        }
    }

    private func currentWorld() -> SessionWorld {
        SessionWorld(
            nowMs: currentEpochMs(),
            petId: activePet.id,
            petName: activePet.name,
            shieldAuthorized: screenTime.authorized,
            shieldSelectionCount: 0,
            shieldSelectionCounts: screenTime.shieldedCounts(presetIds: presets.map(\.id))
        )
    }

    /// One second of the on-screen clock. Internal so tests can drive it.
    func tick() {
        send(.tick)
        // Ticks don't save on their own; once a minute is enough because time is counted from
        // timestamps, so a crash loses nothing.
        if now().timeIntervalSince(lastDiskFlushAt) >= 60 {
            saveNow()
        }
    }

    /// The 1-second clock runs only while a session runs and the app is on screen.
    private func updateForegroundClock() {
        guard session.active && isForeground else {
            tickTimer?.invalidate()
            tickTimer = nil
            return
        }
        guard tickTimer == nil else { return }
        tickTimer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
            Task { @MainActor in
                self?.tick()
            }
        }
    }

    private func currentEpochMs() -> Int64 {
        Int64(now().timeIntervalSince1970 * 1000)
    }

    #if DEBUG
    /// Launch arguments for simulator screenshots (-popout-tab, -popout-demo-stats, ...).
    /// Debug builds only: demo stats replace real ones, so this code must never ship.
    private func applyLaunchArgumentsIfPresent() {
        let args = ProcessInfo.processInfo.arguments
        func valueAfter(_ flag: String) -> String? {
            guard let i = args.firstIndex(of: flag), i + 1 < args.count else { return nil }
            return args[i + 1]
        }
        if let tabRaw = valueAfter("-popout-tab"), let tab = AppTab(rawValue: tabRaw) {
            selectedTab = tab
            // Screenshots of a tab skip the welcome sheet.
            settings.onboardingDone = true
        }
        if let themeRaw = valueAfter("-popout-theme"), let theme = AppThemeMode(rawValue: themeRaw) {
            settings.theme = theme
        }
        if let langRaw = valueAfter("-popout-lang") {
            settings.lang = Lang.fromCode(langRaw)
        }
        if let petId = valueAfter("-popout-pet") {
            settings.petId = petId
        }
        if args.contains("-popout-demo-stats") {
            let cal = Calendar.current
            let today = Date()
            let sampleMins = [35, 50, 25, 70, 45, 90, 55]
            var stats: [String: DailyStat] = [:]
            for (idx, m) in sampleMins.enumerated() {
                let offset = idx - 6
                if let d = cal.date(byAdding: .day, value: offset, to: today) {
                    let key = FocusEngine.dateKey(for: d, calendar: cal)
                    let completed = max(1, m / 25)
                    let stopped = idx % 3 == 0 ? 1 : 0
                    stats[key] = DailyStat(
                        dateKey: key,
                        focusedSec: m * 60,
                        sessionsCompleted: completed,
                        sessionsStopped: stopped,
                        endedSessions: completed + stopped,
                        endedSessionsFocusedSec: m * 60
                    )
                }
            }
            exactStats = stats
            self.stats = stats
        }
        if args.contains("-popout-running") {
            let nowMs = currentEpochMs()
            var s = FocusEngine.startSession(task: "Ship iOS App", presetId: activePreset.id, durationMin: 25, nowMs: nowMs)
            s.focusedSec = 540
            s.lastTickAtMs = nowMs
            setSession(s)
            updateForegroundClock()
        }
    }
    #endif
}
