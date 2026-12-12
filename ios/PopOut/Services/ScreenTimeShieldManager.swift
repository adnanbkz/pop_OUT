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
 * On a real iPhone signed with Apple's Family Controls entitlement, users choose exact
 * distracting apps/categories/websites via Apple's native FamilyActivityPicker and
 * ManagedSettingsStore shields them at OS level during focus sessions, lifting all
 * shields immediately when the session ends or Emergency Restore is tapped.
 *
 * On Simulator or unsigned dev builds without the Apple entitlement, it degrades cleanly
 * without crashing and surfaces clear status to the UI.
 */
@MainActor
@Observable
final class ScreenTimeShieldManager {
    private(set) var authorized: Bool = false {
        didSet { if authorized != oldValue { onAuthorizationChange?() } }
    }
    private(set) var shieldActive: Bool = false
    private(set) var requiresPhysicalDeviceProvisioning: Bool = false

    #if canImport(FamilyControls) && canImport(ManagedSettings)
    var activitySelection = FamilyActivitySelection()
    @ObservationIgnored private let managedStore = ManagedSettingsStore()
    #endif

    /// Called when the permission changes, so a running session shields its apps at once.
    @ObservationIgnored var onAuthorizationChange: (() -> Void)?
    @ObservationIgnored private let selectionKey = "popout_family_selection_v1"

    init() {
        loadSavedSelection()
        refreshStatus()
    }

    func refreshStatus() {
        #if targetEnvironment(simulator)
        authorized = false
        requiresPhysicalDeviceProvisioning = true
        #elseif canImport(FamilyControls) && canImport(ManagedSettings)
        authorized = (AuthorizationCenter.shared.authorizationStatus == .approved)
        requiresPhysicalDeviceProvisioning = false
        #else
        authorized = false
        requiresPhysicalDeviceProvisioning = true
        #endif
    }

    func requestAuthorization() {
        #if targetEnvironment(simulator)
        requiresPhysicalDeviceProvisioning = true
        authorized = false
        #elseif canImport(FamilyControls) && canImport(ManagedSettings)
        Task {
            do {
                try await AuthorizationCenter.shared.requestAuthorization(for: .individual)
                await MainActor.run {
                    self.authorized = (AuthorizationCenter.shared.authorizationStatus == .approved)
                    self.requiresPhysicalDeviceProvisioning = false
                }
            } catch {
                await MainActor.run {
                    self.authorized = false
                    self.requiresPhysicalDeviceProvisioning = true
                }
            }
        }
        #endif
    }

    var selectedNativeCount: Int {
        #if canImport(FamilyControls) && canImport(ManagedSettings)
        return activitySelection.applicationTokens.count +
            activitySelection.categoryTokens.count +
            activitySelection.webDomainTokens.count
        #else
        return 0
        #endif
    }

    func saveSelection() {
        #if canImport(FamilyControls) && canImport(ManagedSettings)
        if let encoded = try? PropertyListEncoder().encode(activitySelection) {
            UserDefaults.standard.set(encoded, forKey: selectionKey)
        }
        #endif
    }

    private func loadSavedSelection() {
        #if canImport(FamilyControls) && canImport(ManagedSettings)
        guard let data = UserDefaults.standard.data(forKey: selectionKey),
              let decoded = try? PropertyListDecoder().decode(FamilyActivitySelection.self, from: data) else {
            return
        }
        activitySelection = decoded
        #endif
    }

    func applyShield(mode: BlockMode) {
        guard mode != .gentle else {
            clearShield()
            return
        }
        #if !targetEnvironment(simulator) && canImport(FamilyControls) && canImport(ManagedSettings)
        guard authorized else {
            shieldActive = false
            return
        }
        managedStore.shield.applications = activitySelection.applicationTokens.isEmpty
            ? nil
            : activitySelection.applicationTokens
        managedStore.shield.applicationCategories = activitySelection.categoryTokens.isEmpty
            ? nil
            : .specific(activitySelection.categoryTokens)
        managedStore.shield.webDomains = activitySelection.webDomainTokens.isEmpty
            ? nil
            : activitySelection.webDomainTokens
        shieldActive = selectedNativeCount > 0
        #else
        // The Simulator can't shield anything, so say so instead of pretending.
        shieldActive = false
        #endif
    }

    /// Lets Screen Time shield the picked apps again when the break ends, even if pop_OUT is
    /// asleep by then. The picked apps live here, so the request goes through this manager.
    func scheduleShieldResume(_ window: ShieldResumeWindow) {
        #if canImport(FamilyControls) && canImport(ManagedSettings)
        ShieldReleaseScheduler.scheduleResume(window, selection: activitySelection)
        #endif
    }

    func clearShield() {
        #if !targetEnvironment(simulator) && canImport(FamilyControls) && canImport(ManagedSettings)
        managedStore.clearAllSettings()
        #endif
        shieldActive = false
    }
}
