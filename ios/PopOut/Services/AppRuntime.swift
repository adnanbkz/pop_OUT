import Combine
import Foundation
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

@MainActor
final class AppRuntime: ObservableObject {
    @Published var state: PersistedState
    @Published var session: FocusSession = FocusSession()
    @Published var notice: OverlayNotice?
    @Published var selectedTab: AppTab = .focus

    let store: LocalStore
    let notifications = NotificationManager()
    let screenTime = ScreenTimeShieldManager()
    let liveActivity = LiveActivityManager()

    private var lastDiskFlushAt: Date = .distantPast
    private var permissionWatchers: Set<AnyCancellable> = []
    private var tickTimer: Timer?
    private var isForeground = false

    init(store: LocalStore = LocalStore()) {
        self.store = store
        self.state = store.load(systemLang: Lang.fromPreferred(Locale.preferredLanguages))
        notifications.refreshStatus()
        screenTime.refreshStatus()
        liveActivity.refreshAvailability()
        notifications.registerNextStepButtons(lang: state.settings.lang)
        // Restores a session iOS ended in the background, or cleans up after one that was lost.
        send(.launch)
        // Granting Screen Time or notifications mid-session shields the apps and schedules the
        // alerts at once, and redraws the status chips that read these managers.
        // (@Published fires before the value changes, so the work runs on the next main-loop turn.)
        Publishers.Merge(
            screenTime.$authorized.removeDuplicates().dropFirst().map { _ in () },
            notifications.$authorized.removeDuplicates().dropFirst().map { _ in () }
        )
        .receive(on: RunLoop.main)
        .sink { [weak self] in self?.permissionsChanged() }
        .store(in: &permissionWatchers)
        #if DEBUG
        applyLaunchArgumentsIfPresent()
        #endif
    }

    var allPets: [PetDescriptor] {
        AppCatalog.builtInPets + state.customPets
    }

    var activePet: PetDescriptor {
        allPets.first(where: { $0.id == state.settings.petId }) ?? AppCatalog.builtInPets[0]
    }

    /// The profile selected in the app (for editing and for the next session).
    var activePreset: Preset {
        state.presets.first(where: { $0.id == state.activePresetId }) ?? state.presets[0]
    }

    /// The profile the running session uses, which may differ from the selected one.
    var sessionPreset: Preset {
        SessionFlow.sessionPreset(state: state, session: session)
    }

    /// Whether the running session's apps are really shielded, and if not, why.
    var shieldStatus: ShieldStatus {
        ShieldStatus.resolve(
            mode: sessionPreset.blockMode,
            authorized: screenTime.authorized,
            selectedCount: screenTime.selectedNativeCount
        )
    }

    var insights: InsightsSummary {
        FocusEngine.computeInsights(stats: state.stats, lang: state.settings.lang)
    }

    func customSpriteURL(for pet: PetDescriptor) -> URL? {
        guard let fn = pet.customFileName else { return nil }
        return store.customSpriteURL(fileName: fn)
    }

    func saveNow() {
        lastDiskFlushAt = Date()
        store.save(state)
    }

    func updateSettings(_ transform: (inout Settings) -> Void) {
        let before = state.settings
        transform(&state.settings)
        saveNow()
        let after = state.settings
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
        guard state.presets.contains(where: { $0.id == id }) else { return }
        state.activePresetId = id
        saveNow()
    }

    /// Moves the running session to another profile (and selects it).
    func switchSessionPreset(_ id: String) {
        send(.switchPreset(id))
    }

