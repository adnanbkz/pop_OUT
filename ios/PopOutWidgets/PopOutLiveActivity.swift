import ActivityKit
import SwiftUI
import WidgetKit

private let focusGreen = Color(red: 0.133, green: 0.773, blue: 0.545)
private let breakAmber = Color(red: 0.96, green: 0.65, blue: 0.14)

/// What the activity shows. iOS redraws it when it goes stale (at the end of the countdown), so a
/// session or break that ends while the app is in the background never sits at 0:00.
private enum Phase {
    case focus
    case onBreak
    case breakOver
    case done

    init(_ context: ActivityViewContext<PopOutActivityAttributes>) {
        let state = context.state
        let now = Date()
        if state.isDone {
            self = .done
        } else if state.isOnBreak {
            if !context.isStale && now < state.endDate {
                self = .onBreak
            } else {
                self = now < state.focusEndDate ? .breakOver : .done
            }
        } else {
            self = (context.isStale || now >= state.endDate) ? .done : .focus
        }
    }

    var color: Color { self == .onBreak ? breakAmber : focusGreen }
}

struct PopOutLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: PopOutActivityAttributes.self) { context in
            // Lock Screen / Notification Center Banner
            let phase = Phase(context)
            HStack(spacing: 14) {
                PetAvatarBadge(petId: context.state.petId, celebrating: phase == .done, size: 48)

                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Text(context.attributes.taskName)
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(.white)
                            .lineLimit(1)
                        if context.state.shieldActive && phase == .focus {
                            Image(systemName: "shield.lefthalf.filled")
                                .font(.system(size: 12, weight: .bold))
                                .foregroundStyle(focusGreen)
                        }
                    }
                    Text(subtitle(context, phase))
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(.white.opacity(0.68))
                        .lineLimit(1)
                }

                Spacer()

                TrailingStatus(context: context, phase: phase, fontSize: 22)
                    .multilineTextAlignment(.trailing)
                    .frame(minWidth: 62, alignment: .trailing)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .activityBackgroundTint(Color(red: 0.04, green: 0.055, blue: 0.08))
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            let phase = Phase(context)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    PetAvatarBadge(petId: context.state.petId, celebrating: phase == .done, size: 42)
                        .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    TrailingStatus(context: context, phase: phase, fontSize: 20)
                        .frame(minWidth: 64, alignment: .trailing)
                        .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(context.attributes.taskName)
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(.white)
                            .lineLimit(1)
                        Text(context.state.presetName)
                            .font(.system(size: 11, weight: .medium))
                            .foregroundStyle(.white.opacity(0.65))
                            .lineLimit(1)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack(spacing: 6) {
                        Image(systemName: bottomSymbol(context, phase))
                            .font(.system(size: 11, weight: .semibold))
                            .foregroundStyle(phase.color)
                        Text(bottomText(context, phase))
                            .font(.system(size: 12, weight: .medium))
                            .foregroundStyle(.white.opacity(0.8))
                            .lineLimit(1)
                        Spacer()
                    }
                    .padding(.horizontal, 8)
                    .padding(.top, 2)
                }
            } compactLeading: {
                PetAvatarBadge(petId: context.state.petId, celebrating: phase == .done, size: 22)
            } compactTrailing: {
                CompactStatus(context: context, phase: phase)
                    .frame(width: 44, alignment: .trailing)
            } minimal: {
                PetAvatarBadge(petId: context.state.petId, celebrating: phase == .done, size: 22)
            }
            .widgetURL(URL(string: "popout://focus"))
            .keylineTint(phase.color)
        }
    }

    private func subtitle(_ context: ActivityViewContext<PopOutActivityAttributes>, _ phase: Phase) -> String {
        let state = context.state
        switch phase {
        case .focus, .done: return [state.petName, state.presetName].filter { !$0.isEmpty }.joined(separator: " · ")
        case .onBreak: return [state.breakText, state.petName].filter { !$0.isEmpty }.joined(separator: " · ")
        case .breakOver: return state.breakOverText
        }
    }

    private func bottomSymbol(_ context: ActivityViewContext<PopOutActivityAttributes>, _ phase: Phase) -> String {
        switch phase {
        case .focus: return context.state.shieldActive ? "shield.lefthalf.filled" : "pawprint.fill"
        case .onBreak: return "cup.and.saucer.fill"
        case .breakOver: return "play.fill"
        case .done: return "checkmark.seal.fill"
        }
    }

    private func bottomText(_ context: ActivityViewContext<PopOutActivityAttributes>, _ phase: Phase) -> String {
        let state = context.state
        switch phase {
        case .focus: return state.petName
        case .onBreak: return state.breakText
        case .breakOver: return state.breakOverText
        case .done: return state.doneText
        }
    }
}

