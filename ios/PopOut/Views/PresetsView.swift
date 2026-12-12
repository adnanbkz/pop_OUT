import PopOutCore
import SwiftUI
#if canImport(FamilyControls)
import FamilyControls
#endif

private enum AppListTarget: Identifiable {
    case allow
    case distract
    case block

    var id: Self { self }
}

struct PresetsView: View {
    @ObservedObject var runtime: AppRuntime

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang

    @State private var pickerTarget: AppListTarget?
    @State private var showIpSheet = false
    @State private var showSafetyAlert = false
    @State private var showNewProfileSheet = false
    @State private var showFamilyPicker = false
    /// A profile tapped during a session: ask whether the session should move to it.
    @State private var pendingSessionSwitch: Preset?

    private var activePreset: Preset { runtime.activePreset }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                // Header
                HStack {
                    Text(I18n.t(lang, "nav_presets"))
                        .font(.system(size: 26, weight: .bold))
                        .foregroundStyle(palette.textPrimary)
                    Spacer()
                    if runtime.state.presets.count > 1 && activePreset.id.hasPrefix("custom_") {
                        Button(role: .destructive) {
                            runtime.deletePreset(activePreset.id)
                        } label: {
                            Image(systemName: "trash")
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundStyle(palette.danger)
                                .frame(width: 44, height: 44)
                        }
                        .buttonStyle(.plain)
                    }
                }

                // Profile Selector Strip + "+" Pill
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(runtime.state.presets) { preset in
                            let selected = preset.id == activePreset.id
                            Button {
                                runtime.triggerSelectionHaptic()
                                if runtime.session.active && preset.id != runtime.session.presetId {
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
                                        .font(.system(size: 13, weight: .semibold))
                                        .foregroundStyle(selected ? palette.onAccent : palette.textPrimary)
                                }
                                .padding(.horizontal, 14)
                                .frame(height: 44)
                                .background(Capsule().fill(selected ? palette.accent : palette.surface))
                                .overlay(Capsule().strokeBorder(selected ? palette.accent : palette.border, lineWidth: 1))
                            }
                            .buttonStyle(.plain)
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

                // ULTRA-VISUAL FOCUS SHIELD SELECTOR (3 Centered Icon-Orb Tiles, ZERO paragraphs underneath!)
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text(I18n.t(lang, "presets_shield_title"))
                            .font(.system(size: 16, weight: .semibold))
                            .foregroundStyle(palette.textPrimary)
                        Spacer()
                        Button {
                            showSafetyAlert = true
                        } label: {
                            Image(systemName: "info.circle")
                                .font(.system(size: 16, weight: .medium))
                                .foregroundStyle(palette.textMuted)
                                .frame(width: 36, height: 36)
                        }
                        .buttonStyle(.plain)
                    }

                    HStack(spacing: 10) {
                        ShieldOrbCard(
                            symbol: "bell.badge.fill",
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
                            if !runtime.screenTime.authorized && !runtime.screenTime.requiresPhysicalDeviceProvisioning {
                                runtime.screenTime.requestAuthorization()
                            }
                        }
                    }

