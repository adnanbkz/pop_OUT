import Foundation

/// What an imported picture must look like to work as a pet: a 4 × 5 grid of frames
/// (4 animation frames wide, one row per mood), so the whole sheet has a 4:5 shape.
public enum SpriteSheetSpec {
    public static let columns = 4
    public static let rows = 5
    /// Smaller sheets give frames under 64 × 64 pixels, too blurry at the sizes the app draws.
    public static let minWidth = 256
    public static let minHeight = 320
    /// Larger sheets are scaled down to this before they are saved (the built-in pets' size).
    public static let maxWidth = 1024
    public static let maxHeight = 1280
    /// How far from exactly 4:5 a sheet may be (cropping and export rounding).
    public static let shapeTolerance = 0.03

    public enum Problem: Equatable, Sendable {
        case tooSmall
        case wrongShape
    }

    /// Why a picture of this many pixels can't be a sprite sheet, or nil when it can.
    public static func problem(width: Int, height: Int) -> Problem? {
        guard width >= minWidth, height >= minHeight else { return .tooSmall }
        let target = Double(columns) / Double(rows)
        let ratio = Double(width) / Double(height)
        guard abs(ratio - target) / target <= shapeTolerance else { return .wrongShape }
        return nil
    }

    /// The pixel size to save: the picture's own size, or scaled down to fit 1024 × 1280.
    /// Never scaled up.
    public static func storedSize(width: Int, height: Int) -> (width: Int, height: Int) {
        guard width > 0, height > 0 else { return (width, height) }
        let scale = min(1, Double(maxWidth) / Double(width), Double(maxHeight) / Double(height))
        guard scale < 1 else { return (width, height) }
        return (Int((Double(width) * scale).rounded(.down)), Int((Double(height) * scale).rounded(.down)))
    }
}
