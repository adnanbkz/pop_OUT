import PopOutCore
import SwiftUI

struct FocusView: View {
    let runtime: AppRuntime
    @Binding var showPermissionsSheet: Bool

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var taskInput: String = ""
    /// Bumped once when the pet's message expires, so the bubble hides even if nothing else redraws.
    @State private var noticeExpiryTick = 0
    /// Starts at the length of the last session.
    @State private var selectedMinutes: Int
    @State private var showCustomDuration = false
    @State private var patCount: Int = 0
    @State private var greetingText: String?

    init(runtime: AppRuntime, showPermissionsSheet: Binding<Bool>) {
        self.runtime = runtime
        _showPermissionsSheet = showPermissionsSheet
        _selectedMinutes = State(initialValue: runtime.settings.lastDurationMin)
    }

    private var capabilitiesReady: Bool { runtime.isSetupReady }

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                // Header row: Brand wordmark + Setup/Ready status pill
                HStack {
                    HStack(spacing: 8) {
                        Circle()
                            .fill(palette.accent)
                            .frame(width: 10, height: 10)
                        Text(I18n.t(lang, "app_name"))
                            .scaledFont(24, weight: .bold)
                            .foregroundStyle(palette.textPrimary)
                    }
                    Spacer()
                    Button {
                        showPermissionsSheet = true
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: capabilitiesReady ? "checkmark.circle.fill" : "slider.horizontal.3")
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(capabilitiesReady ? palette.accent : palette.warning)
                            Text(I18n.t(lang, capabilitiesReady ? "perm_ready" : "perm_setup"))
                                .scaledFont(12, weight: .semibold)
                                .foregroundStyle(capabilitiesReady ? palette.accent : palette.textPrimary)
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background(
                            Capsule()
                                .fill(capabilitiesReady ? palette.accentContainer : palette.surfaceElevated)
                        )
                        .overlay(
                            Capsule()
                                .strokeBorder(
                                    (capabilitiesReady ? palette.accent : palette.warning).opacity(0.45),
                                    lineWidth: 1
                                )
                        )
                    }
                    .buttonStyle(.plain)
                    .frame(minHeight: 40)
                }

                if runtime.sessionInfo.active {
                    runningSection
                } else if runtime.sessionInfo.completed, let summary = runtime.sessionInfo.completedSummary {
                    completedSection(summary: summary)
                } else {
                    idleSection
                }
            }
            .padding(.horizontal, 20)
            .padding(.top, 4)
            .padding(.bottom, 16)
        }
        .background(palette.bg.ignoresSafeArea())
        .scrollDismissesKeyboard(.interactively)
    }

    // MARK: - Idle Sanctuary State
    @ViewBuilder
    private var idleSection: some View {
        // Pet Sanctuary Hero Card (compact so Start CTA sits cleanly above iOS Tab Bar without scrolling)
        VStack(spacing: 4) {
            HStack {
                Text(runtime.activePet.name)
                    .scaledFont(12, weight: .semibold)
                    .foregroundStyle(palette.textPrimary)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 4)
                    .background(Capsule().fill(palette.surfaceElevated))
                Spacer()
                if runtime.settings.liveActivityEnabled {
                    HStack(spacing: 5) {
                        Image(systemName: "waveform.path.ecg")
                            .font(.system(size: 11, weight: .semibold))
                            .foregroundStyle(palette.accent)
                        Text(I18n.t(lang, "perm_live_activity"))
                            .scaledFont(11, weight: .medium)
                            .foregroundStyle(palette.textSecondary)
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 4)
                    .background(Capsule().fill(palette.surfaceElevated))
                }
            }

            PetSpriteView(
                pet: runtime.activePet,
                customURL: runtime.customSpriteURL(for: runtime.activePet),
                mood: .idle,
                size: 96,
                draggable: runtime.settings.floatingPetEnabled
            ) {
                runtime.triggerSelectionHaptic()
                patCount += 1
                let line = CompanionBrain.react(
                    lang: lang,
                    kind: .pat,
                    task: taskInput,
                    pet: runtime.activePet.name,
                    variantSeed: patCount
                )
                greetingText = line.body
            }

            Text(greetingText ?? I18n.t(lang, "focus_pat_hint"))
                .scaledFont(11, weight: .medium)
                .foregroundStyle(greetingText != nil ? palette.accent : palette.textMuted)
                // The whole sentence, on as many lines as it needs.
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity)
        .background(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .fill(palette.surface)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .strokeBorder(palette.border, lineWidth: 1)
        )

        // 3-KPI Momentum Strip (Tabular numerals)
        let insights = runtime.insights
        HStack(spacing: 8) {
            MomentumCard(
                label: I18n.t(lang, "focus_today"),
                value: FocusEngine.formatCompactMinutes(insights.todayFocusedSec, lang: lang)
            )
            MomentumCard(
                label: I18n.t(lang, "focus_streak"),
                value: "\(insights.streakDays)\(I18n.t(lang, "focus_days"))"
            )
            MomentumCard(
                label: I18n.t(lang, "focus_sessions"),
                value: "\(insights.todaySessions)"
            )
        }

        // Task Input (12pt continuous corners)
        TextField(
            "",
            text: $taskInput,
            prompt: Text(I18n.t(lang, "focus_task_placeholder")).foregroundStyle(palette.textMuted)
        )
        .scaledFont(14, weight: .medium)
        .foregroundStyle(palette.textPrimary)
        .padding(.horizontal, 14)
        .frame(minHeight: 44)
        .background(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .fill(palette.surface)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .strokeBorder(palette.border, lineWidth: 1)
        )

        // 2-Column Visual Profile Bento Grid
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
            ForEach(runtime.presets) { preset in
                PresetBentoCard(
                    preset: preset,
                    title: runtime.localizedPresetTitle(preset),
                    selected: preset.id == runtime.activePreset.id
                ) {
                    runtime.triggerSelectionHaptic()
                    runtime.selectPreset(preset.id)
                }
            }
        }

        // Duration Selector Pills, plus "Custom" for any length from 5 to 180 minutes
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(FocusDuration.presets, id: \.self) { mins in
                    durationPill(
                        text: "\(mins) \(I18n.t(lang, "focus_minutes"))",
                        active: selectedMinutes == mins
                    ) {
                        selectedMinutes = mins
                    }
                }
                // Shows the chosen length once it isn't one of the quick picks.
                let isCustom = !FocusDuration.isPreset(selectedMinutes)
                durationPill(
                    text: isCustom ? "\(selectedMinutes) \(I18n.t(lang, "focus_minutes"))" : I18n.t(lang, "focus_custom"),
                    active: isCustom,
                    symbol: "slider.horizontal.3"
                ) {
                    showCustomDuration = true
                }
            }
        }
        .sheet(isPresented: $showCustomDuration) {
            CustomDurationSheet(minutes: $selectedMinutes)
                .presentationDetents([.medium])
                .presentationDragIndicator(.visible)
        }

        // Primary Full-Width Pill CTA (locked single theme accent, >= 52pt, visible above TabBar!)
        Button {
            runtime.startFocusSession(task: taskInput, durationMin: selectedMinutes)
        } label: {
            HStack(spacing: 8) {
                Image(systemName: "play.fill")
                    .font(.system(size: 15, weight: .bold))
                Text(I18n.t(lang, "focus_start"))
                    .scaledFont(16, weight: .semibold)
            }
            .foregroundStyle(palette.onAccent)
            .frame(maxWidth: .infinity)
            .frame(minHeight: 52)
            .background(Capsule().fill(palette.accent))
        }
        .buttonStyle(.plain)
    }

    private func durationPill(text: String, active: Bool, symbol: String? = nil, action: @escaping () -> Void) -> some View {
        Button {
            runtime.triggerSelectionHaptic()
            action()
        } label: {
            HStack(spacing: 5) {
                if let symbol {
                    Image(systemName: symbol)
                        .font(.system(size: 11, weight: .semibold))
                }
                Text(text)
                    .scaledFont(13, weight: .semibold)
                    .monospacedDigit()
            }
            .foregroundStyle(active ? palette.onAccent : palette.textPrimary)
            .padding(.horizontal, 16)
            .frame(minHeight: 38)
            .background(Capsule().fill(active ? palette.accent : palette.surface))
            .overlay(Capsule().strokeBorder(active ? palette.accent : palette.border, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(active ? .isSelected : [])
    }

    // MARK: - Active Running Chronometer State
    @ViewBuilder
    private var runningSection: some View {
        // Reads only SessionInfo: the per-second numbers are in RunningClock, so a tick redraws
        // the clock and nothing else.
        let session = runtime.sessionInfo
        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
        let onBreak = session.breakUntilMs > nowMs
        // The running session's own profile, even if another one is selected in Profiles.
        let preset = runtime.sessionPreset
        // Shields are lifted during a break, so the chip only speaks for focus time.
        let shieldStatus: ShieldStatus = onBreak ? .off : runtime.shieldStatus
        let _ = noticeExpiryTick
        // The pet says its milestone line for a few seconds, then relaxes.
        let spokenNotice = onBreak ? nil : CompanionPresence.visibleNotice(runtime.notice, nowMs: nowMs)
        let mood = CompanionPresence.runningMood(notice: runtime.notice, onBreak: onBreak, nowMs: nowMs)

        VStack(spacing: 14) {
            HStack {
                Text(runtime.localizedPresetTitle(preset))
                    .scaledFont(13, weight: .semibold)
                    .foregroundStyle(palette.textPrimary)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                    .background(Capsule().fill(palette.surfaceElevated))

                Spacer()

                shieldChip(shieldStatus)
            }

            RunningClock(runtime: runtime, onBreak: onBreak, mood: mood)
            .overlay(alignment: .top) {
                if let spokenNotice {
                    PetSpeechBubble(notice: spokenNotice)
                        .offset(y: -6)
                        .transition(.opacity.combined(with: .scale(scale: 0.9, anchor: .bottom)))
                }
            }
            .animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: spokenNotice?.createdAtMs)
            .task(id: runtime.notice?.createdAtMs) {
                // One wait per message (no timer): hide the bubble when its time is up.
                guard let shown = runtime.notice?.createdAtMs else { return }
                let leftMs = shown + CompanionPresence.noticeShownMs - Int64(Date().timeIntervalSince1970 * 1000)
                guard leftMs > 0 else { return }
                try? await Task.sleep(for: .milliseconds(leftMs))
                noticeExpiryTick += 1
            }

            if !session.task.isEmpty {
                Text(session.task)
                    .scaledFont(16, weight: .semibold)
                    .foregroundStyle(palette.textPrimary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }

            if runtime.liveActivity.isRunning {
                HStack(spacing: 6) {
                    Circle()
                        .fill(palette.accent)
                        .frame(width: 7, height: 7)
                    Text(I18n.t(lang, "focus_live_activity_on"))
                        .scaledFont(12, weight: .medium)
                        .foregroundStyle(palette.textSecondary)
                }
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity)
        .background(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .fill(palette.surface)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .strokeBorder(palette.border, lineWidth: 1)
        )

        // Controls Row: 5m Break / Resume + End Session
        HStack(spacing: 12) {
            Button {
                if onBreak {
                    runtime.endBreak()
                } else {
                    runtime.startBreak5m()
                }
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: onBreak ? "play.fill" : "cup.and.saucer.fill")
                        .font(.system(size: 14, weight: .semibold))
                    Text(I18n.t(lang, onBreak ? "focus_end_break" : "focus_break_5m"))
                        .scaledFont(14, weight: .semibold)
                }
                .foregroundStyle(palette.textPrimary)
                .frame(maxWidth: .infinity)
                .frame(minHeight: 52)
                .background(Capsule().fill(palette.surfaceElevated))
                .overlay(Capsule().strokeBorder(palette.border, lineWidth: 1))
            }
            .buttonStyle(.plain)

            Button {
                runtime.stopFocusSession()
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "stop.fill")
                        .font(.system(size: 14, weight: .semibold))
                    Text(I18n.t(lang, "focus_stop"))
                        .scaledFont(14, weight: .semibold)
                }
                .foregroundStyle(palette.onDanger)
                .frame(maxWidth: .infinity)
                .frame(minHeight: 52)
                .background(Capsule().fill(palette.danger))
            }
            .buttonStyle(.plain)
        }
    }

    /// "Shield On" only when apps are really shielded; otherwise says what is missing and
    /// leads to the fix (the Screen Time permission, or picking apps in Profiles).
    @ViewBuilder
    private func shieldChip(_ status: ShieldStatus) -> some View {
        switch status {
        case .active:
            HStack(spacing: 5) {
                Image(systemName: "shield.lefthalf.filled")
                    .font(.system(size: 12, weight: .semibold))
                Text(I18n.t(lang, "focus_shield_on"))
                    .scaledFont(12, weight: .semibold)
            }
            .foregroundStyle(palette.accent)
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(Capsule().fill(palette.accentContainer))
        case .needsPermission, .noAppsSelected:
            Button {
                runtime.triggerSelectionHaptic()
                if status == .needsPermission {
                    showPermissionsSheet = true
                } else {
                    runtime.selectedTab = .presets
                }
            } label: {
                HStack(spacing: 5) {
                    Image(systemName: "exclamationmark.shield")
                        .font(.system(size: 12, weight: .semibold))
                    Text(I18n.t(lang, status == .needsPermission ? "shield_off_setup" : "shield_off_pick_apps"))
                        .scaledFont(12, weight: .semibold)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .foregroundStyle(palette.warning)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(Capsule().fill(palette.surfaceElevated))
                .overlay(Capsule().strokeBorder(palette.warning.opacity(0.45), lineWidth: 1))
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        case .off:
            EmptyView()
        }
    }

    // MARK: - Session Complete Celebration Card
    @ViewBuilder
    private func completedSection(summary: SessionSummary) -> some View {
        VStack(spacing: 16) {
            PetSpriteView(
                pet: runtime.activePet,
                customURL: runtime.customSpriteURL(for: runtime.activePet),
                mood: .celebrate,
                size: 132
            )

            Text(I18n.t(lang, summary.reachedGoal ? "focus_done_title" : "focus_done_early"))
                .scaledFont(24, weight: .bold)
                .foregroundStyle(palette.textPrimary)

            // What the pet says about the finished goal.
            if summary.reachedGoal, let notice = runtime.notice {
                Text(notice.body)
                    .scaledFont(14, weight: .medium)
                    .foregroundStyle(palette.textSecondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }

            HStack(spacing: 10) {
                MomentumCard(
                    label: I18n.t(lang, "insights_total"),
                    value: FocusEngine.formatCompactMinutes(summary.focusedSec, lang: lang)
                )
                MomentumCard(
                    label: I18n.t(lang, "summary_goal"),
                    value: FocusEngine.formatCompactMinutes(summary.goalSec, lang: lang)
                )
            }

            Button {
                runtime.resetCompletedSession()
            } label: {
                Text(I18n.t(lang, "focus_new_session"))
                    .scaledFont(16, weight: .semibold)
                    .foregroundStyle(palette.onAccent)
                    .frame(maxWidth: .infinity)
                    .frame(minHeight: 52)
                    .background(Capsule().fill(palette.accent))
            }
            .buttonStyle(.plain)
        }
        .padding(22)
        .frame(maxWidth: .infinity)
        .background(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .fill(palette.surface)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .strokeBorder(palette.accent.opacity(0.5), lineWidth: 1.5)
        )
    }
}

/// The ring and the countdown: the only part of the screen that reads the session's per-second
/// numbers, so it is the only part the once-a-second tick redraws.
private struct RunningClock: View {
    let runtime: AppRuntime
    let onBreak: Bool
    let mood: Mood

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang

    var body: some View {
        let session = runtime.session
        let remaining = max(0, session.durationSec - session.focusedSec)
        let progress = session.durationSec > 0 ? Double(session.focusedSec) / Double(session.durationSec) : 0
        ChronometerRing(
            progress: progress,
            size: 256,
            accentColor: onBreak ? palette.warning : palette.accent
        ) {
            VStack(spacing: 2) {
                PetSpriteView(
                    pet: runtime.activePet,
                    customURL: runtime.customSpriteURL(for: runtime.activePet),
                    mood: mood,
                    size: 76
                )
                Text(FocusEngine.formatDurationMmSs(remaining))
                    .scaledFont(40, weight: .bold)
                    .monospacedDigit()
                    .foregroundStyle(palette.textPrimary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                Text(I18n.t(lang, onBreak ? "focus_on_break" : "focus_remaining"))
                    .scaledFont(12, weight: .medium)
                    .foregroundStyle(onBreak ? palette.warning : palette.textMuted)
            }
        }
        // The ring has a fixed size, so the text inside grows only so far.
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        // One element for VoiceOver: "24:10 remaining, 3% complete".
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(FocusEngine.formatDurationMmSs(remaining)) \(I18n.t(lang, onBreak ? "focus_on_break" : "focus_remaining"))")
        .accessibilityValue(
            I18n.t(lang, "a11y_percent_done").replacingOccurrences(of: "{p}", with: "\(Int((progress * 100).rounded(.down)))")
        )
    }
}

/// The running pet's milestone message, drawn as a small speech bubble above it.
private struct PetSpeechBubble: View {
    let notice: OverlayNotice

    @Environment(\.palette) private var palette

    var body: some View {
        VStack(spacing: 0) {
            VStack(spacing: 2) {
                Text(notice.title)
                    .scaledFont(13, weight: .bold)
                    .foregroundStyle(palette.textPrimary)
                Text(notice.body)
                    .scaledFont(12, weight: .medium)
                    .foregroundStyle(palette.textSecondary)
            }
            .fixedSize(horizontal: false, vertical: true)
            .multilineTextAlignment(.center)
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .frame(maxWidth: 240)
            .background(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(palette.surfaceElevated)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .strokeBorder(palette.accent.opacity(0.5), lineWidth: 1)
            )
            BubbleTail()
                .fill(palette.surfaceElevated)
                .frame(width: 14, height: 7)
        }
        .accessibilityElement(children: .combine)
    }
}

private struct BubbleTail: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.midX, y: rect.maxY))
        path.closeSubpath()
        return path
    }
}

