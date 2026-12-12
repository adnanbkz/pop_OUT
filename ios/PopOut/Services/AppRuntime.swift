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

    let store = LocalStore()
    let notifications = NotificationManager()
    let screenTime = ScreenTimeShieldManager()
    let liveActivity = LiveActivityManager()

    private var lastDiskFlushAt: Date = .distantPast
    private var tickTimer: Timer?

    init() {
        self.state = store.load(systemLang: Lang.fromPreferred(Locale.preferredLanguages))
        notifications.refreshStatus()
        screenTime.refreshStatus()
        liveActivity.refreshAvailability()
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

    var activePreset: Preset {
        state.presets.first(where: { $0.id == state.activePresetId }) ?? state.presets[0]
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
        transform(&state.settings)
        saveNow()
    }

    func selectPreset(_ id: String) {
        guard state.presets.contains(where: { $0.id == id }) else { return }
        state.activePresetId = id
        saveNow()
    }

    func updatePreset(_ id: String, _ transform: (inout Preset) -> Void) {
        guard let idx = state.presets.firstIndex(where: { $0.id == id }) else { return }
        transform(&state.presets[idx])
        saveNow()
        if session.active && session.presetId == id {
            screenTime.applyShield(mode: state.presets[idx].blockMode)
        }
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
        let nowMs = currentEpochMs()
        let preset = activePreset
        session = FocusEngine.startSession(task: task, presetId: preset.id, durationMin: durationMin, nowMs: nowMs)
        notice = nil

        screenTime.applyShield(mode: preset.blockMode)
        notifications.scheduleSessionDeadlines(
            lang: state.settings.lang,
            task: session.task,
            petName: activePet.name,
            remainingSec: session.durationSec
        )
        if state.settings.liveActivityEnabled {
            liveActivity.start(
                taskName: session.task.isEmpty ? I18n.t(state.settings.lang, "nav_focus") : session.task,
                presetName: localizedPresetTitle(preset),
                goalSec: session.durationSec,
                remainingSec: session.durationSec,
                shieldActive: screenTime.shieldActive || preset.blockMode != .gentle,
                pet: activePet
            )
        }
        startForegroundClock()
        triggerHaptic(.medium)
    }

    func stopFocusSession() {
        stopForegroundClock()
        if session.active {
            reconcileNow(allowLargeGap: true)
            let stopped = FocusEngine.stopSessionEarly(session, nowMs: currentEpochMs())
            session = stopped
            state.lastSessionSummary = stopped.completedSummary
            saveNow()
        }
        screenTime.clearShield()
        notifications.cancelAllSessionNotifications()
        liveActivity.end()
        triggerHaptic(.medium)
    }

    func resetCompletedSession() {
        session = FocusSession()
        notice = nil
    }

    func startBreak5m() {
        guard session.active else { return }
        reconcileNow(allowLargeGap: true)
        let nowMs = currentEpochMs()
        session = FocusEngine.startBreak(session, nowMs: nowMs, breakMinutes: 5)
        screenTime.clearShield()
        notifications.scheduleBreakEnd(
            lang: state.settings.lang,
            task: session.task,
            petName: activePet.name,
            breakSec: 300
        )
        liveActivity.update(
            remainingSec: 300,
            isOnBreak: true,
            shieldActive: false,
            pet: activePet
        )
        saveNow()
        triggerHaptic(.light)
    }

    func endBreak() {
        guard session.active else { return }
        // A break that already ran out is resumed by reconcileNow, with its focus time counted.
        reconcileNow(allowLargeGap: true)
        let nowMs = currentEpochMs()
        guard session.active, session.breakUntilMs > nowMs else { return }
        session = FocusEngine.endBreak(session, nowMs: nowMs)
        resumeAfterBreak()
        triggerHaptic(.light)
    }

    /// Puts back what a break turned off: shields, the session alerts and the focus countdown.
    private func resumeAfterBreak() {
        let rem = max(1, session.durationSec - session.focusedSec)
        screenTime.applyShield(mode: activePreset.blockMode)
        notifications.scheduleSessionDeadlines(
            lang: state.settings.lang,
            task: session.task,
            petName: activePet.name,
            remainingSec: rem
        )
        liveActivity.update(
            remainingSec: rem,
            isOnBreak: false,
            shieldActive: screenTime.shieldActive || activePreset.blockMode != .gentle,
            pet: activePet
        )
        saveNow()
    }

    func emergencyLiftAllShields() {
        screenTime.clearShield()
        notifications.cancelAllSessionNotifications()
        liveActivity.end()
        if session.active {
            stopFocusSession()
        }
        triggerHaptic(.medium)
    }

    func handleScenePhaseChange(_ phase: ScenePhase) {
        switch phase {
        case .active:
            notifications.refreshStatus()
            screenTime.refreshStatus()
            liveActivity.refreshAvailability()
            if session.active {
                reconcileNow(allowLargeGap: true)
                startForegroundClock()
            }
        case .inactive, .background:
            // Stop foreground UI timer cleanly when backgrounded (zero background CPU!)
            stopForegroundClock()
            if session.active {
                reconcileNow(allowLargeGap: true)
            }
            saveNow()
        @unknown default:
            break
        }
    }

    func localizedPresetTitle(_ preset: Preset) -> String {
        switch preset.id {
        case "code": return I18n.t(state.settings.lang, "preset_code")
        case "work": return I18n.t(state.settings.lang, "preset_work")
        case "study": return I18n.t(state.settings.lang, "preset_study")
        case "writing": return I18n.t(state.settings.lang, "preset_writing")
        default: return preset.name
        }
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

    private func startForegroundClock() {
        stopForegroundClock()
        guard session.active else { return }
        tickTimer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
            Task { @MainActor in
                self?.reconcileNow(allowLargeGap: false)
            }
        }
    }

    private func stopForegroundClock() {
        tickTimer?.invalidate()
        tickTimer = nil
    }

    private func reconcileNow(allowLargeGap: Bool) {
        guard session.active else {
            stopForegroundClock()
            return
        }
        let nowMs = currentEpochMs()
        let result = FocusEngine.evaluateTick(
            session: session,
            settings: state.settings,
            petName: activePet.name,
            nowMs: nowMs,
            allowLargeBackgroundGap: allowLargeGap
        )
        session = result.session

        // Each credited second goes to the day it happened, not the day the app noticed it.
        let credits = FocusEngine.splitByDay(fromMs: result.creditedFromMs, seconds: result.addedFocusedSec)
        state.stats = FocusEngine.addFocusToStats(state.stats, credits: credits)

        var forceSave = false
        for eff in result.effects {
            switch eff {
            case .showNotice(let n):
                notice = n
                forceSave = true
            case .breakEnded:
                if session.active { resumeAfterBreak() }
            case .sessionCompleted(let sum, let n):
                notice = n
                let doneDay = Date(timeIntervalSince1970: TimeInterval(sum.completedAtMs) / 1_000)
                state.stats = FocusEngine.recordSessionCompleted(state.stats, dateKey: FocusEngine.dateKey(for: doneDay))
                state.lastSessionSummary = sum
                screenTime.clearShield()
                notifications.cancelAllSessionNotifications()
                liveActivity.end()
                stopForegroundClock()
                forceSave = true
                if state.settings.hapticsEnabled {
                    UINotificationFeedbackGenerator().notificationOccurred(.success)
                }
            }
        }

        if forceSave || Date().timeIntervalSince(lastDiskFlushAt) >= 60 {
            saveNow()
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
            startForegroundClock()
        }
    }
    #endif
}