/// The countdown, or the "goal reached" mark once it is over.
private struct TrailingStatus: View {
    let context: ActivityViewContext<PopOutActivityAttributes>
    let phase: Phase
    let fontSize: CGFloat

    var body: some View {
        switch phase {
        case .done:
            VStack(alignment: .trailing, spacing: 1) {
                Image(systemName: "checkmark.seal.fill")
                    .font(.system(size: fontSize * 0.8, weight: .bold))
                Text(context.state.doneText)
                    .font(.system(size: 11, weight: .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            .foregroundStyle(focusGreen)
        case .breakOver:
            // The break ended while the app was away: count down the rest of the focus block.
            Countdown(end: context.state.focusEndDate, fontSize: fontSize, color: focusGreen)
        case .focus, .onBreak:
            Countdown(end: context.state.endDate, fontSize: fontSize, color: phase.color)
        }
    }
}

private struct CompactStatus: View {
    let context: ActivityViewContext<PopOutActivityAttributes>
    let phase: Phase

    var body: some View {
        switch phase {
        case .done:
            Image(systemName: "checkmark.seal.fill")
                .font(.system(size: 13, weight: .bold))
                .foregroundStyle(focusGreen)
        case .breakOver:
            Countdown(end: context.state.focusEndDate, fontSize: 12, color: focusGreen)
        case .focus, .onBreak:
            Countdown(end: context.state.endDate, fontSize: 12, color: phase.color)
        }
    }
}

private struct Countdown: View {
    let end: Date
    let fontSize: CGFloat
    let color: Color

    var body: some View {
        // Drawn by iOS itself, so the app uses no CPU while it counts.
        Text(timerInterval: Date()...max(Date(), end), countsDown: true)
            .font(.system(size: fontSize, weight: .bold))
            .monospacedDigit()
            .foregroundStyle(color)
    }
}

private struct PetAvatarBadge: View {
    let petId: String
    var celebrating: Bool = false
    let size: CGFloat

    private static let builtInIds: Set<String> = ["pip", "miso", "ollie", "boba", "kero", "bitty", "byte", "nori", "kuma", "axo"]
    private static let pixelIds: Set<String> = ["bitty", "byte", "nori"]

    var body: some View {
        // Imported pets only exist inside the app, so they get a neutral paw instead of Pip.
        if Self.builtInIds.contains(petId),
           let path = Bundle.main.path(forResource: celebrating ? "celebrate" : "avatar", ofType: "png", inDirectory: "Pets/\(petId)")
            ?? Bundle.main.path(forResource: "avatar", ofType: "png", inDirectory: "Pets/\(petId)"),
           let uiImage = UIImage(contentsOfFile: path) {
            Image(uiImage: uiImage)
                .interpolation(Self.pixelIds.contains(petId) ? .none : .high)
                .resizable()
                .scaledToFit()
                .frame(width: size, height: size)
        } else {
            Image(systemName: "pawprint.fill")
                .font(.system(size: size * 0.55, weight: .semibold))
                .foregroundStyle(focusGreen)
                .frame(width: size, height: size)
        }
    }
}
