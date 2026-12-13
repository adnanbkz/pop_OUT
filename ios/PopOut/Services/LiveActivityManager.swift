import Foundation
import Observation
import PopOutCore
#if canImport(ActivityKit)
import ActivityKit
#endif

@MainActor
@Observable
final class LiveActivityManager {
    private(set) var liveActivitySupported: Bool = false
    private(set) var isRunning: Bool = false

    #if canImport(ActivityKit)
    @ObservationIgnored private var currentActivity: Activity<PopOutActivityAttributes>?
    #endif
    /// The last change sent to iOS. Each change waits for the one before, so an older state can
    /// never land after a newer one, and `settle()` has one thing to wait for.
    @ObservationIgnored private var lastChange: Task<Void, Never>?

    init() {
        refreshAvailability()
    }

    func refreshAvailability() {
        #if canImport(ActivityKit)
        liveActivitySupported = ActivityAuthorizationInfo().areActivitiesEnabled
        #else
        liveActivitySupported = false
        #endif
    }

    /// A Live Activity for a new session. Older ones are ended first.
    func start(_ snapshot: LiveActivitySnapshot) {
        #if canImport(ActivityKit)
        end(final: nil)
        request(snapshot)
        #endif
    }

    /// Updates the session's Live Activity. After a relaunch it adopts the one the previous
    /// process started instead of adding a second one.
    func show(_ snapshot: LiveActivitySnapshot) {
        #if canImport(ActivityKit)
        if currentActivity == nil {
            let live = Activity<PopOutActivityAttributes>.activities.filter { $0.activityState == .active || $0.activityState == .stale }
            currentActivity = live.first
            // Only one session runs at a time, so any extra activity is a leftover.
            for extra in live.dropFirst() {
                enqueue { await extra.end(nil, dismissalPolicy: .immediate) }
            }
        }
        guard let activity = currentActivity else {
            request(snapshot)
            return
        }
        // Ended or dismissed by the user: don't bring it back on every return to the app.
        guard activity.activityState == .active || activity.activityState == .stale else { return }
        let content = Self.content(for: snapshot)
        isRunning = true
        enqueue {
            await activity.update(content)
        }
        #endif
    }

    /// Ends every Live Activity. A finished session leaves a "goal reached" state on the Lock
    /// Screen for a while; a stopped one disappears at once.
    func end(final: LiveActivitySnapshot?) {
        #if canImport(ActivityKit)
        let activities = Activity<PopOutActivityAttributes>.activities
        currentActivity = nil
        isRunning = false
        let content = final.map(Self.content(for:))
        let policy: ActivityUIDismissalPolicy = final == nil ? .immediate : .after(Date().addingTimeInterval(Self.doneStateSeconds))
        enqueue {
            for act in activities {
                await act.end(content, dismissalPolicy: policy)
            }
        }
        #endif
    }

    /// Waits until iOS has every change sent so far. A Live Activity button runs the app only
    /// briefly in the background, so it waits here before iOS suspends the app again.
    func settle() async {
        await lastChange?.value
    }

    private func enqueue(_ change: @escaping @MainActor () async -> Void) {
        let previous = lastChange
        lastChange = Task { @MainActor in
            await previous?.value
            await change()
        }
    }

    /// How long the "goal reached" state stays after a session ends.
    private static let doneStateSeconds: TimeInterval = 15 * 60

    #if canImport(ActivityKit)
    private func request(_ snapshot: LiveActivitySnapshot) {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            isRunning = false
            return
        }
        let attrs = PopOutActivityAttributes(taskName: snapshot.taskName, goalSec: snapshot.goalSec)
        do {
            // Fails while the app is not in front (iOS only starts them from the foreground);
            // the next return to the app tries again.
            currentActivity = try Activity.request(attributes: attrs, content: Self.content(for: snapshot), pushType: nil)
            isRunning = (currentActivity != nil)
        } catch {
            isRunning = false
        }
    }

    static func content(for snapshot: LiveActivitySnapshot) -> ActivityContent<PopOutActivityAttributes.ContentState> {
        let end = Date(timeIntervalSince1970: TimeInterval(snapshot.endsAtMs) / 1_000)
        let state = PopOutActivityAttributes.ContentState(
            endDate: end,
            focusEndDate: Date(timeIntervalSince1970: TimeInterval(snapshot.focusEndsAtMs) / 1_000),
            isOnBreak: snapshot.isOnBreak,
            isDone: snapshot.isDone,
            shieldActive: snapshot.shieldActive,
            petId: snapshot.petId,
            petName: snapshot.petName,
            presetName: snapshot.presetName,
            doneText: snapshot.doneText,
            breakText: snapshot.breakText,
            breakOverText: snapshot.breakOverText,
            breakButtonText: snapshot.breakButtonText,
            resumeButtonText: snapshot.resumeButtonText,
            endButtonText: snapshot.endButtonText
        )
        // Stale at the goal, even during a break: iOS then redraws it as "goal reached" when
        // the app is not running to update it. iOS does that once per update, so the end of a
        // break is drawn from the dates instead (see LiveActivitySnapshot.staleAtMs).
        let stale = snapshot.staleAtMs.map { Date(timeIntervalSince1970: TimeInterval($0) / 1_000) }
        return ActivityContent(state: state, staleDate: stale)
    }
    #endif
}
