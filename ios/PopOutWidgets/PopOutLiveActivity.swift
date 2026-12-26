import ActivityKit
import PopOutCore
import SwiftUI
import WidgetKit

private let focusGreen = Color(red: 0.133, green: 0.773, blue: 0.545)
private let breakAmber = Color(red: 0.96, green: 0.65, blue: 0.14)

/// The phase decision lives in PopOutCore (LiveActivityPhase), where swift test covers it.
private typealias Phase = LiveActivityPhase

extension LiveActivityPhase {
    init(_ context: ActivityViewContext<PopOutActivityAttributes>) {
        let state = context.state
        self = LiveActivityPhase.resolve(
            isDone: state.isDone,
            isOnBreak: state.isOnBreak,
            isStale: context.isStale,
            now: Date(),
            endDate: state.endDate,
            focusEndDate: state.focusEndDate
        )
    }

    var color: Color { self == .onBreak ? breakAmber : focusGreen }
}

extension LiveActivityCountdown {
    /// The big countdown: the focus time left. During a break it waits for the break to end.
    static func focusLeft(_ context: ActivityViewContext<PopOutActivityAttributes>, _ phase: LiveActivityPhase) -> ClosedRange<Date> {
        focusLeft(phase: phase, now: Date(), breakEnd: context.state.endDate, focusEnd: context.state.focusEndDate)
    }
}

/// "Break · 4:59". iOS draws the activity again only at the goal, so this line is still on
/// screen after the break if pop_OUT sleeps: its countdown then reads 0:00 while the big one
/// counts the focus down.
private func breakLine(_ state: PopOutActivityAttributes.ContentState) -> Text {
    let left = Text(timerInterval: LiveActivityCountdown.breakLeft(now: Date(), breakEnd: state.endDate), countsDown: true)
    return state.breakText.isEmpty ? left : Text("\(state.breakText) · \(left)")
}

struct PopOutLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: PopOutActivityAttributes.self) { context in
            // Lock Screen / Notification Center Banner
            let phase = Phase(context)
            let actions = LiveActivityAction.shown(in: phase, labels: context.state.buttonLabels)
            VStack(spacing: 10) {
                HStack(spacing: 14) {
                    PetAvatarBadge(petId: context.state.petId, celebrating: phase == .done, size: 48)

                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 6) {
                            Text(context.attributes.taskName)
                                .font(.system(size: 15, weight: .semibold))
                                .foregroundStyle(.white)
                                .lineLimit(2)
                            if context.state.shieldActive && phase == .focus {
                                Image(systemName: "shield.lefthalf.filled")
                                    .font(.system(size: 12, weight: .bold))
                                    .foregroundStyle(focusGreen)
                            }
                        }
                        subtitle(context, phase)
                            .font(.system(size: 12, weight: .medium))
                            .foregroundStyle(.white.opacity(0.68))
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                    }

                    Spacer()

