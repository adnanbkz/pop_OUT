import Foundation
import PopOutCore
import UserNotifications

@MainActor
final class NotificationManager: ObservableObject {
    @Published private(set) var authorized: Bool = false

    private let center = UNUserNotificationCenter.current()

    func refreshStatus() {
        center.getNotificationSettings { [weak self] settings in
            let ok = settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional
            Task { @MainActor in
                self?.authorized = ok
            }
        }
    }

    func requestAuthorization() {
        center.requestAuthorization(options: [.alert, .sound, .badge]) { [weak self] granted, _ in
            Task { @MainActor in
                self?.authorized = granted
            }
        }
    }

    /// Replaces the pending session alerts with these. Requests are added even before the
    /// permission status has loaded; iOS drops them on its own when notifications are off.
    func replaceSessionAlerts(_ alerts: [SessionAlert], nowMs: Int64) {
        cancelAllSessionNotifications()
        for alert in alerts {
            let content = UNMutableNotificationContent()
            content.title = alert.title
            content.body = alert.body
            content.sound = .default
            let afterSec = max(1, TimeInterval(alert.fireAtMs - nowMs) / 1_000)
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: afterSec, repeats: false)
            center.add(UNNotificationRequest(identifier: alert.id, content: content, trigger: trigger))
        }
    }

    func cancelAllSessionNotifications() {
        center.removePendingNotificationRequests(withIdentifiers: SessionAlert.Kind.allCases.map(\.rawValue))
    }

    /// Clears delivered session alerts from Notification Center when a new session starts.
    func removeDeliveredSessionNotifications() {
        center.removeDeliveredNotifications(withIdentifiers: SessionAlert.Kind.allCases.map(\.rawValue))
    }
}
