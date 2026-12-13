import PopOutCore
import SwiftUI
#if canImport(FamilyControls)
import FamilyControls
#endif

struct PresetsView: View {
    let runtime: AppRuntime

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang

    @State private var showSafetyAlert = false
    @State private var showNewProfileSheet = false
    /// Which of the profile's two picks Screen Time's picker is editing; nil when it's closed.
    @State private var pickerKind: ShieldPickKind?
    /// A profile tapped during a session: ask whether the session should move to it.
    @State private var pendingSessionSwitch: Preset?
    /// The profile whose trash button was tapped: ask before deleting it.
    @State private var pendingDelete: Preset?

    private var activePreset: Preset { runtime.activePreset }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                // Header
                HStack {
                    Text(I18n.t(lang, "nav_presets"))
                        .scaledFont(26, weight: .bold)
                        .foregroundStyle(palette.textPrimary)
                    Spacer()
                    // Hidden while a session runs on this profile; asks before deleting.
                    if runtime.canDeletePreset(activePreset.id) {
                        Button(role: .destructive) {
                            pendingDelete = activePreset
                        } label: {
                            Image(systemName: "trash")
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundStyle(palette.danger)
                                .frame(width: 44, height: 44)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(I18n.t(lang, "a11y_delete_profile"))
                    }
                }
                .confirmationDialog(
                    I18n.t(lang, "presets_delete_title")
                        .replacingOccurrences(of: "{name}", with: pendingDelete.map(runtime.localizedPresetTitle) ?? ""),
                    isPresented: Binding(
                        get: { pendingDelete != nil },
                        set: { if !$0 { pendingDelete = nil } }
                    ),
                    titleVisibility: .visible,
                    presenting: pendingDelete
                ) { preset in
                    Button(I18n.t(lang, "presets_delete"), role: .destructive) { runtime.deletePreset(preset.id) }
                    Button(I18n.t(lang, "cancel"), role: .cancel) {}
                } message: { _ in
                    Text(I18n.t(lang, "presets_delete_message"))
                }

                // Profile Selector Strip + "+" Pill
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(runtime.presets) { preset in
                            let selected = preset.id == activePreset.id
                            Button {
                                runtime.triggerSelectionHaptic()
                                if runtime.sessionInfo.active && preset.id != runtime.sessionInfo.presetId {
                                    pendingSessionSwitch = preset
                                } else {
                                    runtime.selectPreset(preset.id)
                                }
                            } label: {
                                HStack(spacing: 7) {
                                    Image(systemName: presetSymbolName(preset.iconKey))
                                        .font(.system(size: 14, weight: .semibold))
                                        .foregroundStyle(selected ? palette.onAccent : palette.textSecondary)
                                    Text(runtime.localizedPresetTitle(preset))
                                        .scaledFont(13, weight: .semibold)
                                        .foregroundStyle(selected ? palette.onAccent : palette.textPrimary)
                                }
                                .padding(.horizontal, 14)
                                .frame(minHeight: 44)
                                .background(Capsule().fill(selected ? palette.accent : palette.surface))
                                .overlay(Capsule().strokeBorder(selected ? palette.accent : palette.border, lineWidth: 1))
                            }
                            .buttonStyle(.plain)
                            .accessibilityAddTraits(selected ? .isSelected : [])
                        }

                        Button {
                            showNewProfileSheet = true
                        } label: {
                            Image(systemName: "plus")
                                .font(.system(size: 16, weight: .bold))
                                .foregroundStyle(palette.accent)
                                .frame(width: 44, height: 44)
                                .background(Capsule().fill(palette.surfaceElevated))
                                .overlay(Capsule().strokeBorder(palette.border, lineWidth: 1))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(I18n.t(lang, "presets_add_profile"))
                    }
                }
                .confirmationDialog(
                    I18n.t(lang, "session_switch_title")
                        .replacingOccurrences(of: "{name}", with: pendingSessionSwitch.map(runtime.localizedPresetTitle) ?? ""),
                    isPresented: Binding(
                        get: { pendingSessionSwitch != nil },
                        set: { if !$0 { pendingSessionSwitch = nil } }
                    ),
                    titleVisibility: .visible,
                    presenting: pendingSessionSwitch
                ) { preset in
                    // Switching moves the running session (its shields, alerts and Live Activity);
                    // editing only selects the profile here and leaves the session as it is.
                    Button(I18n.t(lang, "session_switch_confirm")) { runtime.switchSessionPreset(preset.id) }
                    Button(I18n.t(lang, "session_switch_edit_only")) { runtime.selectPreset(preset.id) }
                    Button(I18n.t(lang, "cancel"), role: .cancel) {}
                }