                    TrailingStatus(context: context, phase: phase, fontSize: 22)
                        .multilineTextAlignment(.trailing)
                        .frame(minWidth: 62, alignment: .trailing)
                }

                FocusProgressBar(context: context, phase: phase)

                if !actions.isEmpty {
                    HStack(spacing: 8) {
                        ForEach(actions, id: \.self) { action in
                            ActionButton(action: action, state: context.state, wide: true)
                        }
                    }
                }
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
                    let actions = LiveActivityAction.shown(in: phase, labels: context.state.buttonLabels)
                    VStack(spacing: 8) {
                        FocusProgressBar(context: context, phase: phase)
                        HStack(spacing: 6) {
                            Image(systemName: bottomSymbol(context, phase))
                                .font(.system(size: 11, weight: .semibold))
                                .foregroundStyle(phase.color)
                            bottomText(context, phase)
                                .font(.system(size: 12, weight: .medium))
                                .foregroundStyle(.white.opacity(0.8))
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                            Spacer(minLength: 4)
                            ForEach(actions, id: \.self) { action in
                                ActionButton(action: action, state: context.state, wide: false)
                            }
                        }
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

    private func subtitle(_ context: ActivityViewContext<PopOutActivityAttributes>, _ phase: Phase) -> Text {
        let state = context.state
        switch phase {
        case .focus, .done: return Text([state.petName, state.presetName].filter { !$0.isEmpty }.joined(separator: " · "))
        case .onBreak: return breakLine(state)
        case .breakOver: return Text(state.breakOverText)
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

    private func bottomText(_ context: ActivityViewContext<PopOutActivityAttributes>, _ phase: Phase) -> Text {
        let state = context.state
        switch phase {
        case .focus: return Text(state.petName)
        case .onBreak: return breakLine(state)
        case .breakOver: return Text(state.breakOverText)
        case .done: return Text(state.doneText)
        }
    }
}

/// How much of the goal is done. iOS fills it from a time interval while focus counts, like the
/// countdown, so the app never wakes up to move it; during a break it stands still (and stays
/// there until the goal if the break runs out while pop_OUT sleeps; the countdown is exact).
private struct FocusProgressBar: View {
    let context: ActivityViewContext<PopOutActivityAttributes>
    let phase: Phase

    var body: some View {
        let state = context.state
        let goal = context.attributes.goalSec
        Group {
            switch phase {
            case .focus, .breakOver:
                ProgressView(
                    timerInterval: LiveActivityProgress.focusInterval(goalSec: goal, focusEnd: state.focusEndDate),
                    countsDown: false,
                    label: { EmptyView() },
                    currentValueLabel: { EmptyView() }
                )
            case .onBreak:
                ProgressView(value: LiveActivityProgress.fractionDone(goalSec: goal, breakEnd: state.endDate, focusEnd: state.focusEndDate))
            case .done:
                ProgressView(value: 1)
            }
        }
        .progressViewStyle(.linear)
        .tint(phase.color)
        // The countdown already says how far along the session is.
        .accessibilityHidden(true)
    }
}

/// Break, Resume or End. iOS runs the tap inside the app without opening it (see
/// LiveActivityIntents.swift); the activity then shows the new state.
private struct ActionButton: View {
    let action: LiveActivityAction
    let state: PopOutActivityAttributes.ContentState
    /// Shares the row's width on the Lock Screen; fits its label in the Dynamic Island.
    let wide: Bool

    var body: some View {
        switch action {
        case .takeBreak: Button(intent: TakeBreakIntent()) { label }.buttonStyle(.plain)
        case .resume: Button(intent: ResumeFocusIntent()) { label }.buttonStyle(.plain)
        case .end: Button(intent: EndSessionIntent()) { label }.buttonStyle(.plain)
        }
    }

    private var label: some View {
        Label(text, systemImage: symbol)
            .font(.system(size: wide ? 13 : 12, weight: .semibold))
            .lineLimit(1)
            .minimumScaleFactor(0.75)
            .foregroundStyle(action == .end ? Color.white : tint)
            .padding(.horizontal, wide ? 12 : 10)
            .frame(maxWidth: wide ? .infinity : nil, minHeight: wide ? 34 : 28)
            .background(Capsule().fill(action == .end ? Color.white.opacity(0.14) : tint.opacity(0.22)))
            .contentShape(Capsule())
    }

    /// Break and Resume take the color of what they lead to.
    private var tint: Color { action == .resume ? focusGreen : breakAmber }

    private var text: String {
        switch action {
        case .takeBreak: return state.breakButtonText
        case .resume: return state.resumeButtonText
        case .end: return state.endButtonText
        }
    }

    private var symbol: String {
        switch action {
        case .takeBreak: return "cup.and.saucer.fill"
        case .resume: return "play.fill"
        case .end: return "stop.fill"
        }
    }
}

/// The focus time left, or the "goal reached" mark once it is over.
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
        case .focus, .onBreak, .breakOver:
            Countdown(interval: LiveActivityCountdown.focusLeft(context, phase), fontSize: fontSize, color: phase.color)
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
        case .focus, .onBreak, .breakOver:
            Countdown(interval: LiveActivityCountdown.focusLeft(context, phase), fontSize: 12, color: phase.color)
        }
    }
}

private struct Countdown: View {
    let interval: ClosedRange<Date>
    let fontSize: CGFloat
    let color: Color

    var body: some View {
        // Drawn by iOS itself, so the app uses no CPU while it counts. Before the interval
        // starts (during a break) it stands still at its full length.
        Text(timerInterval: interval, countsDown: true)
            .font(.system(size: fontSize, weight: .bold))
            .monospacedDigit()
            .foregroundStyle(color)
            // A timer text takes all the width it is given, so without this it sits at the wrong
            // side of it; and an hour ("1:29:59") shrinks a little instead of being cut.
            .multilineTextAlignment(.trailing)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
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
