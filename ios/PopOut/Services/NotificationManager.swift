import Foundation
import Observation
import PopOutCore
import UserNotifications

@MainActor
@Observable
final class NotificationManager {
    private(set) var authorized: Bool = false {
        didSet { if authorized != oldValue { onAuthorizationChange?() } }
    }

    /// Called when the permission changes, so a running session can schedule its alerts.
    @ObservationIgnored var onAuthorizationChange: (() -> Void)?
    @ObservationIgnored private let center = UNUserNotificationCenter.current()

    func refreshStatus() {
        center.getNotificationSettings { [weak self] settings in
            let ok = settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional
            Task { @MainActor in
                self?.authorized = ok
            }
        }
    }

    /// The buttons on the "goal reached" and "rest is over" alerts, in the app's language.
    /// "5-min break" works without opening the app; "Another round" opens it to start.
    func registerNextStepButtons(lang: Lang) {
        center.setNotificationCategories([Self.nextStepCategory(lang: lang)])
    }

    static func nextStepCategory(lang: Lang) -> UNNotificationCategory {
        let rest = UNNotificationAction(
            identifier: SessionAlert.breakActionId,
            title: I18n.t(lang, "notif_action_break"),
            options: []
        )
        let again = UNNotificationAction(
            identifier: SessionAlert.againActionId,
            title: I18n.t(lang, "notif_action_again"),
            options: [.foreground]
        )
        return UNNotificationCategory(identifier: SessionAlert.nextStepCategory, actions: [rest, again], intentIdentifiers: [], options: [])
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
        center.removePendingNotificationRequests(withIdentifiers: SessionAlert.Kind.allCases.map(\.rawValue))
        for alert in alerts {
            center.add(Self.request(for: alert, nowMs: nowMs))
        }
    }

    static func request(for alert: SessionAlert, nowMs: Int64) -> UNNotificationRequest {
        let content = UNMutableNotificationContent()
        content.title = alert.title
        content.body = alert.body
        content.sound = .default
        if alert.offersNextStep {
            content.categoryIdentifier = SessionAlert.nextStepCategory
        }
        // iOS needs a positive interval; an alert that is already due fires in a second.
        let afterSec = max(1, TimeInterval(alert.fireAtMs - nowMs) / 1_000)
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: afterSec, repeats: false)
        return UNNotificationRequest(identifier: alert.id, content: content, trigger: trigger)
    }

    /// Cancels the running session's alerts. A pending "rest is over" reminder stays, so
    /// opening the app during that rest (even after iOS closed it) doesn't silence it.
    func cancelSessionAlerts() {
        center.removePendingNotificationRequests(withIdentifiers: SessionAlert.sessionKinds.map(\.rawValue))
    }

    /// Clears delivered session alerts from Notification Center when a new session starts.
    func removeDeliveredSessionNotifications() {
        center.removeDeliveredNotifications(withIdentifiers: SessionAlert.Kind.allCases.map(\.rawValue))
    }
}
