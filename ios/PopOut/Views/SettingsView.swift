import PopOutCore
import SwiftUI

struct SettingsView: View {
    let runtime: AppRuntime

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang

    @State private var liftedNotice = false
    @State private var confirmResetStats = false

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
                    .scaledFont(26, weight: .bold)
                    .foregroundStyle(palette.textPrimary)

                // 5 World Languages (EN, ZH, ES, AR RTL, FR)
                VStack(alignment: .leading, spacing: 12) {
                    Text(I18n.t(lang, "settings_language"))
                        .scaledFont(16, weight: .semibold)
                        .foregroundStyle(palette.textPrimary)

                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 94), spacing: 8)], alignment: .leading, spacing: 8) {
                        ForEach(Lang.allCases) { item in
                            let active = runtime.settings.lang == item
                            Button {
                                runtime.triggerSelectionHaptic()
                                runtime.updateSettings { $0.lang = item }
                            } label: {
                                Text(item.nativeName)
                                    .scaledFont(13, weight: .semibold)
                                    .foregroundStyle(active ? palette.onAccent : palette.textPrimary)
                                    .frame(maxWidth: .infinity)
                                    .frame(minHeight: 40)
                                    .background(Capsule().fill(active ? palette.accent : palette.surfaceElevated))
                                    .overlay(Capsule().strokeBorder(active ? palette.accent : palette.border, lineWidth: 1))
                            }
                            .buttonStyle(.plain)
                            .accessibilityAddTraits(active ? .isSelected : [])
                        }
                    }
                }
                .padding(16)
                .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(palette.border, lineWidth: 1))

                // 5 Visual Themes
                VStack(alignment: .leading, spacing: 12) {
                    Text(I18n.t(lang, "settings_theme"))
                        .scaledFont(16, weight: .semibold)
                        .foregroundStyle(palette.textPrimary)

                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 108), spacing: 8)], alignment: .leading, spacing: 8) {
                        ForEach(themeEntries, id: \.0.id) { entry in
                            let active = runtime.settings.theme == entry.0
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
                                        .scaledFont(13, weight: .semibold)
                                        .foregroundStyle(palette.textPrimary)
                                        .lineLimit(1)
                                        .minimumScaleFactor(0.7)
                                }
                                .padding(.horizontal, 12)
                                .frame(maxWidth: .infinity)
                                .frame(minHeight: 42)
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
                            .accessibilityAddTraits(active ? .isSelected : [])
                        }
                    }
                }
                .padding(16)
                .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(palette.border, lineWidth: 1))

                // iOS Capabilities Hub
                VStack(alignment: .leading, spacing: 10) {
                    Text(I18n.t(lang, "settings_permissions"))
                        .scaledFont(16, weight: .semibold)
                        .foregroundStyle(palette.textPrimary)

                    PermissionRows(runtime: runtime)
                }
                .padding(16)
                .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(palette.border, lineWidth: 1))

                // General. The grace, repeat and idle timings of the other apps aren't here: iOS
                // doesn't let pop_OUT see which app is in use, so it never nudges on drift.
                VStack(alignment: .leading, spacing: 12) {
                    Text(I18n.t(lang, "settings_behavior"))
                        .scaledFont(16, weight: .semibold)
                        .foregroundStyle(palette.textPrimary)

                    Toggle(isOn: Binding(
                        get: { runtime.settings.hapticsEnabled },
                        set: { val in runtime.updateSettings { $0.hapticsEnabled = val } }
                    )) {
                        Text(I18n.t(lang, "settings_haptics"))
                            .scaledFont(14, weight: .medium)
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
                            .scaledFont(14, weight: .semibold)
                    }
                    .foregroundStyle(palette.danger)
                    .frame(maxWidth: .infinity)
                    .frame(minHeight: 48)
                    .background(Capsule().strokeBorder(palette.danger.opacity(0.65), lineWidth: 1.2))
                }
                .buttonStyle(.plain)

                // Erase the focus history kept on this iPhone, after a yes.
                Button {
                    confirmResetStats = true
                } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "chart.bar.xaxis")
                            .font(.system(size: 15, weight: .semibold))
                        Text(I18n.t(lang, "settings_reset_stats"))
                            .scaledFont(14, weight: .semibold)
                    }
                    .foregroundStyle(palette.textSecondary)
                    .frame(maxWidth: .infinity)
                    .frame(minHeight: 48)
                    .background(Capsule().strokeBorder(palette.border, lineWidth: 1.2))
                }
                .buttonStyle(.plain)
                .confirmationDialog(
                    I18n.t(lang, "settings_reset_stats_title"),
                    isPresented: $confirmResetStats,
                    titleVisibility: .visible
                ) {
                    Button(I18n.t(lang, "settings_reset_confirm"), role: .destructive) { runtime.resetStatistics() }
                    Button(I18n.t(lang, "cancel"), role: .cancel) {}
                } message: {
                    Text(I18n.t(lang, "settings_reset_stats_message"))
                }

                // 100% Local Offline Privacy Badge
                HStack(spacing: 6) {
                    Image(systemName: "lock.fill")
                        .font(.system(size: 12))
                        .foregroundStyle(palette.textMuted)
                    Text(I18n.t(lang, "settings_privacy_badge"))
                        .scaledFont(12, weight: .medium)
                        .foregroundStyle(palette.textMuted)
                }
                .frame(maxWidth: .infinity)
                .padding(.top, 4)

                // The whole policy, in the browser. pop_OUT itself never goes online.
                Link(I18n.t(lang, "settings_privacy_read"), destination: PrivacyPolicy.address(for: lang))
                    .scaledFont(12, weight: .medium)
                    .foregroundStyle(palette.textMuted)
                    .underline()
                    .frame(maxWidth: .infinity, minHeight: 44)
            }
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 24)
        }
        .background(palette.bg.ignoresSafeArea())
    }
}