                // Focus Shield: what iOS can really do (Screen Time), nothing more.
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text(I18n.t(lang, "presets_shield_title"))
                            .scaledFont(16, weight: .semibold)
                            .foregroundStyle(palette.textPrimary)
                        Spacer()
                        Button {
                            showSafetyAlert = true
                        } label: {
                            Image(systemName: "info.circle")
                                .font(.system(size: 16, weight: .medium))
                                .foregroundStyle(palette.textMuted)
                                .frame(width: 44, height: 44)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(I18n.t(lang, "shield_safety_title"))
                    }

                    HStack(spacing: 10) {
                        ShieldOrbCard(
                            symbol: "timer",
                            label: I18n.t(lang, "shield_gentle"),
                            selected: activePreset.blockMode == .gentle
                        ) {
                            runtime.triggerSelectionHaptic()
                            runtime.updatePreset(activePreset.id) { $0.blockMode = .gentle }
                        }

                        ShieldOrbCard(
                            symbol: "hand.raised.app.fill",
                            label: I18n.t(lang, "shield_soft_app"),
                            selected: activePreset.blockMode == .softApp
                        ) {
                            runtime.triggerSelectionHaptic()
                            runtime.updatePreset(activePreset.id) { $0.blockMode = .softApp }
                        }

                        ShieldOrbCard(
                            symbol: "shield.lefthalf.filled",
                            label: I18n.t(lang, "shield_strict"),
                            selected: activePreset.blockMode == .strictShield
                        ) {
                            runtime.triggerHaptic(.medium)
                            runtime.updatePreset(activePreset.id) { $0.blockMode = .strictShield }
                        }
                    }

                    // One plain sentence on what the chosen mode does on iPhone.
                    Text(I18n.t(lang, modeDescriptionKey(activePreset.blockMode)))
                        .scaledFont(13, weight: .medium)
                        .foregroundStyle(palette.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)

                    if activePreset.blockMode != .gentle {
                        screenTimeCard
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 24)
        }
        .background(palette.bg.ignoresSafeArea())
        .sheet(isPresented: $showNewProfileSheet) {
            NewProfileSheet { name, iconKey in
                runtime.createPreset(name: name, iconKey: iconKey, accentHex: 0x22C58B)
            }
            .presentationDetents([.medium, .large])
            .presentationDragIndicator(.visible)
        }
        .alert(I18n.t(lang, "shield_safety_title"), isPresented: $showSafetyAlert) {
            Button(I18n.t(lang, "done"), role: .cancel) {}
        } message: {
            Text(I18n.t(lang, "shield_safety_body"))
        }
        #if canImport(FamilyControls)
        .familyActivityPicker(
            isPresented: Binding(
                get: { pickerKind != nil },
                set: { presented in
                    guard !presented else { return }
                    pickerKind = nil
                    runtime.shieldSelectionChanged()
                }
            ),
            selection: pickerSelection
        )
        #endif
    }

    private func modeDescriptionKey(_ mode: BlockMode) -> String {
        switch mode {
        case .gentle: return "shield_mode_gentle_desc"
        case .softApp: return "shield_mode_soft_desc"
        case .strictShield: return "shield_mode_strict_desc"
        }
    }

    #if canImport(FamilyControls)
    /// The selected profile's picks of the kind being edited.
    private var pickerSelection: Binding<FamilyActivitySelection> {
        let presetId = activePreset.id
        let kind = pickerKind ?? .shielded
        return Binding(
            get: { runtime.screenTime.selection(presetId: presetId, kind: kind) },
            set: { runtime.screenTime.setSelection($0, presetId: presetId, kind: kind) }
        )
    }
    #endif

    /// The profile's own Screen Time picks, or what is missing before there can be any.
    @ViewBuilder
    private var screenTimeCard: some View {
        // App Shield covers the picked apps; Strict Shield covers everything but the allowed ones.
        let kind: ShieldPickKind = activePreset.blockMode == .strictShield ? .allowed : .shielded
        if runtime.screenTime.authorized {
            Button {
                pickerKind = kind
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: kind == .allowed ? "checkmark.shield" : "apps.iphone.badge.plus")
                        .font(.system(size: 15, weight: .semibold))
                    Text(I18n.t(lang, kind == .allowed ? "presets_picks_allowed" : "presets_picks_shielded"))
                        .scaledFont(13, weight: .semibold)
                    Spacer()
                    Text("\(runtime.screenTime.count(presetId: activePreset.id, kind: kind))")
                        .scaledFont(12, weight: .bold)
                        .monospacedDigit()
                        .padding(.horizontal, 9)
                        .padding(.vertical, 3)
                        .background(Capsule().fill(palette.surface))
                }
                .foregroundStyle(palette.accent)
                .padding(.horizontal, 14)
                .frame(minHeight: 44)
                .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(palette.accentContainer))
            }
            .buttonStyle(.plain)
        } else if runtime.screenTime.requiresPhysicalDeviceProvisioning {
            HStack(spacing: 8) {
                Image(systemName: "iphone")
                    .font(.system(size: 14, weight: .semibold))
                Text(I18n.t(lang, "perm_sim_note"))
                    .scaledFont(13, weight: .medium)
            }
            .foregroundStyle(palette.textMuted)
            .padding(.horizontal, 14)
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(palette.surfaceElevated))
        } else {
            Button {
                runtime.screenTime.requestAuthorization()
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: "hourglass")
                        .font(.system(size: 15, weight: .semibold))
                    Text(I18n.t(lang, "presets_enable_screentime"))
                        .scaledFont(13, weight: .semibold)
                    Spacer()
                }
                .foregroundStyle(palette.onAccent)
                .padding(.horizontal, 14)
                .frame(minHeight: 44)
                .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(palette.accent))
            }
            .buttonStyle(.plain)
        }
    }
}

