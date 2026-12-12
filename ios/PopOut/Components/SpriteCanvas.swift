import ImageIO
import PopOutCore
import SwiftUI
import UIKit

/// Decoded pet frames, kept small and few.
///
/// A sheet is decoded once with ImageIO (never larger than 1024 × 1280, never scaled up) and cut
/// into its 20 frames. Only the last few animated pets stay in memory; pets that just sit in a
/// grid get a small still picture of one frame instead. Everything is dropped on a memory warning.
final class SpriteSheetCache {
    static let shared = SpriteSheetCache()

    /// The 20 frames of a sheet, row by row (one row per mood, 4 frames each).
    final class FrameSet {
        let frames: [CGImage]
        init(frames: [CGImage]) { self.frames = frames }

        func frame(col: Int, row: Int) -> CGImage? {
            let i = row * SpriteSheetSpec.columns + col
            return frames.indices.contains(i) ? frames[i] : nil
        }
    }

    /// Longest side a sheet may have in memory: the built-in pets' size.
    static let maxSheetPixels = max(SpriteSheetSpec.maxWidth, SpriteSheetSpec.maxHeight)

    private let animated = NSCache<NSString, FrameSet>()
    private let stills = NSCache<NSString, CGImage>()
    private let notificationCenter: NotificationCenter
    private var memoryWarning: NSObjectProtocol?

    init(notificationCenter: NotificationCenter = .default) {
        self.notificationCenter = notificationCenter
        // The pet on screen and the one just left; a third for the Pets tab's big preview.
        animated.countLimit = 3
        stills.countLimit = 30
        memoryWarning = notificationCenter.addObserver(
            forName: UIApplication.didReceiveMemoryWarningNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.removeAll()
        }
    }

    deinit {
        if let memoryWarning { notificationCenter.removeObserver(memoryWarning) }
    }

    /// Whether a pet's frames are decoded right now.
    func hasFrames(petId: String) -> Bool {
        animated.object(forKey: petId as NSString) != nil
    }

    func removeAll() {
        animated.removeAllObjects()
        stills.removeAllObjects()
    }

    /// Forgets a pet (after it was deleted).
    func evict(petId: String) {
        animated.removeObject(forKey: petId as NSString)
        // Stills are keyed by pet, row and size; a deleted pet's few stills just age out,
        // except that a new pet never reuses the id, so drop them all to be tidy.
        stills.removeAllObjects()
    }

    func frames(for pet: PetDescriptor, customURL: URL?) -> FrameSet? {
        let key = pet.id as NSString
        if let cached = animated.object(forKey: key) { return cached }
        guard let url = Self.sheetURL(for: pet, customURL: customURL),
              let sheet = Self.decode(url, maxPixels: Self.maxSheetPixels) else { return nil }
        let set = FrameSet(frames: Self.slice(sheet))
        animated.setObject(set, forKey: key)
        return set
    }

    /// One frame as its own small picture, `pixels` wide, for a pet that doesn't move.
    func still(for pet: PetDescriptor, customURL: URL?, row: Int, pixels: Int) -> CGImage? {
        let key = "\(pet.id)|\(row)|\(pixels)" as NSString
        if let cached = stills.object(forKey: key) { return cached }
        // An animated pet's frames are already decoded: copy from them.
        let source: CGImage?
        if let set = animated.object(forKey: pet.id as NSString) {
            source = set.frame(col: 0, row: row)
        } else if let url = Self.sheetURL(for: pet, customURL: customURL),
                  // Decoded at about the size needed, then let go once the frame is copied.
                  let sheet = Self.decode(url, maxPixels: max(64, pixels) * SpriteSheetSpec.rows) {
            source = Self.slice(sheet)[safe: row * SpriteSheetSpec.columns]
        } else {
            source = nil
        }
        guard let source, let still = Self.copy(source, maxPixels: pixels) else { return nil }
        stills.setObject(still, forKey: key)
        return still
    }

    static func sheetURL(for pet: PetDescriptor, customURL: URL?) -> URL? {
        if pet.isBuiltIn {
            return Bundle.main.url(forResource: "sprites", withExtension: "png", subdirectory: "Pets/\(pet.id)")
                ?? Bundle.main.url(forResource: "\(pet.id)_sprites", withExtension: "png")
        }
        return customURL
    }

