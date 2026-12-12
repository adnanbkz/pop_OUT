import Foundation
import PopOutCore
#if canImport(DeviceActivity)
import DeviceActivity
#endif

/// Asks Screen Time to wake the PopOutMonitor extension when the focus block should end, so the
/// shields come off on time even if pop_OUT is suspended or was closed. iOS does the waiting;
/// nothing in the app keeps running.
enum ShieldReleaseScheduler {
    static func schedule(_ window: ShieldReleaseWindow) {
        #if canImport(DeviceActivity) && !targetEnvironment(simulator)
        let parts: Set<Calendar.Component> = [.year, .month, .day, .hour, .minute, .second]
        let calendar = Calendar.current
        let schedule = DeviceActivitySchedule(
            intervalStart: calendar.dateComponents(parts, from: Date(timeIntervalSince1970: Double(window.startMs) / 1000)),
            intervalEnd: calendar.dateComponents(parts, from: Date(timeIntervalSince1970: Double(window.endMs) / 1000)),
            repeats: false
        )
        // Starting again under the same name replaces the old window (e.g. after a break).
        // A failure (no permission yet) only means the app lifts the shields at next launch.
        try? DeviceActivityCenter().startMonitoring(activityName, during: schedule)
        #endif
    }

    static func cancel() {
        #if canImport(DeviceActivity) && !targetEnvironment(simulator)
        DeviceActivityCenter().stopMonitoring([activityName])
        #endif
    }

    #if canImport(DeviceActivity)
    private static let activityName = DeviceActivityName(ShieldReleaseWindow.activityName)
    #endif
}
