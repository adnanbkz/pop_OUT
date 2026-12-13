import PopOutCore

/// The widget's side of the Live Activity buttons. The widget only draws them; iOS runs their
/// intents inside the app, whose own LiveActivityButtonHost (in PopOutApp.swift) does the work.
enum LiveActivityButtonHost {
    @MainActor
    static func run(_ action: LiveActivityAction) async {}
}
