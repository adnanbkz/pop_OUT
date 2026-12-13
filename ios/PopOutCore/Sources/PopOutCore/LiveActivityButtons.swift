import Foundation

/// A button on the Lock Screen or Dynamic Island. iOS runs it inside the app, without opening
/// it, so it must do exactly what the app's own button does.
public enum LiveActivityAction: String, CaseIterable, Sendable {
    case takeBreak
    case resume
    case end

    /// The same length as the app's "5m Break" button.
    public static let breakMinutes = 5

    /// The session event the button sends; the session rules do the rest.
    public var event: SessionEvent {
        switch self {
        case .takeBreak: return .startBreak(minutes: Self.breakMinutes)
        case .resume: return .endBreak
        case .end: return .stop
        }
    }

    /// The buttons that make sense in a phase. A reached goal has none: a tap on the activity
    /// opens the app, where the next step is.
    public static func available(in phase: LiveActivityPhase) -> [LiveActivityAction] {
        switch phase {
        // When a break ran out while the app was away, focus already counts again.
        case .focus, .breakOver: return [.takeBreak, .end]
        case .onBreak: return [.resume, .end]
        case .done: return []
        }
    }

    /// The buttons to draw. An activity started by an older version has no labels for them,
    /// so it shows none until the app updates it.
    public static func shown(in phase: LiveActivityPhase, labels: [LiveActivityAction: String]) -> [LiveActivityAction] {
        available(in: phase).filter { !(labels[$0] ?? "").isEmpty }
    }
}

/// The progress bar under the countdown. iOS animates it on its own from a time interval, like
/// the countdown, so the app never wakes up to move it.
public enum LiveActivityProgress {
    /// The interval the bar fills over while focus counts: it starts where 0% would have been,
    /// so at any moment it shows the share of the goal already done.
    public static func focusInterval(goalSec: Int, focusEnd: Date) -> ClosedRange<Date> {
        focusEnd.addingTimeInterval(-TimeInterval(max(0, goalSec)))...focusEnd
    }

    /// The share of the goal done, from 0 to 1, while the bar stands still during a break: the
    /// goal minus what is left once the break ends.
    public static func fractionDone(goalSec: Int, breakEnd: Date, focusEnd: Date) -> Double {
        guard goalSec > 0 else { return 1 }
        let left = max(0, focusEnd.timeIntervalSince(breakEnd))
        return min(1, max(0, 1 - left / TimeInterval(goalSec)))
    }
}

/// The countdowns on the Lock Screen and Dynamic Island. iOS runs them from these intervals on
/// its own, so they stay right between the moments iOS draws the activity.
public enum LiveActivityCountdown {
    /// The focus time left. During a break it stands still at the break's end and counts down
    /// from there, like the app's own clock, so it is right after the break even if iOS doesn't
    /// draw the activity again until the goal.
    public static func focusLeft(phase: LiveActivityPhase, now: Date, breakEnd: Date, focusEnd: Date) -> ClosedRange<Date> {
        let start = phase == .onBreak ? max(now, breakEnd) : now
        return start...max(start, focusEnd)
    }

    /// The break time left, shown next to "Break". It stops at 0:00 when the break is over.
    public static func breakLeft(now: Date, breakEnd: Date) -> ClosedRange<Date> {
        now...max(now, breakEnd)
    }
}
