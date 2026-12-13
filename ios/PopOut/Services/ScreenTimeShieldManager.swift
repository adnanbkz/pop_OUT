import Foundation
import Observation
import PopOutCore
#if canImport(FamilyControls) && canImport(ManagedSettings)
import FamilyControls
import ManagedSettings
#endif

/**
 * Local-only Apple Screen Time shield manager (FamilyControls + ManagedSettings).
 *
 * iOS doesn't let an app block other apps by name or IP address. Each profile instead keeps two
 * picks from Apple's own FamilyActivityPicker (opaque tokens): the apps App Shield covers, and the
 * apps Strict Shield leaves open while covering everything else. ManagedSettingsStore applies
 * them during focus and lifts them when the session ends or Emergency Restore is tapped.
 *
 * On Simulator or unsigned builds without Apple's Family Controls entitlement, it degrades
 * cleanly without crashing and says so in the UI.
 */
@MainActor
@Observable
final class ScreenTimeShieldManager {
    private(set) var permission: PermissionState = .notDetermined {
        didSet { if (permission == .granted) != (oldValue == .granted) { onAuthorizationChange?() } }
    }
    var authorized: Bool { permission == .granted }
    /// Only the Simulator (or a build without Screen Time) can't have it at all.
    var requiresPhysicalDeviceProvisioning: Bool { permission == .unavailable }
    private(set) var shieldActive: Bool = false

    #if canImport(FamilyControls) && canImport(ManagedSettings)
    private(set) var picks = ProfileShieldPicks<FamilyActivitySelection>()
    @ObservationIgnored private let managedStore = ManagedSettingsStore()
    #endif

    /// Called when the permission changes, so a running session shields its apps at once.
    @ObservationIgnored var onAuthorizationChange: (() -> Void)?
    @ObservationIgnored private let store: LocalStore
    /// Where versions before per-profile picks kept their single selection.
    static let legacySelectionKey = "popout_family_selection_v1"

    init(store: LocalStore, presetIds: [String]) {
        self.store = store
        loadPicks(presetIds: presetIds)
        refreshStatus()
    }

    func refreshStatus() {
        #if targetEnvironment(simulator)
        permission = .unavailable
        #elseif canImport(FamilyControls) && canImport(ManagedSettings)
        permission = Self.permission(from: AuthorizationCenter.shared.authorizationStatus)
        #else
        permission = .unavailable
        #endif
    }

    func requestAuthorization() {
        #if targetEnvironment(simulator)
        permission = .unavailable
        #elseif canImport(FamilyControls) && canImport(ManagedSettings)
        Task {
            do {
                try await AuthorizationCenter.shared.requestAuthorization(for: .individual)
                await MainActor.run { self.refreshStatus() }
            } catch {
                // "Don't Allow" (or any other failure) on a real iPhone is a "no", not a missing
                // device: the button stays, so the user can ask again later.
                await MainActor.run { self.permission = .denied }
            }
        }
        #endif
    }

    #if canImport(FamilyControls) && canImport(ManagedSettings)
    /// Screen Time's status in the app's words.
    nonisolated static func permission(from status: AuthorizationStatus) -> PermissionState {
        switch status {
        case .notDetermined: return .notDetermined
        case .denied: return .denied
        // .approved, and since iOS 26.4 .approvedWithDataAccess: both mean the user said yes.
        // Not named, so the app still builds with older Xcode versions.
        default: return .granted
        }
    }
    #endif

    /// How many apps, categories and sites a profile has picked of one kind.
    func count(presetId: String, kind: ShieldPickKind) -> Int {
        #if canImport(FamilyControls) && canImport(ManagedSettings)
        guard let s = picks.selection(presetId: presetId, kind: kind) else { return 0 }
        return s.applicationTokens.count + s.categoryTokens.count + s.webDomainTokens.count
        #else
        return 0
        #endif
    }

    /// What App Shield covers for each profile, for the session rules.
    func shieldedCounts(presetIds: [String]) -> [String: Int] {
        Dictionary(uniqueKeysWithValues: presetIds.map { ($0, count(presetId: $0, kind: .shielded)) })
    }

