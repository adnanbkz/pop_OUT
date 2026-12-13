import XCTest
@testable import PopOutCore

/// Small text (11-14 pt) needs a contrast of at least 4.5:1 to be readable (WCAG AA).
final class PaletteContrastTests: XCTestCase {
    private let aa = 4.5

    func testContrastMatchesKnownValues() {
        XCTAssertEqual(PaletteSpec.contrast(0x000000, 0xFFFFFF), 21, accuracy: 0.01)
        XCTAssertEqual(PaletteSpec.contrast(0x777777, 0x777777), 1, accuracy: 0.001)
        // The old Paper muted gray on white, which the review measured at 3.29.
        XCTAssertEqual(PaletteSpec.contrast(0x8A8E96, 0xFFFFFF), 3.29, accuracy: 0.01)
    }

    func testPaletteContrastMeetsAA() {
        let names = ["obsidian", "paper", "forest", "sakura"]
        for (name, p) in zip(names, PaletteSpec.all) {
            let backgrounds = ["bg": p.bg, "surface": p.surface, "surfaceElevated": p.surfaceElevated]
            let texts = [
                "textPrimary": p.textPrimary, "textSecondary": p.textSecondary, "textMuted": p.textMuted,
                "warning": p.warning, "danger": p.danger, "accent": p.accent
            ]
            for (textName, text) in texts {
                for (bgName, bg) in backgrounds {
                    XCTAssertGreaterThanOrEqual(
                        PaletteSpec.contrast(text, bg), aa, "\(name): \(textName) on \(bgName)"
                    )
                }
            }
            // Chips ("Shield On", "On") and filled buttons.
            XCTAssertGreaterThanOrEqual(PaletteSpec.contrast(p.accent, p.accentContainer), aa, "\(name): accent chip")
            XCTAssertGreaterThanOrEqual(PaletteSpec.contrast(p.textPrimary, p.accentContainer), aa, "\(name): selected card")
            // Small text on a selected card (the pet's tagline, a profile's shield mode).
            // textMuted is never used there: it measures 3.86 in Obsidian and 4.04 in Forest.
            XCTAssertGreaterThanOrEqual(PaletteSpec.contrast(p.textSecondary, p.accentContainer), aa, "\(name): selected card detail")
            XCTAssertGreaterThanOrEqual(PaletteSpec.contrast(p.onAccent, p.accent), aa, "\(name): accent button")
            XCTAssertGreaterThanOrEqual(PaletteSpec.contrast(p.onDanger, p.danger), aa, "\(name): End Session button")
        }
    }

    func testAutoFollowsTheSystemAppearance() {
        XCTAssertEqual(PaletteSpec.resolve(.auto, systemIsDark: true), .obsidian)
        XCTAssertEqual(PaletteSpec.resolve(.auto, systemIsDark: false), .paper)
        XCTAssertEqual(PaletteSpec.resolve(.sakura, systemIsDark: true), .sakura)
    }
}