private struct MomentumCard: View {
    let label: String
    let value: String

    @Environment(\.palette) private var palette

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label)
                .scaledFont(11, weight: .medium)
                .foregroundStyle(palette.textMuted)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(value)
                .scaledFont(18, weight: .bold)
                .monospacedDigit()
                .foregroundStyle(palette.textPrimary)
                .lineLimit(1)
                // Narrow tiles: a big number shrinks a little instead of becoming "55…".
                .minimumScaleFactor(0.5)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 12)
        .padding(.vertical, 9)
        // Read as one: "Today, 55min".
        .accessibilityElement(children: .combine)
        .background(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .fill(palette.surface)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .strokeBorder(palette.border, lineWidth: 1)
        )
    }
}

private struct PresetBentoCard: View {
    let preset: Preset
    let title: String
    let selected: Bool
    let action: () -> Void

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 7) {
                ZStack {
                    Circle()
                        .fill(selected ? palette.accent.opacity(0.22) : palette.surfaceElevated)
                        .frame(width: 30, height: 30)
                    Image(systemName: presetSymbolName(preset.iconKey))
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(selected ? palette.accent : palette.textSecondary)
                }

                Text(title)
                    .scaledFont(14, weight: .semibold)
                    .foregroundStyle(palette.textPrimary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)

                // What the profile does on iPhone: timer only, or which Screen Time shield.
                HStack(spacing: 4) {
                    Image(systemName: preset.blockMode == .gentle ? "timer" : "shield.lefthalf.filled")
                        .font(.system(size: 10, weight: .semibold))
                    Text(I18n.t(lang, shieldNameKey(preset.blockMode)))
                        .scaledFont(11, weight: .medium)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
                .foregroundStyle(palette.textSecondary)
            }
            .padding(11)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(selected ? palette.accentContainer : palette.surface)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .strokeBorder(selected ? palette.accent : palette.border, lineWidth: selected ? 1.5 : 1)
            )
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

func shieldNameKey(_ mode: BlockMode) -> String {
    switch mode {
    case .gentle: return "shield_gentle"
    case .softApp: return "shield_soft_app"
    case .strictShield: return "shield_strict"
    }
}

/// A wheel of lengths from 5 to 180 minutes, in 5-minute steps.
private struct CustomDurationSheet: View {
    @Binding var minutes: Int

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Picker(I18n.t(lang, "focus_custom_title"), selection: Binding(
                get: { FocusDuration.clamped(minutes) },
                set: { minutes = $0 }
            )) {
                ForEach(FocusDuration.customOptions, id: \.self) { m in
                    Text("\(m) \(I18n.t(lang, "focus_minutes"))").tag(m)
                }
            }
            .pickerStyle(.wheel)
            .padding(.horizontal, 20)
            .navigationTitle(I18n.t(lang, "focus_custom_title"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(I18n.t(lang, "done")) { dismiss() }
                        .foregroundStyle(palette.accent)
                }
            }
        }
        // The whole sheet, title bar included, takes the theme's color; a background on the
        // wheel alone left a solid band inside the system's glass.
        .presentationBackground(palette.surface)
    }
}
