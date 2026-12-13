import Foundation

/// The focus lengths the Focus screen offers.
public enum FocusDuration {
    /// The quick picks, in minutes.
    public static let presets = [15, 25, 45, 60, 90]
    /// Any other length can be chosen in 5-minute steps within this range.
    public static let customRange = 5...180
    public static let customStep = 5
    public static let defaultMinutes = 25

    public static var customOptions: [Int] {
        Array(stride(from: customRange.lowerBound, through: customRange.upperBound, by: customStep))
    }

    /// A length the app can run: inside the range, on a 5-minute step.
    public static func clamped(_ minutes: Int) -> Int {
        let inRange = min(customRange.upperBound, max(customRange.lowerBound, minutes))
        return Int((Double(inRange) / Double(customStep)).rounded()) * customStep
    }

    public static func isPreset(_ minutes: Int) -> Bool {
        presets.contains(minutes)
    }
}
