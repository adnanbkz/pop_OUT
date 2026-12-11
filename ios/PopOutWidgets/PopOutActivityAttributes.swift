import Foundation
#if canImport(ActivityKit)
import ActivityKit

@available(iOS 16.2, *)
public struct PopOutActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var endDate: Date
        public var isOnBreak: Bool
        public var shieldActive: Bool
        public var petId: String
        public var petName: String

        public init(
            endDate: Date,
            isOnBreak: Bool,
            shieldActive: Bool,
            petId: String,
            petName: String
        ) {
            self.endDate = endDate
            self.isOnBreak = isOnBreak
            self.shieldActive = shieldActive
            self.petId = petId
            self.petName = petName
        }
    }

    public var taskName: String
    public var presetName: String
    public var goalSec: Int

    public init(taskName: String, presetName: String, goalSec: Int) {
        self.taskName = taskName
        self.presetName = presetName
        self.goalSec = goalSec
    }
}
#endif
