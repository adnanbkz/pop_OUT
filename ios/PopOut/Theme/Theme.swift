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
    let onDanger: Color
    let warning: Color

    /// The hex values live in PopOutCore (PaletteSpec), where a test checks their contrast.
    init(_ spec: PaletteSpec) {
        isDark = spec.isDark
        bg = Color(hex: spec.bg)
        surface = Color(hex: spec.surface)
        surfaceElevated = Color(hex: spec.surfaceElevated)
        border = Color(hex: spec.border)
        textPrimary = Color(hex: spec.textPrimary)
        textSecondary = Color(hex: spec.textSecondary)
        textMuted = Color(hex: spec.textMuted)
        accent = Color(hex: spec.accent)
        onAccent = Color(hex: spec.onAccent)
        accentContainer = Color(hex: spec.accentContainer)
        danger = Color(hex: spec.danger)
        onDanger = Color(hex: spec.onDanger)
        warning = Color(hex: spec.warning)
    }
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
    static let obsidian = PopOutPalette(.obsidian)
    static let paper = PopOutPalette(.paper)
    static let forest = PopOutPalette(.forest)
    static let sakura = PopOutPalette(.sakura)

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

/// The icons a new profile can use.
let presetIconKeys = ["code", "work", "study", "writing", "bolt"]

/// What VoiceOver says for a profile icon: the built-in profile it stands for, or "Energy".
/// The symbols' own names are English-only and read like "chevron left forward slash...".
func presetIconLabelKey(_ iconKey: String) -> String {
    switch iconKey.lowercased() {
    case "code", "work", "study", "writing": return "preset_\(iconKey.lowercased())"
    default: return "preset_icon_bolt"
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