/// The iOS permissions pop_OUT uses, each with the one button that can change it.
struct PermissionRows: View {
    let runtime: AppRuntime
    var includeLiveActivities = true

    @Environment(\.appLang) private var lang

    var body: some View {
        CapabilityRow(
            label: I18n.t(lang, "perm_notif"),
            state: runtime.notifications.permission,
            onRequest: { runtime.notifications.requestAuthorization() }
        )
        CapabilityRow(
            label: I18n.t(lang, "perm_screentime"),
            state: runtime.screenTime.permission,
            // iOS asks for Screen Time again after "Don't Allow"; notifications it asks once.
            canAskAgain: true,
            onRequest: { runtime.screenTime.requestAuthorization() }
        )
        if includeLiveActivities {
            CapabilityRow(
                label: I18n.t(lang, "perm_live_activity"),
                // Live Activities have no question: they are on unless turned off in iOS Settings.
                state: runtime.liveActivity.liveActivitySupported ? .granted : .denied,
                onRequest: {}
            )
        }
    }
}

struct CapabilityRow: View {
    let label: String
    let state: PermissionState
    var canAskAgain = false
    let onRequest: () -> Void

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang
    @Environment(\.openURL) private var openURL

    private var noteKey: String? {
        switch state {
        case .granted, .notDetermined: return nil
        case .denied: return canAskAgain ? "perm_denied_note" : "perm_off_note"
        case .unavailable: return "perm_sim_note"
        }
    }

    var body: some View {
        let action = state.action(canAskAgain: canAskAgain)
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(label)
                    .scaledFont(14, weight: .medium)
                    .foregroundStyle(palette.textPrimary)
                if let noteKey {
                    Text(I18n.t(lang, noteKey))
                        .scaledFont(11, weight: .regular)
                        .foregroundStyle(palette.textMuted)
                }
            }
            Spacer()
            if state == .granted {
                HStack(spacing: 5) {
                    Image(systemName: "checkmark.circle.fill")
                        .font(.system(size: 12, weight: .semibold))
                    Text(I18n.t(lang, "perm_granted"))
                        .scaledFont(12, weight: .semibold)
                }
                .foregroundStyle(palette.accent)
                .padding(.horizontal, 12)
                .padding(.vertical, 7)
                .background(Capsule().fill(palette.accentContainer))
            } else if action != .none {
                Button {
                    if action == .openSettings, let url = URL(string: UIApplication.openSettingsURLString) {
                        openURL(url)
                    } else {
                        onRequest()
                    }
                } label: {
                    Text(I18n.t(lang, action == .openSettings ? "perm_open_settings" : "perm_grant"))
                        .scaledFont(12, weight: .semibold)
                        .foregroundStyle(palette.onAccent)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background(Capsule().fill(palette.accent))
                }
                .buttonStyle(.plain)
                .accessibilityHint(label)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(palette.surfaceElevated))
    }
}