                    // Native iOS FamilyActivityPicker trigger when Screen Time is authorized on physical device
                    if runtime.screenTime.authorized && activePreset.blockMode != .gentle {
                        Button {
                            showFamilyPicker = true
                        } label: {
                            HStack(spacing: 8) {
                                Image(systemName: "apps.iphone.badge.plus")
                                    .font(.system(size: 15, weight: .semibold))
                                Text(I18n.t(lang, "presets_screentime_picker"))
                                    .font(.system(size: 13, weight: .semibold))
                                Spacer()
                                Text("\(runtime.screenTime.selectedNativeCount)")
                                    .font(.system(size: 12, weight: .bold))
                                    .monospacedDigit()
                                    .padding(.horizontal, 9)
                                    .padding(.vertical, 3)
                                    .background(Capsule().fill(palette.surface))
                            }
                            .foregroundStyle(palette.accent)
                            .padding(.horizontal, 14)
                            .frame(height: 44)
                            .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(palette.accentContainer))
                        }
                        .buttonStyle(.plain)
                    }
                }

                // 3-Column Visual Launchpad App Grids
                VisualAppGridCard(
                    title: I18n.t(lang, "presets_allow_apps"),
                    symbol: "checkmark.shield.fill",
                    tint: palette.accent,
                    bundles: activePreset.allowApps,
                    onAdd: { pickerTarget = .allow },
                    onRemove: { b in
                        runtime.updatePreset(activePreset.id) { $0.allowApps.removeAll { $0 == b } }
                    }
                )

                VisualAppGridCard(
                    title: I18n.t(lang, "presets_distract_apps"),
                    symbol: "exclamationmark.triangle.fill",
                    tint: palette.warning,
                    bundles: activePreset.distractApps,
                    onAdd: { pickerTarget = .distract },
                    onRemove: { b in
                        runtime.updatePreset(activePreset.id) { $0.distractApps.removeAll { $0 == b } }
                    }
                )

                VisualAppGridCard(
                    title: I18n.t(lang, "presets_block_apps"),
                    symbol: "hand.raised.app.fill",
                    tint: palette.danger,
                    bundles: activePreset.blockApps,
                    onAdd: { pickerTarget = .block },
                    onRemove: { b in
                        runtime.updatePreset(activePreset.id) { $0.blockApps.removeAll { $0 == b } }
                    }
                )

                // Blocked Public IPs / CIDR Chips
                IpTokenCard(
                    title: I18n.t(lang, "presets_block_ips"),
                    items: activePreset.blockIps,
                    onAdd: { showIpSheet = true },
                    onRemove: { ip in
                        runtime.updatePreset(activePreset.id) { $0.blockIps.removeAll { $0 == ip } }
                    }
                )
            }
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 24)
        }
        .background(palette.bg.ignoresSafeArea())
        .sheet(item: $pickerTarget) { target in
            AppPickerSheet(
                target: target,
                preset: activePreset,
                onToggle: { bundleId in
                    runtime.updatePreset(activePreset.id) { p in
                        switch target {
                        case .allow: toggle(&p.allowApps, bundleId)
                        case .distract: toggle(&p.distractApps, bundleId)
                        case .block: toggle(&p.blockApps, bundleId)
                        }
                    }
                }
            )
            .presentationDetents([.medium, .large])
            .presentationDragIndicator(.visible)
        }
        .sheet(isPresented: $showIpSheet) {
            AddIpSheet(existing: activePreset.blockIps) { canonical in
                runtime.updatePreset(activePreset.id) { $0.blockIps.append(canonical) }
            }
            .presentationDetents([.height(280)])
            .presentationDragIndicator(.visible)
        }
        .sheet(isPresented: $showNewProfileSheet) {
            NewProfileSheet { name, iconKey in
                runtime.createPreset(name: name, iconKey: iconKey, accentHex: 0x22C58B)
            }
            .presentationDetents([.height(300)])
            .presentationDragIndicator(.visible)
        }
        .alert(I18n.t(lang, "shield_safety_title"), isPresented: $showSafetyAlert) {
            Button(I18n.t(lang, "done"), role: .cancel) {}
        } message: {
            Text(I18n.t(lang, "shield_safety_body"))
        }
        #if canImport(FamilyControls)
        .familyActivityPicker(
            isPresented: $showFamilyPicker,
            selection: Binding(
                get: { runtime.screenTime.activitySelection },
                set: { runtime.screenTime.activitySelection = $0 }
            )
        )
        .onChange(of: showFamilyPicker) { _, presented in
            if !presented {
                runtime.shieldSelectionChanged()
            }
        }
        #endif
    }

    private func toggle(_ list: inout [String], _ item: String) {
        if let idx = list.firstIndex(where: { $0.caseInsensitiveCompare(item) == .orderedSame }) {
            list.remove(at: idx)
        } else {
            list.append(item)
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
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(selected ? palette.textPrimary : palette.textSecondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
            }
            .frame(maxWidth: .infinity)
            .frame(height: 98)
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
    }
}

private struct VisualAppGridCard: View {
    let title: String
    let symbol: String
    let tint: Color
    let bundles: [String]
    let onAdd: () -> Void
    let onRemove: (String) -> Void

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang

