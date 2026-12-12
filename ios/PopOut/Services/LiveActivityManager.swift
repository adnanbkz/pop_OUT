import Foundation
import PopOutCore
#if canImport(ActivityKit)
import ActivityKit
#endif

@MainActor
final class LiveActivityManager: ObservableObject {
    @Published private(set) var liveActivitySupported: Bool = false
    @Published private(set) var isRunning: Bool = false

    #if canImport(ActivityKit)
    private var currentActivity: Activity<PopOutActivityAttributes>?
    #endif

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
                Task { await extra.end(nil, dismissalPolicy: .immediate) }
            }
        }
        guard let activity = currentActivity else {
            request(snapshot)
            return
        }
        // Ended or dismissed by the user: don't bring it back on every return to the app.
        guard activity.activityState == .active || activity.activityState == .stale else { return }
        let content = makeContent(snapshot)
        isRunning = true
        Task {
            await activity.update(content)
        }
        #endif
    }

    func end(final: LiveActivitySnapshot?) {
        #if canImport(ActivityKit)
        let activities = Activity<PopOutActivityAttributes>.activities
        currentActivity = nil
        isRunning = false
        for act in activities {
            Task {
                await act.end(nil, dismissalPolicy: .immediate)
            }
        }
        #endif
    }

    #if canImport(ActivityKit)
    private func request(_ snapshot: LiveActivitySnapshot) {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            isRunning = false
            return
        }
        let attrs = PopOutActivityAttributes(
            taskName: snapshot.taskName,
            presetName: snapshot.presetName,
            goalSec: snapshot.goalSec
        )
        do {
            // Fails while the app is not in front (iOS only starts them from the foreground);
            // the next return to the app tries again.
            currentActivity = try Activity.request(attributes: attrs, content: makeContent(snapshot), pushType: nil)
            isRunning = (currentActivity != nil)
        } catch {
            isRunning = false
        }
    }

    private func makeContent(_ snapshot: LiveActivitySnapshot) -> ActivityContent<PopOutActivityAttributes.ContentState> {
        let state = PopOutActivityAttributes.ContentState(
            endDate: Date(timeIntervalSince1970: TimeInterval(snapshot.endsAtMs) / 1_000),
            isOnBreak: snapshot.isOnBreak,
            shieldActive: snapshot.shieldActive,
            petId: snapshot.petId,
            petName: snapshot.petName
        )
        return ActivityContent(state: state, staleDate: nil)
    }
    #endif
}
