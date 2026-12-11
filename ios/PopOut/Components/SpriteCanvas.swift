import PopOutCore
import SwiftUI
import UIKit

final class SpriteSheetCache {
    static let shared = SpriteSheetCache()
    private var cache: [String: CGImage] = [:]

    func cgImage(for pet: PetDescriptor, customURL: URL?) -> CGImage? {
        if let existing = cache[pet.id] { return existing }
        let uiImage: UIImage?
        if pet.isBuiltIn {
            if let path = Bundle.main.path(forResource: "sprites", ofType: "png", inDirectory: "Pets/\(pet.id)") {
                uiImage = UIImage(contentsOfFile: path)
            } else if let path = Bundle.main.path(forResource: "\(pet.id)_sprites", ofType: "png") {
                uiImage = UIImage(contentsOfFile: path)
            } else {
                uiImage = nil
            }
        } else if let url = customURL {
            uiImage = UIImage(contentsOfFile: url.path)
        } else {
            uiImage = nil
        }
        guard let cg = uiImage?.cgImage else { return nil }
        cache[pet.id] = cg
        return cg
    }

    func croppedFrame(sheet: CGImage, col: Int, row: Int) -> CGImage? {
        let fw = sheet.width / 4
        let fh = sheet.height / 5
        guard fw > 0, fh > 0 else { return nil }
        let rect = CGRect(x: col * fw, y: row * fh, width: fw, height: fh)
        return sheet.cropping(to: rect)
    }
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
    var onPat: (() -> Void)? = nil

    @Environment(\.palette) private var palette
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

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
        TimelineView(.periodic(from: .now, by: reduceMotion ? 1.0 : frameInterval)) { context in
            let tick = reduceMotion ? 0 : Int(context.date.timeIntervalSinceReferenceDate / frameInterval)
            let col = ((tick % 4) + 4) % 4
            let activeRow = heartProgress < 0.85 ? Mood.happy.rawValue : mood.rawValue

            ZStack {
                // Ground contact shadow
                Ellipse()
                    .fill(palette.isDark ? Color.black.opacity(0.45) : Color.black.opacity(0.11))
                    .frame(width: size * 0.48 * (1 - patBounce * 0.18), height: size * 0.085)
                    .offset(y: size * 0.39)

                // Exact cropped 4x5 sprite frame
                if let sheet = SpriteSheetCache.shared.cgImage(for: pet, customURL: customURL),
                   let frame = SpriteSheetCache.shared.croppedFrame(sheet: sheet, col: col, row: activeRow) {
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
            .onTapGesture {
                guard let onPat else { return }
                triggerPatAnimation()
                onPat()
            }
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

/**
 * Crisp continuous-corner brand monogram app icon tile (zero emoji).
 */
struct AppIconTile: View {
    let bundleId: String
    var size: CGFloat = 40

    @Environment(\.palette) private var palette

    var body: some View {
        let cat = AppCatalog.find(bundleId)
        let bg = cat.map { Color(hex: $0.badgeColorHex) } ?? palette.surfaceElevated
        let text = cat?.monogram ?? String(AppCatalog.labelFor(bundleId).prefix(2)).uppercased()

        ZStack {
            RoundedRectangle(cornerRadius: size * 0.28, style: .continuous)
                .fill(bg)
            Text(text)
                .font(.system(size: size * 0.35, weight: .bold, design: .rounded))
                .foregroundStyle(.white)
                .lineLimit(1)
        }
        .frame(width: size, height: size)
    }
}
