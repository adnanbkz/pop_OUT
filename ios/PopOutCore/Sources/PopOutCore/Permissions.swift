import Foundation

/// Where one iOS permission stands, in the words the app needs.
public enum PermissionState: String, Equatable, Sendable {
    /// iOS hasn't asked yet.
    case notDetermined
    case granted
    /// The user said no (or turned it off in iOS Settings).
    case denied
    /// This device can't have it at all, e.g. Screen Time on the Simulator.
    case unavailable

    /// What the button next to the permission should do. Some permissions (notifications,
    /// Live Activities) are asked only once by iOS; after a "no" only iOS Settings can change them.
    public func action(canAskAgain: Bool) -> PermissionAction {
        switch self {
        case .notDetermined: return .request
        case .denied: return canAskAgain ? .request : .openSettings
        case .granted, .unavailable: return .none
        }
    }
}

public enum PermissionAction: Equatable, Sendable {
    case none
    case request
    case openSettings
}

/// Whether the iPhone is set up for what the chosen profile does.
public enum SetupReadiness {
    /// Notifications are always needed: they tell you a session or break ended while you were in
    /// another app. Screen Time is needed only by the shield modes. Live Activities are a nice
    /// extra, so they don't hold "Ready" back.
    public static func isReady(mode: BlockMode, notifications: PermissionState, screenTime: PermissionState) -> Bool {
        guard notifications == .granted else { return false }
        return mode == .gentle || screenTime == .granted
    }

    /// The first Start asks for notifications, so that session ends the alert the user expects.
    public static func asksForNotificationsAtStart(_ notifications: PermissionState) -> Bool {
        notifications == .notDetermined
    }
}
