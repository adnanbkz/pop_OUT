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

    func scheduleSessionDeadlines(
        lang: Lang,
        task: String,
        petName: String,
        remainingSec: Int
    ) {
        cancelAllSessionNotifications()
        guard authorized, remainingSec > 5 else { return }

        // Schedule 50% milestone notification when session >= 10 minutes
        if remainingSec >= 600 {
            let halfSec = TimeInterval(remainingSec / 2)
            let line = CompanionBrain.react(
                lang: lang,
                kind: .milestone,
                task: task,
                mins: max(1, (remainingSec / 2) / 60),
                pct: 50,
                pet: petName
            )
            scheduleOneShot(id: "popout_milestone_50", title: line.title, body: line.body, afterSec: halfSec)
        }

        // Schedule exact session completion notification
        let doneLine = CompanionBrain.react(
            lang: lang,
            kind: .done,
            task: task,
            mins: max(1, remainingSec / 60),
            pct: 100,
            pet: petName
        )
        scheduleOneShot(id: "popout_session_done", title: doneLine.title, body: doneLine.body, afterSec: TimeInterval(remainingSec))
    }

    func scheduleBreakEnd(lang: Lang, task: String, petName: String, breakSec: Int) {
        cancelAllSessionNotifications()
        guard authorized, breakSec > 5 else { return }
        let line = CompanionBrain.react(lang: lang, kind: .firm, app: I18n.t(lang, "focus_on_break"), task: task, pet: petName)
        scheduleOneShot(id: "popout_break_end", title: line.title, body: line.body, afterSec: TimeInterval(breakSec))
    }

    func cancelAllSessionNotifications() {
        center.removePendingNotificationRequests(withIdentifiers: [
            "popout_milestone_50",
            "popout_session_done",
            "popout_break_end"
        ])
    }

    private func scheduleOneShot(id: String, title: String, body: String, afterSec: TimeInterval) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: max(1, afterSec), repeats: false)
        let request = UNNotificationRequest(identifier: id, content: content, trigger: trigger)
        center.add(request)
    }
}