    func updatePreset(_ id: String, _ transform: (inout Preset) -> Void) {
        guard let idx = state.presets.firstIndex(where: { $0.id == id }) else { return }
        transform(&state.presets[idx])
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

    private func permissionsChanged() {
        objectWillChange.send()
        if session.active { send(.refresh) }
    }

    /// The apps picked for Screen Time changed: a running session shields the new ones.
    func shieldSelectionChanged() {
        screenTime.saveSelection()
        send(.refresh)
    }

    func createPreset(name: String, iconKey: String, accentHex: UInt32) {
        let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let preset = Preset(
            id: "custom_\(UUID().uuidString.prefix(8).lowercased())",
            name: clean.isEmpty ? I18n.t(state.settings.lang, "preset_default_name") : String(clean.prefix(20)),
            iconKey: iconKey,
            accentHex: accentHex,
            allowApps: [],
            distractApps: ["com.google.ios.youtube", "com.burbn.instagram"],
            blockApps: ["com.zhiliaoapp.musically"],
            blockIps: [],
            blockMode: .softApp
        )
        state.presets.append(preset)
        state.activePresetId = preset.id
        saveNow()
    }

    func deletePreset(_ id: String) {
        guard state.presets.count > 1 else { return }
        state.presets.removeAll { $0.id == id }
        if state.activePresetId == id {
            state.activePresetId = state.presets.first?.id ?? "code"
        }
        saveNow()
    }

    func importCustomSprite(data: Data) {
        // Imported pets are numbered in the app's language ("Mascota 2").
        let name = I18n.t(state.settings.lang, "pet_default_name")
            .replacingOccurrences(of: "{n}", with: String(state.customPets.count + 1))
        guard let created = store.importCustomSprite(data: data, name: name) else { return }
        state.customPets.append(created)
        state.settings.petId = created.id
        saveNow()
    }

    func startFocusSession(task: String, durationMin: Int) {
        send(.start(task: task, durationMin: durationMin, presetId: activePreset.id))
        triggerHaptic(.medium)
    }

    func stopFocusSession() {
        send(.stop)
        triggerHaptic(.medium)
    }

    func resetCompletedSession() {
        session = FocusSession()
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
        preset.localizedTitle(state.settings.lang)
    }

    func triggerHaptic(_ style: UIImpactFeedbackGenerator.FeedbackStyle) {
        guard state.settings.hapticsEnabled else { return }
        let gen = UIImpactFeedbackGenerator(style: style)
        gen.impactOccurred()
    }

    func triggerSelectionHaptic() {
        guard state.settings.hapticsEnabled else { return }
        UISelectionFeedbackGenerator().selectionChanged()
    }

    // MARK: - Session flow

    /// Runs one event through the session rules in PopOutCore and carries out the result.
    private func send(_ event: SessionEvent) {
        let step = SessionFlow.handle(event, state: state, session: session, world: currentWorld())
        // Publishing only real changes keeps SwiftUI from redrawing for nothing.
        if step.state != state { state = step.state }
        if step.session != session { session = step.session }
        for command in step.commands {
            perform(command)
        }
        updateForegroundClock()
    }

    private func perform(_ command: SessionCommand) {
        switch command {
        case .applyShield(let mode):
            screenTime.applyShield(mode: mode)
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
        case .scheduleShieldResume(let window):
            screenTime.scheduleShieldResume(window)
        case .cancelShieldResume:
            ShieldReleaseScheduler.cancelResume()
        case .showNotice(let newNotice):
            notice = newNotice
            // VoiceOver users hear what the pet says; the bubble alone would be missed.
            AccessibilityNotification.Announcement("\(newNotice.title). \(newNotice.body)").post()
        case .clearNotice:
            notice = nil
        case .celebrate:
            if state.settings.hapticsEnabled {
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
            shieldSelectionCount: screenTime.selectedNativeCount
        )
    }

    private func tick() {
        send(.tick)
        // Ticks don't save on their own; once a minute is enough because time is counted from
        // timestamps, so a crash loses nothing.
        if Date().timeIntervalSince(lastDiskFlushAt) >= 60 {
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
        Int64(Date().timeIntervalSince1970 * 1000)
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
        }
        if let themeRaw = valueAfter("-popout-theme"), let theme = AppThemeMode(rawValue: themeRaw) {
            state.settings.theme = theme
        }
        if let langRaw = valueAfter("-popout-lang") {
            state.settings.lang = Lang.fromCode(langRaw)
        }
        if let petId = valueAfter("-popout-pet") {
            state.settings.petId = petId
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
                    stats[key] = DailyStat(
                        dateKey: key,
                        focusedSec: m * 60,
                        sessionsCompleted: max(1, m / 25),
                        distractions: idx == 6 ? ["YouTube": 3, "Instagram": 2, "TikTok": 1] : [:],
                        blocks: idx == 6 ? 4 : 1
                    )
                }
            }
            state.stats = stats
        }
        if args.contains("-popout-running") {
            let nowMs = currentEpochMs()
            var s = FocusEngine.startSession(task: "Ship iOS App", presetId: activePreset.id, durationMin: 25, nowMs: nowMs)
            s.focusedSec = 540
            s.lastTickAtMs = nowMs
            session = s
            updateForegroundClock()
        }
    }
    #endif
}