    /// Decodes a picture with its longest side at most `maxPixels` (never scaled up).
    static func decode(_ url: URL, maxPixels: Int) -> CGImage? {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary) else {
            return nil
        }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixels
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    }

    /// Cuts a 4 × 5 sheet into its 20 frames (they share the sheet's pixels).
    static func slice(_ sheet: CGImage) -> [CGImage] {
        let fw = sheet.width / SpriteSheetSpec.columns
        let fh = sheet.height / SpriteSheetSpec.rows
        guard fw > 0, fh > 0 else { return [] }
        var frames: [CGImage] = []
        for row in 0..<SpriteSheetSpec.rows {
            for col in 0..<SpriteSheetSpec.columns {
                if let f = sheet.cropping(to: CGRect(x: col * fw, y: row * fh, width: fw, height: fh)) {
                    frames.append(f)
                }
            }
        }
        return frames
    }

    /// A frame copied into its own small bitmap, so the whole sheet behind it can be freed.
    static func copy(_ frame: CGImage, maxPixels: Int) -> CGImage? {
        let scale = min(1, Double(maxPixels) / Double(max(frame.width, frame.height)))
        let w = max(1, Int(Double(frame.width) * scale))
        let h = max(1, Int(Double(frame.height) * scale))
        guard let ctx = CGContext(
            data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ) else { return nil }
        ctx.interpolationQuality = .high
        ctx.draw(frame, in: CGRect(x: 0, y: 0, width: w, height: h))
        return ctx.makeImage()
    }
}

private extension Array {
    subscript(safe i: Int) -> Element? { indices.contains(i) ? self[i] : nil }
}

/**
 * Lightweight 4x5 pixel sprite animator capped at <= 10 FPS with spring tap-to-pat bounce,
 * draggable playful stage movement, rising crisp vector hearts, and Reduce Motion support.
 */
struct PetSpriteView: View {
    let pet: PetDescriptor
    let customURL: URL?
    let mood: Mood
    var size: CGFloat = 120
    var draggable: Bool = false
    /// False for pets that only sit in a list: they show one small still frame and run no timer.
    var animated: Bool = true
    var onPat: (() -> Void)? = nil

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.displayScale) private var displayScale

    @State private var patBounce: CGFloat = 0
    @State private var heartProgress: Double = 1.0
    @State private var dragOffset: CGSize = .zero

    private var frameInterval: TimeInterval {
        switch mood {
        case .celebrate: return 0.11
        case .happy: return 0.13
        case .alert, .annoyed: return 0.14
        case .idle: return 0.17
        }
    }

    var body: some View {
        Group {
            // The frame timer only runs for a moving pet. With Reduce Motion, or in a list, the
            // pet shows its first frame and redraws only when something changes (a pat, a mood).
            if animated && !reduceMotion {
                TimelineView(.periodic(from: .now, by: frameInterval)) { context in
                    let tick = Int(context.date.timeIntervalSinceReferenceDate / frameInterval)
                    stage(col: ((tick % 4) + 4) % 4)
                }
            } else {
                stage(col: 0)
            }
        }
        .modifier(PatAccessibility(
            label: onPat == nil ? nil : I18n.t(lang, "a11y_pat_pet").replacingOccurrences(of: "{name}", with: pet.name),
            pat: pat
        ))
    }

    private func pat() {
        guard let onPat else { return }
        triggerPatAnimation()
        onPat()
    }

    /// The pet's picture for this frame: from the decoded frames when animated, else a small still.
    private func frameImage(col: Int, row: Int) -> CGImage? {
        if animated {
            return SpriteSheetCache.shared.frames(for: pet, customURL: customURL)?.frame(col: col, row: row)
        }
        let pixels = Int((size * 0.9 * displayScale).rounded(.up))
        return SpriteSheetCache.shared.still(for: pet, customURL: customURL, row: row, pixels: pixels)
    }

    private func stage(col: Int) -> some View {
        let activeRow = heartProgress < 0.85 ? Mood.happy.rawValue : mood.rawValue
        return ZStack {
            // Ground contact shadow
            Ellipse()
                .fill(palette.isDark ? Color.black.opacity(0.45) : Color.black.opacity(0.11))
                .frame(width: size * 0.48 * (1 - patBounce * 0.18), height: size * 0.085)
                .offset(y: size * 0.39)

            // Exact cropped 4x5 sprite frame
            if let frame = frameImage(col: col, row: activeRow) {
                Image(decorative: frame, scale: 1.0)
                    .interpolation(pet.pixelated ? .none : .high)
                    .resizable()
                    .scaledToFit()
                    .frame(width: size * 0.9, height: size * 0.9)
                    .offset(y: -patBounce * size * 0.09)
                    .scaleEffect(x: 1 + patBounce * 0.04, y: 1 - patBounce * 0.03)
            } else {
                Image(systemName: "pawprint.fill")
                    .font(.system(size: size * 0.36, weight: .semibold))
                    .foregroundStyle(palette.accent)
            }

            // Rising vector hearts on pat (no emojis!)
            if heartProgress < 0.98 {
                let opacity = max(0, 1.0 - heartProgress)
                Image(systemName: "heart.fill")
                    .font(.system(size: size * 0.13, weight: .bold))
                    .foregroundStyle(Color(hex: 0xF43F5E).opacity(opacity))
                    .offset(x: -size * 0.24, y: -size * (0.14 + heartProgress * 0.26))
                Image(systemName: "heart.fill")
                    .font(.system(size: size * 0.10, weight: .bold))
                    .foregroundStyle(Color(hex: 0xF43F5E).opacity(opacity))
                    .offset(x: size * 0.23, y: -size * (0.20 + heartProgress * 0.28))
            }
        }
        .frame(width: size, height: size)
        .offset(dragOffset)
        .contentShape(Rectangle())
        .onTapGesture { pat() }
        .gesture(
            DragGesture(minimumDistance: 6)
                .onChanged { value in
                    guard draggable else { return }
                    let limit: CGFloat = 54
                    dragOffset = CGSize(
                        width: max(-limit, min(limit, value.translation.width)),
                        height: max(-24, min(24, value.translation.height))
                    )
                }
                .onEnded { _ in
                    guard draggable else { return }
                    withAnimation(reduceMotion ? .easeOut(duration: 0.15) : .spring(response: 0.38, dampingFraction: 0.72)) {
                        dragOffset = .zero
                    }
                }
        )
    }

    private func triggerPatAnimation() {
        if !reduceMotion {
            withAnimation(.spring(response: 0.22, dampingFraction: 0.52)) {
                patBounce = 1.0
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.18) {
                withAnimation(.spring(response: 0.32, dampingFraction: 0.85)) {
                    patBounce = 0.0
                }
            }
        }
        heartProgress = 0.0
        withAnimation(.easeOut(duration: 0.68)) {
            heartProgress = 1.0
        }
    }
}

