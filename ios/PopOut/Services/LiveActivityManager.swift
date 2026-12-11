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

    func start(
        taskName: String,
        presetName: String,
        goalSec: Int,
        remainingSec: Int,
        shieldActive: Bool,
        pet: PetDescriptor
    ) {
        #if canImport(ActivityKit)
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            isRunning = false
            return
        }
        end()
        let attrs = PopOutActivityAttributes(
            taskName: taskName,
            presetName: presetName,
            goalSec: goalSec
        )
        let state = PopOutActivityAttributes.ContentState(
            endDate: Date().addingTimeInterval(TimeInterval(max(1, remainingSec))),
            isOnBreak: false,
            shieldActive: shieldActive,
            petId: pet.id,
            petName: pet.name
        )
        let content = ActivityContent(state: state, staleDate: nil)
        do {
            currentActivity = try Activity.request(attributes: attrs, content: content, pushType: nil)
            isRunning = (currentActivity != nil)
        } catch {
            isRunning = false
        }
        #endif
    }

    func update(
        remainingSec: Int,
        isOnBreak: Bool,
        shieldActive: Bool,
        pet: PetDescriptor
    ) {
        #if canImport(ActivityKit)
        guard let activity = currentActivity else { return }
        let state = PopOutActivityAttributes.ContentState(
            endDate: Date().addingTimeInterval(TimeInterval(max(1, remainingSec))),
            isOnBreak: isOnBreak,
            shieldActive: shieldActive,
            petId: pet.id,
            petName: pet.name
        )
        let content = ActivityContent(state: state, staleDate: nil)
        Task {
            await activity.update(content)
        }
        #endif
    }

    func end() {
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
}
