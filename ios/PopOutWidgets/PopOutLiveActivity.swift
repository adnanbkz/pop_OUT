import ActivityKit
import SwiftUI
import WidgetKit

struct PopOutLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: PopOutActivityAttributes.self) { context in
            // Lock Screen / Notification Center Banner
            HStack(spacing: 14) {
                PetAvatarBadge(petId: context.state.petId, size: 48)

                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Text(context.attributes.taskName)
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(.white)
                            .lineLimit(1)
                        if context.state.shieldActive {
                            Image(systemName: "shield.lefthalf.filled")
                                .font(.system(size: 12, weight: .bold))
                                .foregroundStyle(Color(red: 0.133, green: 0.773, blue: 0.545))
                        }
                    }
                    Text("\(context.state.petName) · \(context.attributes.presetName)")
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(.white.opacity(0.68))
                        .lineLimit(1)
                }

                Spacer()

                Text(timerInterval: Date()...max(Date(), context.state.endDate), countsDown: true)
                    .font(.system(size: 22, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(
                        context.state.isOnBreak
                            ? Color(red: 0.96, green: 0.65, blue: 0.14)
                            : Color(red: 0.133, green: 0.773, blue: 0.545)
                    )
                    .multilineTextAlignment(.trailing)
                    .frame(minWidth: 62, alignment: .trailing)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .activityBackgroundTint(Color(red: 0.04, green: 0.055, blue: 0.08))
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    PetAvatarBadge(petId: context.state.petId, size: 42)
                        .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(timerInterval: Date()...max(Date(), context.state.endDate), countsDown: true)
                        .font(.system(size: 20, weight: .bold))
                        .monospacedDigit()
                        .foregroundStyle(Color(red: 0.133, green: 0.773, blue: 0.545))
                        .frame(width: 64, alignment: .trailing)
                        .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(context.attributes.taskName)
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(.white)
                            .lineLimit(1)
                        Text(context.attributes.presetName)
                            .font(.system(size: 11, weight: .medium))
                            .foregroundStyle(.white.opacity(0.65))
                            .lineLimit(1)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack(spacing: 6) {
                        Image(systemName: context.state.shieldActive ? "shield.lefthalf.filled" : "pawprint.fill")
                            .font(.system(size: 11, weight: .semibold))
                            .foregroundStyle(Color(red: 0.133, green: 0.773, blue: 0.545))
                        Text(context.state.petName)
                            .font(.system(size: 12, weight: .medium))
                            .foregroundStyle(.white.opacity(0.8))
                        Spacer()
                    }
                    .padding(.horizontal, 8)
                    .padding(.top, 2)
                }
            } compactLeading: {
                PetAvatarBadge(petId: context.state.petId, size: 22)
            } compactTrailing: {
                Text(timerInterval: Date()...max(Date(), context.state.endDate), countsDown: true)
                    .font(.system(size: 12, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(Color(red: 0.133, green: 0.773, blue: 0.545))
                    .frame(width: 44, alignment: .trailing)
            } minimal: {
                PetAvatarBadge(petId: context.state.petId, size: 22)
            }
            .widgetURL(URL(string: "popout://focus"))
            .keylineTint(Color(red: 0.133, green: 0.773, blue: 0.545))
        }
    }
}

private struct PetAvatarBadge: View {
    let petId: String
    let size: CGFloat

    var body: some View {
        let knownIds: Set<String> = ["pip", "miso", "ollie", "boba", "kero", "bitty", "byte", "nori", "kuma", "axo"]
        let pixelIds: Set<String> = ["bitty", "byte", "nori"]
        let validId = knownIds.contains(petId) ? petId : "pip"
        if let path = Bundle.main.path(forResource: "avatar", ofType: "png", inDirectory: "Pets/\(validId)"),
           let uiImage = UIImage(contentsOfFile: path) {
            Image(uiImage: uiImage)
                .interpolation(pixelIds.contains(validId) ? .none : .high)
                .resizable()
                .scaledToFit()
                .frame(width: size, height: size)
        } else {
            Image(systemName: "pawprint.fill")
                .font(.system(size: size * 0.55, weight: .semibold))
                .foregroundStyle(Color(red: 0.133, green: 0.773, blue: 0.545))
                .frame(width: size, height: size)
        }
    }
}
