import DeviceActivity
import Foundation
import ManagedSettings
import PopOutCore

/// iOS runs this tiny extension when a Screen Time window that pop_OUT asked for ends, even if
/// the app itself is suspended or was closed. Its only job is to lift the shields at the end of a
/// focus session, so apps never stay blocked because the app wasn't open at the right moment.
final class PopOutMonitorExtension: DeviceActivityMonitor {
    override func intervalDidEnd(for activity: DeviceActivityName) {
        super.intervalDidEnd(for: activity)
        guard activity.rawValue == ShieldReleaseWindow.activityName else { return }
        let end = DeviceActivityCenter().schedule(for: activity)
            .flatMap { Calendar.current.date(from: $0.intervalEnd) }
            .map { Int64($0.timeIntervalSince1970 * 1000) }
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        guard ShieldReleaseWindow.shouldLiftShields(currentWindowEndMs: end, nowMs: now) else { return }
        // The same store the app writes its shields to (app and extensions share it).
        ManagedSettingsStore().clearAllSettings()
    }
}
