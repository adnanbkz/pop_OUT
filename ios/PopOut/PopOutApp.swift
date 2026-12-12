import PopOutCore
import SwiftUI

@main
struct PopOutApp: App {
    @StateObject private var runtime = AppRuntime()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootContainerView(runtime: runtime)
                // initial: true, so a launch straight into the foreground starts the clock too.
                .onChange(of: scenePhase, initial: true) { _, phase in
                    runtime.handleScenePhaseChange(phase)
                }
                // Tapping the Live Activity opens popout://focus.
                .onOpenURL { url in
                    if url.scheme == "popout" { runtime.selectedTab = .focus }
                }
        }
    }
}

private struct RootContainerView: View {
    @ObservedObject var runtime: AppRuntime
    @Environment(\.colorScheme) private var systemScheme
    @State private var showCapabilitiesSheet = false

    private var resolvedPalette: PopOutPalette {
        PopOutPalettes.resolve(runtime.state.settings.theme, systemScheme: systemScheme)
    }

    private var preferredScheme: ColorScheme? {
        switch runtime.state.settings.theme {
        case .auto: return nil
        case .obsidian, .forest: return .dark
        case .paper, .sakura: return .light
        }
    }

    var body: some View {
        let lang = runtime.state.settings.lang
        let palette = resolvedPalette

        TabView(selection: $runtime.selectedTab) {
            FocusView(runtime: runtime, showPermissionsSheet: $showCapabilitiesSheet)
                .tag(AppTab.focus)
                .tabItem {
                    Label(I18n.t(lang, "nav_focus"), systemImage: "timer")
                }

            PresetsView(runtime: runtime)
                .tag(AppTab.presets)
                .tabItem {
                    Label(I18n.t(lang, "nav_presets"), systemImage: "shield.lefthalf.filled")
                }

            PetsView(runtime: runtime)
                .tag(AppTab.pets)
                .tabItem {
                    Label(I18n.t(lang, "nav_pets"), systemImage: "pawprint.fill")
                }

            InsightsView(runtime: runtime)
                .tag(AppTab.insights)
                .tabItem {
                    Label(I18n.t(lang, "nav_insights"), systemImage: "chart.bar.fill")
                }

            SettingsView(runtime: runtime)
                .tag(AppTab.settings)
                .tabItem {
                    Label(I18n.t(lang, "nav_settings"), systemImage: "gearshape.fill")
                }
        }
        .tint(palette.accent)
        .environment(\.palette, palette)
        .environment(\.appLang, lang)
        .environment(\.layoutDirection, lang.isRtl ? .rightToLeft : .leftToRight)
        .preferredColorScheme(preferredScheme)
        .sheet(isPresented: $showCapabilitiesSheet) {
            NavigationStack {
                VStack(spacing: 12) {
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
                    Spacer()
                }
                .padding(20)
                .background(palette.surface.ignoresSafeArea())
                .navigationTitle(I18n.t(lang, "settings_permissions"))
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button(I18n.t(lang, "done")) { showCapabilitiesSheet = false }
                            .foregroundStyle(palette.accent)
                    }
                }
            }
            .environment(\.palette, palette)
            .environment(\.appLang, lang)
            .environment(\.layoutDirection, lang.isRtl ? .rightToLeft : .leftToRight)
            .preferredColorScheme(preferredScheme)
            .presentationDetents([.height(340)])
            .presentationDragIndicator(.visible)
        }
    }
}