    #if canImport(FamilyControls) && canImport(ManagedSettings)
    func selection(presetId: String, kind: ShieldPickKind) -> FamilyActivitySelection {
        picks.selection(presetId: presetId, kind: kind) ?? FamilyActivitySelection()
    }

    func setSelection(_ selection: FamilyActivitySelection, presetId: String, kind: ShieldPickKind) {
        guard selection != picks.selection(presetId: presetId, kind: kind) else { return }
        picks.set(selection, presetId: presetId, kind: kind)
        savePicks()
    }
    #endif

    /// A deleted profile's picks go with it.
    func removePicks(presetId: String) {
        #if canImport(FamilyControls) && canImport(ManagedSettings)
        picks.removePreset(presetId)
        savePicks()
        #endif
    }

    private func savePicks() {
        #if canImport(FamilyControls) && canImport(ManagedSettings)
        if let data = try? PropertyListEncoder().encode(picks) {
            store.saveShieldPicks(data)
        }
        #endif
    }

    private func loadPicks(presetIds: [String]) {
        #if canImport(FamilyControls) && canImport(ManagedSettings)
        if let data = store.loadShieldPicks(),
           let decoded = try? PropertyListDecoder().decode(ProfileShieldPicks<FamilyActivitySelection>.self, from: data) {
            picks = decoded
            return
        }
        // One selection used to apply to every profile; each profile now starts with it.
        let defaults = UserDefaults.standard
        if let data = defaults.data(forKey: Self.legacySelectionKey),
           let legacy = try? PropertyListDecoder().decode(FamilyActivitySelection.self, from: data) {
            picks = .migrating(legacy: legacy, presetIds: presetIds)
            savePicks()
            defaults.removeObject(forKey: Self.legacySelectionKey)
        }
        #endif
    }

    func applyShield(_ target: ShieldTarget) {
        let plan = target.plan
        guard plan != .none else {
            clearShield()
            return
        }
        #if !targetEnvironment(simulator) && canImport(FamilyControls) && canImport(ManagedSettings)
        guard authorized else {
            shieldActive = false
            return
        }
        switch plan {
        case .none:
            break
        case .pickedOnly:
            let picked = selection(presetId: target.presetId, kind: .shielded)
            managedStore.shield.applications = picked.applicationTokens.isEmpty ? nil : picked.applicationTokens
            managedStore.shield.applicationCategories = picked.categoryTokens.isEmpty ? nil : .specific(picked.categoryTokens)
            managedStore.shield.webDomains = picked.webDomainTokens.isEmpty ? nil : picked.webDomainTokens
            managedStore.shield.webDomainCategories = nil
            shieldActive = count(presetId: target.presetId, kind: .shielded) > 0
        case .allExceptAllowed:
            // Screen Time's "all except" takes single apps and sites; allowed categories can't be
            // expressed, so only the allowed apps and sites stay open.
            let allowed = selection(presetId: target.presetId, kind: .allowed)
            managedStore.shield.applications = nil
            managedStore.shield.applicationCategories = .all(except: allowed.applicationTokens)
            managedStore.shield.webDomains = nil
            managedStore.shield.webDomainCategories = .all(except: allowed.webDomainTokens)
            shieldActive = true
        }
        #else
        // The Simulator can't shield anything, so say so instead of pretending.
        shieldActive = false
        #endif
    }

    /// Lets Screen Time shield the profile's apps again when the break ends, even if pop_OUT is
    /// asleep by then. The picks live here, so the request goes through this manager.
    func scheduleShieldResume(_ window: ShieldResumeWindow, target: ShieldTarget) {
        #if canImport(FamilyControls) && canImport(ManagedSettings)
        guard let kind = target.plan.pickKind else { return }
        ShieldReleaseScheduler.scheduleResume(
            window,
            plan: target.plan,
            selection: selection(presetId: target.presetId, kind: kind)
        )
        #endif
    }

    func clearShield() {
        #if !targetEnvironment(simulator) && canImport(FamilyControls) && canImport(ManagedSettings)
        managedStore.clearAllSettings()
        #endif
        shieldActive = false
    }
}
