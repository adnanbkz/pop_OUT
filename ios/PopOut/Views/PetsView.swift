import PhotosUI
import PopOutCore
import SwiftUI
import UIKit

struct PetsView: View {
    let runtime: AppRuntime

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang

    @State private var previewMood: Mood = .idle
    @State private var selectedStyle: PetArtStyle? = nil
    @State private var pickedPhoto: PhotosPickerItem?
    @State private var copiedPrompt = false
    /// Why the picked picture can't be a pet (a string key), shown as an alert.
    @State private var importErrorKey: String?
    /// The imported pet whose "Delete" was chosen: ask before deleting it.
    @State private var pendingDelete: PetDescriptor?

    private var filteredPets: [PetDescriptor] {
        guard let selectedStyle else { return runtime.allPets }
        return runtime.allPets.filter { !$0.isBuiltIn || $0.style == selectedStyle }
    }

    private let styleOptions: [(PetArtStyle?, String)] = [
        (nil, "pet_style_all"),
        (.cozy, "pet_style_cozy"),
        (.pixel, "pet_style_pixel"),
        (.studio, "pet_style_studio")
    ]

    private let moodEntries: [(Mood, String)] = [
        (.idle, "mood_idle"),
        (.happy, "mood_happy"),
        (.alert, "mood_alert"),
        (.annoyed, "mood_annoyed"),
        (.celebrate, "mood_celebrate")
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(I18n.t(lang, "nav_pets"))
                    .scaledFont(26, weight: .bold)
                    .foregroundStyle(palette.textPrimary)

                // Interactive 5-Mood Stage Card
                VStack(spacing: 12) {
                    PetSpriteView(
                        pet: runtime.activePet,
                        customURL: runtime.customSpriteURL(for: runtime.activePet),
                        mood: previewMood,
                        size: 136,
                        draggable: runtime.settings.floatingPetEnabled
                    ) {
                        runtime.triggerSelectionHaptic()
                    }

                    Text("\(runtime.activePet.name) · \(I18n.t(lang, runtime.activePet.taglineKey))")
                        .scaledFont(15, weight: .semibold)
                        .foregroundStyle(palette.textPrimary)

                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
                            ForEach(moodEntries, id: \.0.id) { entry in
                                let active = previewMood == entry.0
                                Button {
                                    runtime.triggerSelectionHaptic()
                                    previewMood = entry.0
                                } label: {
                                    Text(I18n.t(lang, entry.1))
                                        .scaledFont(12, weight: .semibold)
                                        .foregroundStyle(active ? palette.onAccent : palette.textSecondary)
                                        .padding(.horizontal, 12)
                                        .frame(minHeight: 34)
                                        .background(Capsule().fill(active ? palette.accent : palette.surfaceElevated))
                                }
                                .buttonStyle(.plain)
                                .accessibilityAddTraits(active ? .isSelected : [])
                            }
                        }
                    }
                }
                .padding(16)
                .frame(maxWidth: .infinity)
                .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(palette.border, lineWidth: 1))

                // Companion Art Style Filter Pills (All / Cozy / Pixel 16-bit / Studio 2D)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(styleOptions, id: \.1) { entry in
                            let active = selectedStyle == entry.0
                            Button {
                                runtime.triggerSelectionHaptic()
                                selectedStyle = entry.0
                            } label: {
                                Text(I18n.t(lang, entry.1))
                                    .scaledFont(13, weight: .semibold)
                                    .foregroundStyle(active ? palette.onAccent : palette.textPrimary)
                                    .padding(.horizontal, 14)
                                    .frame(minHeight: 38)
                                    .background(Capsule().fill(active ? palette.accent : palette.surface))
                                    .overlay(Capsule().strokeBorder(active ? palette.accent : palette.border, lineWidth: 1))
                            }
                            .buttonStyle(.plain)
                            .accessibilityAddTraits(active ? .isSelected : [])
                        }
                    }
                }

                // Companion Selector 2-Col Grid
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                    ForEach(filteredPets) { pet in
                        let selected = pet.id == runtime.activePet.id
                        Button {
                            runtime.triggerSelectionHaptic()
                            runtime.updateSettings { $0.petId = pet.id }
                        } label: {
                            ZStack(alignment: .topTrailing) {
                                VStack(spacing: 4) {
                                    // Only the chosen pet moves; the others are small stills,
                                    // so the grid doesn't decode ten sheets and run ten timers.
                                    PetSpriteView(
                                        pet: pet,
                                        customURL: runtime.customSpriteURL(for: pet),
                                        mood: selected ? .happy : .idle,
                                        size: 80,
                                        animated: selected
                                    )
                                    Text(pet.name)
                                        .scaledFont(15, weight: .semibold)
                                        .foregroundStyle(palette.textPrimary)
                                        .lineLimit(1)
                                        .minimumScaleFactor(0.7)
                                    // Muted gray is too faint on the green of a chosen card
                                    // in the dark themes; secondary gray stays readable there.
                                    Text(I18n.t(lang, pet.taglineKey))
                                        .scaledFont(11, weight: .medium)
                                        .foregroundStyle(selected ? palette.textSecondary : palette.textMuted)
                                        .lineLimit(1)
                                        .minimumScaleFactor(0.7)
                                }
                                .frame(maxWidth: .infinity)
                                .padding(12)

                                if selected {
                                    Image(systemName: "checkmark.circle.fill")
                                        .font(.system(size: 18, weight: .semibold))
                                        .foregroundStyle(palette.accent)
                                        .padding(10)
                                }
                            }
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
                        // Imported pets can be deleted (long press, or a VoiceOver action).
                        .contextMenu {
                            if !pet.isBuiltIn {
                                Button(role: .destructive) {
                                    pendingDelete = pet
                                } label: {
                                    Label(I18n.t(lang, "pets_delete"), systemImage: "trash")
                                }
                            }
                        }
                    }
                }
                .confirmationDialog(
                    I18n.t(lang, "pets_delete_title").replacingOccurrences(of: "{name}", with: pendingDelete?.name ?? ""),
                    isPresented: Binding(
                        get: { pendingDelete != nil },
                        set: { if !$0 { pendingDelete = nil } }
                    ),
                    titleVisibility: .visible,
                    presenting: pendingDelete
                ) { pet in
                    Button(I18n.t(lang, "presets_delete"), role: .destructive) { runtime.deleteCustomPet(pet.id) }
                    Button(I18n.t(lang, "cancel"), role: .cancel) {}
                } message: { _ in
                    Text(I18n.t(lang, "pets_delete_message"))
                }

                // Dynamic Island + Draggable Pet Native Controls
                VStack(spacing: 14) {
                    Toggle(isOn: Binding(
                        get: { runtime.settings.liveActivityEnabled },
                        set: { val in runtime.updateSettings { $0.liveActivityEnabled = val } }
                    )) {
                        Text(I18n.t(lang, "pets_island_title"))
                            .scaledFont(15, weight: .medium)
                            .foregroundStyle(palette.textPrimary)
                    }
                    .tint(palette.accent)

                    Divider().overlay(palette.border)

                    Toggle(isOn: Binding(
                        get: { runtime.settings.floatingPetEnabled },
                        set: { val in runtime.updateSettings { $0.floatingPetEnabled = val } }
                    )) {
                        Text(I18n.t(lang, "pets_floating_title"))
                            .scaledFont(15, weight: .medium)
                            .foregroundStyle(palette.textPrimary)
                    }
                    .tint(palette.accent)
                }
                .padding(16)
                .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(palette.border, lineWidth: 1))

                // Native System PhotosPicker for Custom 4x5 Sprite Import + AI Prompt Copy
                HStack(spacing: 10) {
                    PhotosPicker(selection: $pickedPhoto, matching: .images) {
                        HStack(spacing: 6) {
                            Image(systemName: "photo.badge.plus")
                                .font(.system(size: 15, weight: .semibold))
                            Text(I18n.t(lang, "pets_import"))
                                .scaledFont(13, weight: .semibold)
                                .lineLimit(1)
                                .minimumScaleFactor(0.7)
                        }
                        .foregroundStyle(palette.textPrimary)
                        .frame(maxWidth: .infinity)
                        .frame(minHeight: 48)
                        .background(Capsule().fill(palette.surfaceElevated))
                        .overlay(Capsule().strokeBorder(palette.border, lineWidth: 1))
                    }
                    .onChange(of: pickedPhoto) { _, item in
                        guard let item else { return }
                        Task {
                            if let data = try? await item.loadTransferable(type: Data.self) {
                                importErrorKey = runtime.importCustomSprite(data: data)?.messageKey
                            } else {
                                importErrorKey = "pets_err_unreadable"
                            }
                            pickedPhoto = nil
                        }
                    }

                    Button {
                        UIPasteboard.general.string = AppCatalog.spriteAiPrompt
                        copiedPrompt = true
                        runtime.triggerSelectionHaptic()
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: copiedPrompt ? "checkmark" : "doc.on.doc")
                                .font(.system(size: 14, weight: .semibold))
                            Text(I18n.t(lang, copiedPrompt ? "pets_copied" : "pets_copy_prompt"))
                                .scaledFont(13, weight: .semibold)
                                .lineLimit(1)
                                .minimumScaleFactor(0.7)
                        }
                        .foregroundStyle(palette.textPrimary)
                        .frame(maxWidth: .infinity)
                        .frame(minHeight: 48)
                        .background(Capsule().fill(palette.surfaceElevated))
                        .overlay(Capsule().strokeBorder(palette.border, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 24)
        }
        .background(palette.bg.ignoresSafeArea())
        .alert(
            I18n.t(lang, "pets_err_title"),
            isPresented: Binding(
                get: { importErrorKey != nil },
                set: { if !$0 { importErrorKey = nil } }
            )
        ) {
            Button(I18n.t(lang, "done"), role: .cancel) {}
        } message: {
            Text(I18n.t(lang, importErrorKey ?? "pets_err_unreadable"))
        }
    }
}
