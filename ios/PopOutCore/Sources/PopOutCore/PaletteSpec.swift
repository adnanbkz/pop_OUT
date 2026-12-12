import Foundation

/// The colors of each theme as sRGB hex values. They live here, not in the app, so a test can
/// check that every kind of text stays readable on every background (WCAG AA, 4.5:1).
public struct PaletteSpec: Equatable, Sendable {
    public let isDark: Bool
    public let bg: UInt32
    public let surface: UInt32
    public let surfaceElevated: UInt32
    public let border: UInt32
    public let textPrimary: UInt32
    public let textSecondary: UInt32
    public let textMuted: UInt32
    public let accent: UInt32
    public let onAccent: UInt32
    public let accentContainer: UInt32
    public let danger: UInt32
    /// Text on a danger-colored button ("End Session").
    public let onDanger: UInt32
    public let warning: UInt32

    public static let obsidian = PaletteSpec(
        isDark: true,
        bg: 0x090C11,
        surface: 0x11161F,
        surfaceElevated: 0x18202C,
        border: 0x232D3D,
        textPrimary: 0xF3F6FA,
        textSecondary: 0xA0AEC0,
        textMuted: 0x7C899A,
        accent: 0x22C58B,
        onAccent: 0x041710,
        accentContainer: 0x123328,
        danger: 0xF45B69,
        onDanger: 0x1A0508,
        warning: 0xF5A623
    )

    public static let paper = PaletteSpec(
        isDark: false,
        bg: 0xF6F5F0,
        surface: 0xFFFFFF,
        surfaceElevated: 0xEFEDE6,
        border: 0xE3DFD4,
        textPrimary: 0x17191C,
        textSecondary: 0x5A5E66,
        textMuted: 0x666A72,
        accent: 0x0D7954,
        onAccent: 0xFFFFFF,
        accentContainer: 0xDFF4EC,
        danger: 0xCB2736,
        onDanger: 0xFFFFFF,
        warning: 0x995B08
    )

    public static let forest = PaletteSpec(
        isDark: true,
        bg: 0x08120D,
        surface: 0x101F17,
        surfaceElevated: 0x172C21,
        border: 0x223D2F,
        textPrimary: 0xEEF7F1,
        textSecondary: 0x9BB8A6,
        textMuted: 0x799784,
        accent: 0x4ADE80,
        onAccent: 0x051A0D,
        accentContainer: 0x163824,
        danger: 0xF4606D,
        onDanger: 0x1A0508,
        warning: 0xF5B041
    )

    public static let sakura = PaletteSpec(
        isDark: false,
        bg: 0xFDF6F8,
        surface: 0xFFFFFF,
        surfaceElevated: 0xF8EAEF,
        border: 0xEFD9E0,
        textPrimary: 0x24161B,
        textSecondary: 0x6D545E,
        textMuted: 0x7C636C,
        accent: 0xC42853,
        onAccent: 0xFFFFFF,
        accentContainer: 0xFCE4EC,
        danger: 0xC62F46,
        onDanger: 0xFFFFFF,
        warning: 0xA15804
    )

    public static let all: [PaletteSpec] = [obsidian, paper, forest, sakura]

    /// The palette for a theme; Auto follows the iPhone's light or dark mode.
    public static func resolve(_ mode: AppThemeMode, systemIsDark: Bool) -> PaletteSpec {
        switch mode {
        case .auto: return systemIsDark ? obsidian : paper
        case .obsidian: return obsidian
        case .paper: return paper
        case .forest: return forest
        case .sakura: return sakura
        }
    }

    /// The WCAG 2 contrast ratio between two colors, from 1 (same) to 21 (black on white).
    public static func contrast(_ a: UInt32, _ b: UInt32) -> Double {
        let la = relativeLuminance(a)
        let lb = relativeLuminance(b)
        return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
    }

    static func relativeLuminance(_ hex: UInt32) -> Double {
        func channel(_ shift: UInt32) -> Double {
            let c = Double((hex >> shift) & 0xFF) / 255
            return c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0)
    }
}
