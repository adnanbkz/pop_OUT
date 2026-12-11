import PopOutCore
import SwiftUI

struct SettingsView: View {
    @ObservedObject var runtime: AppRuntime

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang

    @State private var liftedNotice = false

    private let themeEntries: [(AppThemeMode, String)] = [
        (.auto, "theme_auto"),
        (.obsidian, "theme_obsidian"),
        (.paper, "theme_paper"),
        (.forest, "theme_forest"),
        (.sakura, "theme_sakura")
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(I18n.t(lang, "nav_settings"))
                    .font(.system(size: 26, weight: .bold))
                    .foregroundStyle(palette.textPrimary)

                // 5 World Languages (EN, ZH, ES, AR RTL, FR)
                VStack(alignment: .leading, spacing: 12) {
                    Text(I18n.t(lang, "settings_language"))
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(palette.textPrimary)

                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 94), spacing: 8)], alignment: .leading, spacing: 8) {
                        ForEach(Lang.allCases) { item in
                            let active = runtime.state.settings.lang == item
                            Button {
                                runtime.triggerSelectionHaptic()
                                runtime.updateSettings { $0.lang = item }
                            } label: {
                                Text(item.nativeName)
                                    .font(.system(size: 13, weight: .semibold))
                                    .foregroundStyle(active ? palette.onAccent : palette.textPrimary)
                                    .frame(maxWidth: .infinity)
                                    .frame(height: 40)
                                    .background(Capsule().fill(active ? palette.accent : palette.surfaceElevated))
                                    .overlay(Capsule().strokeBorder(active ? palette.accent : palette.border, lineWidth: 1))
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .padding(16)
                .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(palette.border, lineWidth: 1))

                // 5 Visual Themes
                VStack(alignment: .leading, spacing: 12) {
                    Text(I18n.t(lang, "settings_theme"))
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(palette.textPrimary)

                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 108), spacing: 8)], alignment: .leading, spacing: 8) {
                        ForEach(themeEntries, id: \.0.id) { entry in
                            let active = runtime.state.settings.theme == entry.0
                            let preview = PopOutPalettes.resolve(entry.0, systemScheme: .dark)
                            Button {
                                runtime.triggerSelectionHaptic()
                                runtime.updateSettings { $0.theme = entry.0 }
                            } label: {
                                HStack(spacing: 8) {
                                    ZStack {
                                        Circle().fill(preview.bg).frame(width: 18, height: 18)
                                        Circle().fill(preview.accent).frame(width: 10, height: 10)
                                    }
                                    Text(I18n.t(lang, entry.1))
                                        .font(.system(size: 13, weight: .semibold))
                                        .foregroundStyle(palette.textPrimary)
                                        .lineLimit(1)
                                }
                                .padding(.horizontal, 12)
                                .frame(maxWidth: .infinity)
                                .frame(height: 42)
                                .background(
                                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                                        .fill(active ? palette.accentContainer : palette.surfaceElevated)
                                )
                                .overlay(
                                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                                        .strokeBorder(active ? palette.accent : palette.border, lineWidth: active ? 1.5 : 1)
                                )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .padding(16)
                .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(palette.border, lineWidth: 1))

                // iOS Capabilities Hub
                VStack(alignment: .leading, spacing: 10) {
                    Text(I18n.t(lang, "settings_permissions"))
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(palette.textPrimary)

                    CapabilityRow(
                        label: I18n.t(lang, "perm_screentime"),
                        granted: runtime.screenTime.authorized,
                        note: runtime.screenTime.requiresPhysicalDeviceProvisioning ? I18n.t(lang, "perm_sim_note") : nil,
                        onGrant: { runtime.screenTime.requestAuthorization() }
                    )

                    CapabilityRow(
                        label: I18n.t(lang, "perm_notif"),
                        granted: runtime.notifications.authorized,
                        note: nil,
                        onGrant: { runtime.notifications.requestAuthorization() }
                    )

                    CapabilityRow(
                        label: I18n.t(lang, "perm_live_activity"),
                        granted: runtime.liveActivity.liveActivitySupported,
                        note: nil,
                        onGrant: { runtime.liveActivity.refreshAvailability() }
                    )
                }
                .padding(16)
                .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(palette.border, lineWidth: 1))

                // Timing & Haptics Controls (Native SwiftUI Sliders & Toggle)
                VStack(alignment: .leading, spacing: 12) {
                    Text(I18n.t(lang, "settings_behavior"))
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(palette.textPrimary)

                    TimingSliderControl(
                        label: I18n.t(lang, "settings_grace"),
                        value: Binding(
                            get: { Double(runtime.state.settings.graceSec) },
                            set: { v in runtime.updateSettings { $0.graceSec = Int(v.rounded()) } }
                        ),
                        range: 3...30,
                        unit: I18n.t(lang, "sec_short")
                    )

                    TimingSliderControl(
                        label: I18n.t(lang, "settings_repeat"),
                        value: Binding(
                            get: { Double(runtime.state.settings.repeatSec) },
                            set: { v in runtime.updateSettings { $0.repeatSec = Int(v.rounded()) } }
                        ),
                        range: 20...180,
                        unit: I18n.t(lang, "sec_short")
                    )

                    TimingSliderControl(
                        label: I18n.t(lang, "settings_idle"),
                        value: Binding(
                            get: { Double(runtime.state.settings.idlePauseSec) },
                            set: { v in runtime.updateSettings { $0.idlePauseSec = Int(v.rounded()) } }
                        ),
                        range: 60...300,
                        unit: I18n.t(lang, "sec_short")
                    )

                    Toggle(isOn: Binding(
                        get: { runtime.state.settings.hapticsEnabled },
                        set: { val in runtime.updateSettings { $0.hapticsEnabled = val } }
                    )) {
                        Text(I18n.t(lang, "settings_haptics"))
                            .font(.system(size: 14, weight: .medium))
                            .foregroundStyle(palette.textPrimary)
                    }
                    .tint(palette.accent)
                }
                .padding(16)
                .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(palette.border, lineWidth: 1))

                // Emergency Lift All Shields
                Button {
                    runtime.emergencyLiftAllShields()
                    liftedNotice = true
                } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "arrow.counterclockwise")
                            .font(.system(size: 15, weight: .semibold))
                        Text(I18n.t(lang, liftedNotice ? "settings_restored" : "settings_emergency_restore"))
                            .font(.system(size: 14, weight: .semibold))
                    }
                    .foregroundStyle(palette.danger)
                    .frame(maxWidth: .infinity)
                    .frame(height: 48)
                    .background(Capsule().strokeBorder(palette.danger.opacity(0.65), lineWidth: 1.2))
                }
                .buttonStyle(.plain)

                // 100% Local Offline Privacy Badge
                HStack(spacing: 6) {
                    Image(systemName: "lock.fill")
                        .font(.system(size: 12))
                        .foregroundStyle(palette.textMuted)
                    Text(I18n.t(lang, "settings_privacy_badge"))
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(palette.textMuted)
                }
                .frame(maxWidth: .infinity)
                .padding(.top, 4)
            }
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 24)
        }
        .background(palette.bg.ignoresSafeArea())
    }
}

