import DeviceActivity
import Foundation
import ManagedSettings
import PopOutCore

/// iOS runs this tiny extension when a Screen Time window that pop_OUT asked for starts or ends,
/// even if the app itself is suspended or was closed. It does two small jobs, so the shields
/// follow the session when the app isn't open at the right moment: it puts them back when a
/// break ends, and lifts them at the end of the session.
final class PopOutMonitorExtension: DeviceActivityMonitor {
    override func intervalDidStart(for activity: DeviceActivityName) {
        super.intervalDidStart(for: activity)
        // The window's name says how the profile shields: its picked apps, or all but the allowed.
        guard let plan = ShieldResumeWindow.plan(forActivityName: activity.rawValue) else { return }
        let center = DeviceActivityCenter()
        let releaseName = DeviceActivityName(ShieldReleaseWindow.activityName)
        guard ShieldResumeWindow.shouldReapplyShields(
            resumeStartMs: Self.epochMs(center.schedule(for: activity)?.intervalStart),
            releaseEndMs: Self.epochMs(center.schedule(for: releaseName)?.intervalEnd),
            nowMs: Self.nowMs()
        ) else { return }
        // Same store and same fields as the app's own shield.
        let store = ManagedSettingsStore()
        let events = center.events(for: activity)
        switch plan {
        case .none:
            return
        case .pickedOnly:
            // The app sent the picked apps along as the window's event.
            guard let picked = events[DeviceActivityEvent.Name(ShieldResumeWindow.pickedAppsEventName)] else { return }
            store.shield.applications = picked.applications.isEmpty ? nil : picked.applications
            store.shield.applicationCategories = picked.categories.isEmpty ? nil : .specific(picked.categories)
            store.shield.webDomains = picked.webDomains.isEmpty ? nil : picked.webDomains
            store.shield.webDomainCategories = nil
        case .allExceptAllowed:
            // No event means nothing was allowed: everything is shielded.
            let allowed = events[DeviceActivityEvent.Name(ShieldResumeWindow.allowedAppsEventName)]
            store.shield.applications = nil
            store.shield.applicationCategories = .all(except: allowed?.applications ?? [])
            store.shield.webDomains = nil
            store.shield.webDomainCategories = .all(except: allowed?.webDomains ?? [])
        }
    }

    override func intervalDidEnd(for activity: DeviceActivityName) {
        super.intervalDidEnd(for: activity)
        guard activity.rawValue == ShieldReleaseWindow.activityName else { return }
        let end = Self.epochMs(DeviceActivityCenter().schedule(for: activity)?.intervalEnd)
        guard ShieldReleaseWindow.shouldLiftShields(currentWindowEndMs: end, nowMs: Self.nowMs()) else { return }
        // The same store the app writes its shields to (app and extensions share it).
        ManagedSettingsStore().clearAllSettings()
    }

    private static func epochMs(_ components: DateComponents?) -> Int64? {
        components
            .flatMap { Calendar.current.date(from: $0) }
            .map { Int64($0.timeIntervalSince1970 * 1000) }
    }

    private static func nowMs() -> Int64 {
        Int64(Date().timeIntervalSince1970 * 1000)
    }
}