/// Centered vector SF Symbol icon-orb tile — strictly zero prose underneath.
private struct ShieldOrbCard: View {
    let symbol: String
    let label: String
    let selected: Bool
    let action: () -> Void

    @Environment(\.palette) private var palette

    var body: some View {
        Button(action: action) {
            VStack(spacing: 8) {
                ZStack {
                    Circle()
                        .fill(selected ? palette.accent.opacity(0.22) : palette.surfaceElevated)
                        .frame(width: 42, height: 42)
                    Image(systemName: symbol)
                        .font(.system(size: 19, weight: .semibold))
                        .foregroundStyle(selected ? palette.accent : palette.textSecondary)
                }
                Text(label)
                    .scaledFont(12, weight: .semibold)
                    .foregroundStyle(selected ? palette.textPrimary : palette.textSecondary)
                    // Two lines at larger text sizes rather than "Strict Shie…".
                    .lineLimit(2)
                    .multilineTextAlignment(.center)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity)
            .frame(minHeight: 98)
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
        // VoiceOver reads the mode's name (not the symbol) and hears which one is chosen.
        .accessibilityLabel(label)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

private struct NewProfileSheet: View {
    let onCreate: (String, String) -> Void

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang
    @Environment(\.dismiss) private var dismiss

    @State private var name: String = ""
    @State private var iconKey: String = "code"

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 16) {
                TextField(
                    "",
                    text: $name,
                    prompt: Text(I18n.t(lang, "presets_profile_name")).foregroundStyle(palette.textMuted)
                )
                .foregroundStyle(palette.textPrimary)
                .padding(.horizontal, 14)
                .frame(minHeight: 48)
                .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(palette.surfaceElevated))

                HStack(spacing: 10) {
                    ForEach(presetIconKeys, id: \.self) { key in
                        let active = iconKey == key
                        Button {
                            iconKey = key
                        } label: {
                            Image(systemName: presetSymbolName(key))
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundStyle(active ? palette.accent : palette.textSecondary)
                                .frame(width: 44, height: 44)
                                .background(Circle().fill(active ? palette.accentContainer : palette.surfaceElevated))
                                .overlay(Circle().strokeBorder(active ? palette.accent : palette.border, lineWidth: 1))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(I18n.t(lang, presetIconLabelKey(key)))
                        .accessibilityAddTraits(active ? .isSelected : [])
                    }
                }

                Button {
                    if !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        onCreate(name, iconKey)
                        dismiss()
                    }
                } label: {
                    Text(I18n.t(lang, "add"))
                        .scaledFont(15, weight: .semibold)
                        .foregroundStyle(palette.onAccent)
                        .frame(maxWidth: .infinity)
                        .frame(minHeight: 48)
                        .background(Capsule().fill(palette.accent))
                }
                .buttonStyle(.plain)

                Spacer()
            }
            .padding(20)
            .background(palette.surface.ignoresSafeArea())
            .navigationTitle(I18n.t(lang, "presets_add_profile"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(I18n.t(lang, "cancel")) { dismiss() }
                        .foregroundStyle(palette.textSecondary)
                }
            }
        }
    }
}
