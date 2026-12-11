import PopOutCore
import SwiftUI

struct PopOutPalette: Equatable {
    let isDark: Bool
    let bg: Color
    let surface: Color
    let surfaceElevated: Color
    let border: Color
    let textPrimary: Color
    let textSecondary: Color
    let textMuted: Color
    let accent: Color
    let onAccent: Color
    let accentContainer: Color
    let danger: Color
    let warning: Color
}

extension Color {
    init(hex: UInt32, alpha: Double = 1.0) {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        self.init(.sRGB, red: r, green: g, blue: b, opacity: alpha)
    }
}

enum PopOutPalettes {
    static let obsidian = PopOutPalette(
        isDark: true,
        bg: Color(hex: 0x090C11),
        surface: Color(hex: 0x11161F),
        surfaceElevated: Color(hex: 0x18202C),
        border: Color(hex: 0x232D3D),
        textPrimary: Color(hex: 0xF3F6FA),
        textSecondary: Color(hex: 0xA0AEC0),
        textMuted: Color(hex: 0x6B788A),
        accent: Color(hex: 0x22C58B),
        onAccent: Color(hex: 0x041710),
        accentContainer: Color(hex: 0x123328),
        danger: Color(hex: 0xF45B69),
        warning: Color(hex: 0xF5A623)
    )

    static let paper = PopOutPalette(
        isDark: false,
        bg: Color(hex: 0xF6F5F0),
        surface: Color(hex: 0xFFFFFF),
        surfaceElevated: Color(hex: 0xEFEDE6),
        border: Color(hex: 0xE3DFD4),
        textPrimary: Color(hex: 0x17191C),
        textSecondary: Color(hex: 0x5A5E66),
        textMuted: Color(hex: 0x8A8E96),
        accent: Color(hex: 0x0F8F63),
        onAccent: Color(hex: 0xFFFFFF),
        accentContainer: Color(hex: 0xDFF4EC),
        danger: Color(hex: 0xD93B49),
        warning: Color(hex: 0xD9820B)
    )

    static let forest = PopOutPalette(
        isDark: true,
        bg: Color(hex: 0x08120D),
        surface: Color(hex: 0x101F17),
        surfaceElevated: Color(hex: 0x172C21),
        border: Color(hex: 0x223D2F),
        textPrimary: Color(hex: 0xEEF7F1),
        textSecondary: Color(hex: 0x9BB8A6),
        textMuted: Color(hex: 0x658270),
        accent: Color(hex: 0x4ADE80),
        onAccent: Color(hex: 0x051A0D),
        accentContainer: Color(hex: 0x163824),
        danger: Color(hex: 0xF4606D),
        warning: Color(hex: 0xF5B041)
    )

    static let sakura = PopOutPalette(
        isDark: false,
        bg: Color(hex: 0xFDF6F8),
        surface: Color(hex: 0xFFFFFF),
        surfaceElevated: Color(hex: 0xF8EAEF),
        border: Color(hex: 0xEFD9E0),
        textPrimary: Color(hex: 0x24161B),
        textSecondary: Color(hex: 0x6D545E),
        textMuted: Color(hex: 0x9C838C),
        accent: Color(hex: 0xD9466E),
        onAccent: Color(hex: 0xFFFFFF),
        accentContainer: Color(hex: 0xFCE4EC),
        danger: Color(hex: 0xC93047),
        warning: Color(hex: 0xD97706)
    )

    static func resolve(_ mode: AppThemeMode, systemScheme: ColorScheme) -> PopOutPalette {
        switch mode {
        case .auto: return systemScheme == .dark ? obsidian : paper
        case .obsidian: return obsidian
        case .paper: return paper
        case .forest: return forest
        case .sakura: return sakura
        }
    }
}

private struct PopOutPaletteKey: EnvironmentKey {
    static let defaultValue: PopOutPalette = PopOutPalettes.obsidian
}

private struct PopOutLangKey: EnvironmentKey {
    static let defaultValue: Lang = .en
}

extension EnvironmentValues {
    var palette: PopOutPalette {
        get { self[PopOutPaletteKey.self] }
        set { self[PopOutPaletteKey.self] = newValue }
    }

    var appLang: Lang {
        get { self[PopOutLangKey.self] }
        set { self[PopOutLangKey.self] = newValue }
    }
}

func presetSymbolName(_ iconKey: String) -> String {
    switch iconKey.lowercased() {
    case "code": return "chevron.left.forwardslash.chevron.right"
    case "work": return "briefcase.fill"
    case "study": return "book.closed.fill"
    case "writing": return "pencil.line"
    default: return "bolt.fill"
    }
}
