import Foundation
import PopOutCore
#if canImport(ActivityKit)
import ActivityKit

@available(iOS 16.2, *)
public struct PopOutActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        /// What the timer counts down to now: the end of the break while on break.
        public var endDate: Date
        /// When the focus goal is reached, after the break if there is one.
        public var focusEndDate: Date
        public var isOnBreak: Bool
        /// The final state shown for a while after the goal is reached.
        public var isDone: Bool
        public var shieldActive: Bool
        public var petId: String
        public var petName: String
        /// Lives here (not in the attributes) because a session can switch profile.
        public var presetName: String
        /// Words in the app's language; the widget has no translations of its own.
        public var doneText: String
        public var breakText: String
        public var breakOverText: String
        /// Labels of the Break, Resume and End buttons. Empty in an activity from an older
        /// version, which then shows no buttons.
        public var breakButtonText: String
        public var resumeButtonText: String
        public var endButtonText: String

        public init(
            endDate: Date,
            focusEndDate: Date,
            isOnBreak: Bool,
            isDone: Bool,
            shieldActive: Bool,
            petId: String,
            petName: String,
            presetName: String,
            doneText: String,
            breakText: String,
            breakOverText: String,
            breakButtonText: String = "",
            resumeButtonText: String = "",
            endButtonText: String = ""
        ) {
            self.endDate = endDate
            self.focusEndDate = focusEndDate
            self.isOnBreak = isOnBreak
            self.isDone = isDone
            self.shieldActive = shieldActive
            self.petId = petId
            self.petName = petName
            self.presetName = presetName
            self.doneText = doneText
            self.breakText = breakText
            self.breakOverText = breakOverText
            self.breakButtonText = breakButtonText
            self.resumeButtonText = resumeButtonText
            self.endButtonText = endButtonText
        }

        // An activity started by an older version of the app has fewer fields; fill them in
        // instead of failing to show it.
        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            endDate = try c.decode(Date.self, forKey: .endDate)
            focusEndDate = (try? c.decodeIfPresent(Date.self, forKey: .focusEndDate)) ?? endDate
            isOnBreak = (try? c.decodeIfPresent(Bool.self, forKey: .isOnBreak)) ?? false
            isDone = (try? c.decodeIfPresent(Bool.self, forKey: .isDone)) ?? false
            shieldActive = (try? c.decodeIfPresent(Bool.self, forKey: .shieldActive)) ?? false
            petId = (try? c.decodeIfPresent(String.self, forKey: .petId)) ?? "pip"
            petName = (try? c.decodeIfPresent(String.self, forKey: .petName)) ?? ""
            presetName = (try? c.decodeIfPresent(String.self, forKey: .presetName)) ?? ""
            doneText = (try? c.decodeIfPresent(String.self, forKey: .doneText)) ?? ""
            breakText = (try? c.decodeIfPresent(String.self, forKey: .breakText)) ?? ""
            breakOverText = (try? c.decodeIfPresent(String.self, forKey: .breakOverText)) ?? ""
            breakButtonText = (try? c.decodeIfPresent(String.self, forKey: .breakButtonText)) ?? ""
            resumeButtonText = (try? c.decodeIfPresent(String.self, forKey: .resumeButtonText)) ?? ""
            endButtonText = (try? c.decodeIfPresent(String.self, forKey: .endButtonText)) ?? ""
        }

        /// The button labels by action, for LiveActivityAction.shown(in:labels:).
        public var buttonLabels: [LiveActivityAction: String] {
            [.takeBreak: breakButtonText, .resume: resumeButtonText, .end: endButtonText]
        }
    }

    public var taskName: String
    public var goalSec: Int

    public init(taskName: String, goalSec: Int) {
        self.taskName = taskName
        self.goalSec = goalSec
    }
}
#endif