    private let cols = [
        GridItem(.flexible(), spacing: 8),
        GridItem(.flexible(), spacing: 8),
        GridItem(.flexible(), spacing: 8)
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                HStack(spacing: 8) {
                    Image(systemName: symbol)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(tint)
                    Text(title)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(palette.textPrimary)
                    Text("\(bundles.count)")
                        .font(.system(size: 11, weight: .semibold))
                        .monospacedDigit()
                        .foregroundStyle(palette.textSecondary)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 2)
                        .background(Capsule().fill(palette.surfaceElevated))
                }
                Spacer()
                Button(action: onAdd) {
                    Image(systemName: "plus")
                        .font(.system(size: 15, weight: .bold))
                        .foregroundStyle(palette.accent)
                        .frame(width: 36, height: 36)
                        .background(Circle().fill(palette.accentContainer))
                }
                .buttonStyle(.plain)
            }

            if bundles.isEmpty {
                Text(I18n.t(lang, "presets_empty_apps"))
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(palette.textMuted)
            } else {
                LazyVGrid(columns: cols, spacing: 8) {
                    ForEach(bundles, id: \.self) { bundleId in
                        ZStack(alignment: .topTrailing) {
                            VStack(spacing: 6) {
                                AppIconTile(bundleId: bundleId, size: 40)
                                Text(AppCatalog.labelFor(bundleId))
                                    .font(.system(size: 11, weight: .medium))
                                    .foregroundStyle(palette.textPrimary)
                                    .lineLimit(1)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.top, 12)
                            .padding(.bottom, 9)
                            .padding(.horizontal, 6)
                            .background(
                                RoundedRectangle(cornerRadius: 14, style: .continuous)
                                    .fill(palette.surfaceElevated)
                            )

                            Button {
                                onRemove(bundleId)
                            } label: {
                                Image(systemName: "xmark")
                                    .font(.system(size: 9, weight: .bold))
                                    .foregroundStyle(palette.textMuted)
                                    .frame(width: 20, height: 20)
                                    .background(Circle().fill(palette.surface))
                            }
                            .buttonStyle(.plain)
                            .padding(5)
                        }
                    }
                }
            }
        }
        .padding(14)
        .background(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .fill(palette.surface)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .strokeBorder(palette.border, lineWidth: 1)
        )
    }
}

private struct IpTokenCard: View {
    let title: String
    let items: [String]
    let onAdd: () -> Void
    let onRemove: (String) -> Void

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                HStack(spacing: 8) {
                    Image(systemName: "network.badge.shield.half.filled")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(palette.danger)
                    Text(title)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(palette.textPrimary)
                    Text("\(items.count)")
                        .font(.system(size: 11, weight: .semibold))
                        .monospacedDigit()
                        .foregroundStyle(palette.textSecondary)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 2)
                        .background(Capsule().fill(palette.surfaceElevated))
                }
                Spacer()
                Button(action: onAdd) {
                    Image(systemName: "plus")
                        .font(.system(size: 15, weight: .bold))
                        .foregroundStyle(palette.accent)
                        .frame(width: 36, height: 36)
                        .background(Circle().fill(palette.accentContainer))
                }
                .buttonStyle(.plain)
            }

            if items.isEmpty {
                Text(I18n.t(lang, "presets_empty_ips"))
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(palette.textMuted)
            } else {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 130), spacing: 8)], alignment: .leading, spacing: 8) {
                    ForEach(items, id: \.self) { ip in
                        HStack(spacing: 6) {
                            Text(ip)
                                .font(.system(size: 12, weight: .semibold, design: .monospaced))
                                .foregroundStyle(palette.textPrimary)
                                .lineLimit(1)
                            Spacer(minLength: 2)
                            Button {
                                onRemove(ip)
                            } label: {
                                Image(systemName: "xmark")
                                    .font(.system(size: 10, weight: .bold))
                                    .foregroundStyle(palette.textMuted)
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(Capsule().fill(palette.surfaceElevated))
                        .overlay(Capsule().strokeBorder(palette.border, lineWidth: 1))
                    }
                }
            }
        }
        .padding(14)
        .background(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .fill(palette.surface)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .strokeBorder(palette.border, lineWidth: 1)
        )
    }
}

private struct AppPickerSheet: View {
    let target: AppListTarget
    let preset: Preset
    let onToggle: (String) -> Void

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang
    @Environment(\.dismiss) private var dismiss

    @State private var search: String = ""
    @State private var errorMsg: String?

    private var currentList: [String] {
        switch target {
        case .allow: return preset.allowApps
        case .distract: return preset.distractApps
        case .block: return preset.blockApps
        }
    }

