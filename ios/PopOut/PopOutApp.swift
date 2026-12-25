import PopOutCore
import SwiftUI
import UIKit
import UserNotifications

@main
struct PopOutApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootContainerView(runtime: appDelegate.runtime)
                // initial: true, so a launch straight into the foreground starts the clock too.
                .onChange(of: scenePhase, initial: true) { _, phase in
                    appDelegate.runtime.handleScenePhaseChange(phase)
                }
                // Tapping the Live Activity opens popout://focus.
                .onOpenURL { url in
                    if url.scheme == "popout" { appDelegate.runtime.selectedTab = .focus }
                }
        }
    }
}

/// Owns the runtime and answers taps on session alerts. iOS may launch pop_OUT in the background
/// just to handle "5-min break", before any window exists, and it creates the app delegate first.
@MainActor
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    /// The one runtime of the process. Static, so a Live Activity button that wakes the app
    /// reaches the same runtime whether or not the app delegate exists yet.
    static let sharedRuntime = AppRuntime(store: AppDelegate.launchStore())

    var runtime: AppRuntime { Self.sharedRuntime }

    /// The app's data folder. Debug builds can run on throwaway data instead, for UI tests:
    /// -popout-data <name> picks a folder, -popout-fresh empties it first (a first launch).
    private static func launchStore() -> LocalStore {
        #if DEBUG
        let args = ProcessInfo.processInfo.arguments
        if let i = args.firstIndex(of: "-popout-data"), i + 1 < args.count {
            let dir = FileManager.default.temporaryDirectory
                .appendingPathComponent("popout-\(args[i + 1])", isDirectory: true)
            if args.contains("-popout-fresh") { try? FileManager.default.removeItem(at: dir) }
            return LocalStore(directory: dir)
        }
        #endif
        return LocalStore()
    }

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        // Set before launch finishes, or a button tap that launched the app is lost.
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        SessionAlert.showsWhileAppIsOpen(id: notification.request.identifier) ? [.banner, .sound] : []
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse
    ) async {
        runtime.handleNotificationResponse(actionId: response.actionIdentifier)
        // "5-min break" runs in the background too: let the Live Activity catch up before
        // iOS suspends the app again.
        await runtime.liveActivity.settle()
    }
}

/// The app's side of the Break, Resume and End buttons on the Live Activity (see
/// LiveActivityIntents.swift). iOS runs them here, often with the app in the background.
enum LiveActivityButtonHost {
    @MainActor
    static func run(_ action: LiveActivityAction) async {
        await AppDelegate.sharedRuntime.handleLiveActivityAction(action)
    }
}

private struct RootContainerView: View {
    @Bindable var runtime: AppRuntime
    @Environment(\.colorScheme) private var systemScheme
    @State private var showCapabilitiesSheet = false

    private var resolvedPalette: PopOutPalette {
        PopOutPalettes.resolve(runtime.settings.theme, systemScheme: systemScheme)
    }

    private var preferredScheme: ColorScheme? {
        switch runtime.settings.theme {
        case .auto: return nil
        case .obsidian, .forest: return .dark
        case .paper, .sakura: return .light
        }
    }

    var body: some View {
        let lang = runtime.settings.lang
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
        // Until a save works again: nothing on the screen may look saved when it isn't.
        .safeAreaInset(edge: .top, spacing: 0) {
            if runtime.saveFailed {
                Label(I18n.t(lang, "save_failed"), systemImage: "exclamationmark.triangle.fill")
                    .scaledFont(13, weight: .semibold)
                    .foregroundStyle(palette.danger)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 20)
                    .padding(.vertical, 10)
                    .background(palette.surfaceElevated)
                    .accessibilityIdentifier("save-failed")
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
                    PermissionRows(runtime: runtime)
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
            .presentationDetents([.medium, .large])
            .presentationDragIndicator(.visible)
        }
        // Once, on the first launch (and once after updating): what pop_OUT can do on iPhone.
        .sheet(isPresented: Binding(
            get: { !runtime.settings.onboardingDone },
            set: { if !$0 { runtime.finishOnboarding() } }
        )) {
            OnboardingView(runtime: runtime)
                .environment(\.palette, palette)
                .environment(\.appLang, lang)
                .environment(\.layoutDirection, lang.isRtl ? .rightToLeft : .leftToRight)
                .preferredColorScheme(preferredScheme)
                .presentationDragIndicator(.visible)
        }
    }
}