/// A pet that can be patted is a button for VoiceOver ("Pat Pip"); one that can't is hidden,
/// since the text next to it already names it.
private struct PatAccessibility: ViewModifier {
    let label: String?
    let pat: () -> Void

    func body(content: Content) -> some View {
        if let label {
            content
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(label)
                .accessibilityAddTraits(.isButton)
                .accessibilityAction { pat() }
        } else {
            content.accessibilityHidden(true)
        }
    }
}

/**
 * 60-tick horological chronometer dial with swept progress arc.
 */
struct ChronometerRing<Content: View>: View {
    let progress: Double
    var size: CGFloat = 252
    var accentColor: Color
    @ViewBuilder let content: () -> Content

    @Environment(\.palette) private var palette

    var body: some View {
        let clamped = max(0, min(1, progress))
        ZStack {
            Canvas { ctx, sz in
                let center = CGPoint(x: sz.width / 2, y: sz.height / 2)
                let outerR = min(sz.width, sz.height) / 2 - 4

                // 60 horological radial ticks
                for i in 0..<60 {
                    let angle = (Double(i) * 6.0 - 90.0) * .pi / 180.0
                    let isMajor = i % 5 == 0
                    let tickLen: CGFloat = isMajor ? 10 : 5
                    let innerR = outerR - tickLen
                    let tickFrac = Double(i) / 60.0
                    let active = tickFrac <= clamped && clamped > 0

                    var path = Path()
                    path.move(to: CGPoint(x: center.x + innerR * cos(angle), y: center.y + innerR * sin(angle)))
                    path.addLine(to: CGPoint(x: center.x + outerR * cos(angle), y: center.y + outerR * sin(angle)))

                    let color: Color
                    if active {
                        color = accentColor.opacity(isMajor ? 0.95 : 0.55)
                    } else {
                        color = palette.border.opacity(isMajor ? 0.9 : 0.45)
                    }
                    ctx.stroke(
                        path,
                        with: .color(color),
                        style: StrokeStyle(lineWidth: isMajor ? 2.0 : 1.2, lineCap: .round)
                    )
                }

                // Swept track & active arc
                let arcR = outerR - 17
                let arcRect = CGRect(x: center.x - arcR, y: center.y - arcR, width: arcR * 2, height: arcR * 2)
                let track = Path(ellipseIn: arcRect)
                ctx.stroke(track, with: .color(palette.border.opacity(0.45)), style: StrokeStyle(lineWidth: 6.5, lineCap: .round))

                if clamped > 0.002 {
                    var activeArc = Path()
                    activeArc.addArc(
                        center: center,
                        radius: arcR,
                        startAngle: .degrees(-90),
                        endAngle: .degrees(-90 + 360 * clamped),
                        clockwise: false
                    )
                    ctx.stroke(activeArc, with: .color(accentColor), style: StrokeStyle(lineWidth: 6.5, lineCap: .round))
                }
            }
            content()
        }
        .frame(width: size, height: size)
    }
}
