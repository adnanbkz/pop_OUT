import Foundation
import PopOutCore
#if canImport(DeviceActivity)
import DeviceActivity
#endif
#if canImport(FamilyControls)
import FamilyControls
#endif

/// Asks Screen Time to wake the PopOutMonitor extension when the focus block should end, so the
/// shields come off on time even if pop_OUT is suspended or was closed, and when a break ends,
/// so they come back on. iOS does the waiting; nothing in the app keeps running.
enum ShieldReleaseScheduler {
    static func schedule(_ window: ShieldReleaseWindow) {
        #if canImport(DeviceActivity) && !targetEnvironment(simulator)
        // Starting again under the same name replaces the old window (e.g. after a break).
        // A failure (no permission yet) only means the app lifts the shields at next launch.
        try? DeviceActivityCenter().startMonitoring(releaseName, during: schedule(fromMs: window.startMs, toMs: window.endMs))
        #endif
    }

    static func cancel() {
        #if canImport(DeviceActivity) && !targetEnvironment(simulator)
        DeviceActivityCenter().stopMonitoring([releaseName])
        #endif
    }

    #if canImport(FamilyControls)
    /// Watches the window that starts when the break ends. Its name says which way to shield
    /// (App Shield or Strict Shield), and the profile's picks ride along as the window's event
    /// (its threshold is longer than the window, so it never fires). That is how the extension
    /// knows what to shield without storage shared with the app.
    static func scheduleResume(_ window: ShieldResumeWindow, plan: ShieldPlan, selection: FamilyActivitySelection) {
        #if canImport(DeviceActivity) && !targetEnvironment(simulator)
        guard let name = ShieldResumeWindow.activityName(for: plan) else { return }
        // Only one resume window may be waiting.
        DeviceActivityCenter().stopMonitoring(resumeNames)
        let minutes = Int((window.endMs - window.startMs) / 60_000) + 1
        var events: [DeviceActivityEvent.Name: DeviceActivityEvent] = [:]
        let hasPicks = !selection.applicationTokens.isEmpty || !selection.categoryTokens.isEmpty || !selection.webDomainTokens.isEmpty
        if hasPicks {
            let eventName = plan == .allExceptAllowed ? ShieldResumeWindow.allowedAppsEventName : ShieldResumeWindow.pickedAppsEventName
            events[DeviceActivityEvent.Name(eventName)] = DeviceActivityEvent(
                applications: selection.applicationTokens,
                categories: selection.categoryTokens,
                webDomains: selection.webDomainTokens,
                threshold: DateComponents(minute: minutes)
            )
        }
        // If this fails, the shields come back the next time the app is opened instead.
        try? DeviceActivityCenter().startMonitoring(
            DeviceActivityName(name),
            during: schedule(fromMs: window.startMs, toMs: window.endMs),
            events: events
        )
        #endif
    }
    #endif

    static func cancelResume() {
        #if canImport(DeviceActivity) && !targetEnvironment(simulator)
        DeviceActivityCenter().stopMonitoring(resumeNames)
        #endif
    }

    #if canImport(DeviceActivity)
    private static let releaseName = DeviceActivityName(ShieldReleaseWindow.activityName)
    private static let resumeNames = [
        DeviceActivityName(ShieldResumeWindow.activityName),
        DeviceActivityName(ShieldResumeWindow.strictActivityName)
    ]

    private static func schedule(fromMs: Int64, toMs: Int64) -> DeviceActivitySchedule {
        let parts: Set<Calendar.Component> = [.year, .month, .day, .hour, .minute, .second]
        let calendar = Calendar.current
        return DeviceActivitySchedule(
            intervalStart: calendar.dateComponents(parts, from: Date(timeIntervalSince1970: Double(fromMs) / 1000)),
            intervalEnd: calendar.dateComponents(parts, from: Date(timeIntervalSince1970: Double(toMs) / 1000)),
            repeats: false
        )
    }
    #endif
}