struct CapabilityRow: View {
    let label: String
    let granted: Bool
    let note: String?
    let onGrant: () -> Void

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(label)
                    .font(.system(size: 14, weight: .medium))
                    .foregroundStyle(palette.textPrimary)
                if let note, !granted {
                    Text(note)
                        .font(.system(size: 11, weight: .regular))
                        .foregroundStyle(palette.textMuted)
                }
            }
            Spacer()
            Button(action: onGrant) {
                HStack(spacing: 5) {
                    if granted {
                        Image(systemName: "checkmark.circle.fill")
                            .font(.system(size: 12, weight: .semibold))
                    }
                    Text(I18n.t(lang, granted ? "perm_granted" : "perm_grant"))
                        .font(.system(size: 12, weight: .semibold))
                }
                .foregroundStyle(granted ? palette.accent : palette.onAccent)
                .padding(.horizontal, 12)
                .padding(.vertical, 7)
                .background(Capsule().fill(granted ? palette.accentContainer : palette.accent))
            }
            .buttonStyle(.plain)
            .disabled(granted)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(palette.surfaceElevated))
    }
}

private struct TimingSliderControl: View {
    let label: String
    @Binding var value: Double
    let range: ClosedRange<Double>
    let unit: String

    @Environment(\.palette) private var palette

    var body: some View {
        VStack(spacing: 4) {
            HStack {
                Text(label)
                    .font(.system(size: 14, weight: .medium))
                    .foregroundStyle(palette.textSecondary)
                Spacer()
                Text("\(Int(value.rounded()))\(unit)")
                    .font(.system(size: 13, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(palette.accent)
            }
            Slider(value: $value, in: range, step: 1)
                .tint(palette.accent)
        }
    }
}