    private var filteredApps: [CatalogApp] {
        let q = search.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if q.isEmpty { return AppCatalog.popularApps }
        return AppCatalog.popularApps.filter {
            $0.name.lowercased().contains(q) || $0.bundleId.lowercased().contains(q)
        }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 12) {
                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass")
                        .foregroundStyle(palette.textMuted)
                    TextField(
                        "",
                        text: $search,
                        prompt: Text(I18n.t(lang, "presets_search")).foregroundStyle(palette.textMuted)
                    )
                    .foregroundStyle(palette.textPrimary)
                    .onChange(of: search) { _, _ in errorMsg = nil }
                }
                .padding(.horizontal, 12)
                .frame(height: 44)
                .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(palette.surfaceElevated))

                if let errorMsg {
                    Text(errorMsg)
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(palette.danger)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }

                ScrollView {
                    LazyVStack(spacing: 8) {
                        ForEach(filteredApps) { app in
                            let added = currentList.contains { $0.caseInsensitiveCompare(app.bundleId) == .orderedSame }
                            Button {
                                if target == .block && ShieldValidator.isProtectedBundle(app.bundleId) {
                                    errorMsg = I18n.t(lang, "err_protected_pkg")
                                    return
                                }
                                errorMsg = nil
                                onToggle(app.bundleId)
                            } label: {
                                HStack(spacing: 12) {
                                    AppIconTile(bundleId: app.bundleId, size: 38)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(app.name)
                                            .font(.system(size: 15, weight: .semibold))
                                            .foregroundStyle(palette.textPrimary)
                                        Text(app.bundleId)
                                            .font(.system(size: 11, weight: .regular))
                                            .foregroundStyle(palette.textMuted)
                                            .lineLimit(1)
                                    }
                                    Spacer()
                                    Image(systemName: added ? "checkmark.circle.fill" : "plus.circle")
                                        .font(.system(size: 20, weight: .semibold))
                                        .foregroundStyle(added ? palette.accent : palette.textMuted)
                                }
                                .padding(.horizontal, 12)
                                .padding(.vertical, 10)
                                .background(
                                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                                        .fill(added ? palette.accentContainer : palette.surfaceElevated)
                                )
                            }
                            .buttonStyle(.plain)
                        }

                        let trimmed = search.trimmingCharacters(in: .whitespacesAndNewlines)
                        if trimmed.contains(".") && !filteredApps.contains(where: { $0.bundleId.caseInsensitiveCompare(trimmed) == .orderedSame }) {
                            Button {
                                if target == .block && ShieldValidator.isProtectedBundle(trimmed) {
                                    errorMsg = I18n.t(lang, "err_protected_pkg")
                                    return
                                }
                                onToggle(trimmed)
                                dismiss()
                            } label: {
                                Text("\(I18n.t(lang, "presets_custom_bundle")): \(trimmed)")
                                    .font(.system(size: 14, weight: .semibold))
                                    .foregroundStyle(palette.onAccent)
                                    .frame(maxWidth: .infinity)
                                    .frame(height: 46)
                                    .background(Capsule().fill(palette.accent))
                            }
                            .buttonStyle(.plain)
                            .padding(.top, 4)
                        }
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.top, 12)
            .background(palette.surface.ignoresSafeArea())
            .navigationTitle(I18n.t(lang, "presets_add_app"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(I18n.t(lang, "done")) { dismiss() }
                        .foregroundStyle(palette.accent)
                }
            }
        }
    }
}

private struct AddIpSheet: View {
    let existing: [String]
    let onAdded: (String) -> Void

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang
    @Environment(\.dismiss) private var dismiss

    @State private var input: String = ""
    @State private var errorMsg: String?

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 14) {
                TextField(
                    "",
                    text: $input,
                    prompt: Text(I18n.t(lang, "presets_ip_hint")).foregroundStyle(palette.textMuted)
                )
                .font(.system(size: 15, design: .monospaced))
                .foregroundStyle(palette.textPrimary)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .padding(.horizontal, 14)
                .frame(height: 48)
                .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(palette.surfaceElevated))
                .overlay(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .strokeBorder(errorMsg != nil ? palette.danger : palette.border, lineWidth: 1)
                )

                if let errorMsg {
                    Text(errorMsg)
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(palette.danger)
                }

                Button {
                    guard let valid = ShieldValidator.validatePublicIpOrCidr(input) else {
                        errorMsg = I18n.t(lang, "err_invalid_ip")
                        return
                    }
                    if existing.contains(where: { $0.caseInsensitiveCompare(valid.canonical) == .orderedSame }) {
                        errorMsg = I18n.t(lang, "err_duplicate")
                        return
                    }
                    onAdded(valid.canonical)
                    dismiss()
                } label: {
                    Text(I18n.t(lang, "add"))
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(palette.onAccent)
                        .frame(maxWidth: .infinity)
                        .frame(height: 48)
                        .background(Capsule().fill(palette.accent))
                }
                .buttonStyle(.plain)

                Spacer()
            }
            .padding(20)
            .background(palette.surface.ignoresSafeArea())
            .navigationTitle(I18n.t(lang, "presets_add_ip"))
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

private struct NewProfileSheet: View {
    let onCreate: (String, String) -> Void

    @Environment(\.palette) private var palette
    @Environment(\.appLang) private var lang
    @Environment(\.dismiss) private var dismiss

    @State private var name: String = ""
    @State private var iconKey: String = "code"
    private let icons = ["code", "work", "study", "writing", "bolt"]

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
                .frame(height: 48)
                .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(palette.surfaceElevated))

                HStack(spacing: 10) {
                    ForEach(icons, id: \.self) { key in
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
                    }
                }

                Button {
                    if !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        onCreate(name, iconKey)
                        dismiss()
                    }
                } label: {
                    Text(I18n.t(lang, "add"))
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(palette.onAccent)
                        .frame(maxWidth: .infinity)
                        .frame(height: 48)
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
