import AppIntents
import PopOutCore

// The Break, Resume and End buttons on the Lock Screen and in the Dynamic Island. This file is
// in both the app and the widget: the widget needs the types to draw the buttons, and iOS runs
// perform() inside the app (waking it in the background if needed), never in the widget. Each
// target has its own LiveActivityButtonHost; the app's one hands the tap to the session rules.
// Nothing here talks to a server: it is the same local session as the app's own buttons.

struct TakeBreakIntent: LiveActivityIntent {
    // Only for the system: these intents are hidden from Shortcuts and Spotlight.
    static let title: LocalizedStringResource = "Take a 5-minute break"
    static let isDiscoverable = false

    init() {}

    func perform() async throws -> some IntentResult {
        await LiveActivityButtonHost.run(.takeBreak)
        return .result()
    }
}

struct ResumeFocusIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Resume focus"
    static let isDiscoverable = false

    init() {}

    func perform() async throws -> some IntentResult {
        await LiveActivityButtonHost.run(.resume)
        return .result()
    }
}

struct EndSessionIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "End session"
    static let isDiscoverable = false

    init() {}

    func perform() async throws -> some IntentResult {
        await LiveActivityButtonHost.run(.end)
        return .result()
    }
}
