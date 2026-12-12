import PopOutCore
import SwiftUI

/// The welcome sheet, shown once: what pop_OUT does on iPhone, what iOS doesn't let it do,
/// and the two permissions that make it useful.
struct OnboardingView: View {
    let runtime: AppRuntime

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                HStack {
                    Spacer()
                    PetSpriteView(
                        pet: runtime.activePet,
                        customURL: runtime.customSpriteURL(for: runtime.activePet),
                        mood: .happy,
                        size: 96
                    )
                    .accessibilityHidden(true)
                    Spacer()
                }

                Text(I18n.t(lang, "onb_title"))
                    .font(.system(size: 26, weight: .bold))
                    .foregroundStyle(palette.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)

                VStack(alignment: .leading, spacing: 14) {
                    point("timer", "onb_point_timer")
                    point("shield.lefthalf.filled", "onb_point_shield")
                    point("eye.slash", "onb_point_limit")
                    point("bell.badge", "onb_point_alerts")
                }

                VStack(spacing: 10) {
                    PermissionRows(runtime: runtime, includeLiveActivities: false)
                }

                Button {
                    runtime.triggerSelectionHaptic()
                    runtime.finishOnboarding()
                } label: {
                    Text(I18n.t(lang, "onb_start"))
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(palette.onAccent)
                        .frame(maxWidth: .infinity, minHeight: 52)
                        .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(palette.accent))
                }
                .buttonStyle(.plain)
            }
            .padding(24)
        }
        .background(palette.surface.ignoresSafeArea())
    }

    private func point(_ symbol: String, _ key: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: symbol)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(palette.accent)
                .frame(width: 24)
                .accessibilityHidden(true)
            Text(I18n.t(lang, key))
                .font(.system(size: 15, weight: .regular))
                .foregroundStyle(palette.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}
