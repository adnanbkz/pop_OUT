import SwiftUI

/// The app's type sizes, made to follow the iPhone's text size (Settings > Display & Brightness
/// > Text Size, and Larger Accessibility Sizes).
///
/// The design uses exact point sizes. Each one grows like the system text style of about the
/// same size, so a 13 pt label grows like Footnote and a 26 pt title like Title.
enum FontScale {
    /// The text style whose growth a size follows (based on the styles' default sizes:
    /// Caption 2 11, Caption 12, Footnote 13, Subheadline 15, Callout 16, Body 17, Title 3 20,
    /// Title 2 22, Title 28, Large Title 34).
    static func textStyle(for size: CGFloat) -> Font.TextStyle {
        switch size {
        case ..<11.5: return .caption2
        case ..<12.5: return .caption
        case ..<14: return .footnote
        case ..<15.5: return .subheadline
        case ..<16.5: return .callout
        case ..<18.5: return .body
        case ..<21: return .title3
        case ..<25: return .title2
        case ..<31: return .title
        default: return .largeTitle
        }
    }
}

private struct ScaledFont: ViewModifier {
    @ScaledMetric private var size: CGFloat
    private let weight: Font.Weight
    private let design: Font.Design

    init(size: CGFloat, weight: Font.Weight, design: Font.Design) {
        _size = ScaledMetric(wrappedValue: size, relativeTo: FontScale.textStyle(for: size))
        self.weight = weight
        self.design = design
    }

    func body(content: Content) -> some View {
        content.font(.system(size: size, weight: weight, design: design))
    }
}

extension View {
    /// A system font of `size` points at the default text size, growing with Dynamic Type.
    func scaledFont(_ size: CGFloat, weight: Font.Weight = .regular, design: Font.Design = .default) -> some View {
        modifier(ScaledFont(size: size, weight: weight, design: design))
    }
}
