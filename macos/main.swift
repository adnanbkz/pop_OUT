import AppKit
import WebKit

@MainActor
final class Desktop: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    private let workspace = NSWorkspace.shared
    private let page = Bundle.main.url(forResource: "index", withExtension: "html")!
    private let directory = URL.applicationSupportDirectory.appendingPathComponent(Bundle.main.bundleIdentifier!)
    private let keys = ["settings", "session", "today"]
    private var window: NSWindow!
    private var web: WKWebView!
    private var revision = 0
    private var lastApp: String?
    private var sleeping = false
    private var screensAsleep = false
    private var switchedOut = false
    private var attention: Int?
    private var quitting = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "desktop")
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 510, height: 800),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "pop_OUT Mac"
        window.contentMinSize = NSSize(width: 320, height: 480)
        window.delegate = self
        window.contentView = web
        window.center()
        let menu = NSMenu()
        let main = NSMenu()
        main.addItem(withTitle: "Quit pop_OUT Mac", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        menu.addItem(withTitle: "", action: nil, keyEquivalent: "").submenu = main
        let edit = NSMenu(title: "Edit")
        for (name, key) in [("Undo", "z"), ("Cut", "x"), ("Copy", "c"), ("Paste", "v"), ("Select All", "a")] {
            let action = name.prefix(1).lowercased() + name.dropFirst().replacingOccurrences(of: " ", with: "") + ":"
            edit.addItem(withTitle: name, action: NSSelectorFromString(action), keyEquivalent: key)
        }
        menu.addItem(withTitle: "", action: nil, keyEquivalent: "").submenu = edit
        NSApp.mainMenu = menu
        for name in [NSWorkspace.didActivateApplicationNotification, NSWorkspace.didLaunchApplicationNotification,
                     NSWorkspace.didTerminateApplicationNotification, NSWorkspace.willSleepNotification,
                     NSWorkspace.didWakeNotification, NSWorkspace.screensDidSleepNotification,
                     NSWorkspace.screensDidWakeNotification, NSWorkspace.sessionDidResignActiveNotification,
                     NSWorkspace.sessionDidBecomeActiveNotification] {
            workspace.notificationCenter.addObserver(self, selector: #selector(changed(_:)), name: name, object: nil)
        }
        web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url == page && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }

    private func snapshot() -> [String: Any] {
        let own = Bundle.main.bundleIdentifier
        let open = workspace.runningApplications.filter { $0.activationPolicy == .regular }
            .compactMap(\.bundleIdentifier).filter { $0 != own }
        let front = workspace.frontmostApplication?.bundleIdentifier
        let active = front == own ? nil : front
        if let active { lastApp = active }
        revision += 1
        return ["revision": revision, "backend": "macos", "available": true,
                "active": active as Any? ?? NSNull(), "lastExternal": lastApp as Any? ?? NSNull(),
                "openApps": Set(open).sorted(), "idle": false, "idleAvailable": false,
                "locked": sleeping || screensAsleep || switchedOut]
    }

    @objc private func changed(_ note: Notification) {
        switch note.name {
        case NSWorkspace.willSleepNotification: sleeping = true
        case NSWorkspace.didWakeNotification: sleeping = false
        case NSWorkspace.screensDidSleepNotification: screensAsleep = true
        case NSWorkspace.screensDidWakeNotification: screensAsleep = false
        case NSWorkspace.sessionDidResignActiveNotification: switchedOut = true
        case NSWorkspace.sessionDidBecomeActiveNotification: switchedOut = false
        default: break
        }
        web.callAsyncJavaScript("window.desktopEvent?.('active-app', state)",
                                arguments: ["state": snapshot()], in: nil, in: .page, completionHandler: nil)
    }

    private func file(_ key: String) -> URL { directory.appendingPathComponent(key + ".json") }

    private func save(_ args: [String: Any]) throws {
        guard let key = args["name"] as? String, keys.contains(key) else { throw CocoaError(.fileWriteInvalidFileName) }
        let target = file(key)
        if args["value"] is NSNull {
            if FileManager.default.fileExists(atPath: target.path) { try FileManager.default.removeItem(at: target) }
            return
        }
        guard let text = args["value"] as? String, text.utf8.count <= 1 << 20 else {
            throw CocoaError(.fileWriteUnknown)
        }
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true,
                                                attributes: [.posixPermissions: 0o700])
        try Data(text.utf8).write(to: target, options: .atomic)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, web.url == page, let body = message.body as? [String: Any],
              let args = body["args"] as? [String: Any] else { return replyHandler(nil, "Invalid request") }
        switch body["command"] as? String {
        case "focus_snapshot": return replyHandler(snapshot(), nil)
        case "app_info":
            let requested = Set(args["ids"] as? [String] ?? [])
            let names = workspace.runningApplications.compactMap { app -> [String: String]? in
                guard let id = app.bundleIdentifier, requested.contains(id), let name = app.localizedName else { return nil }
                return ["id": id, "name": name]
            }
            return replyHandler(names, nil)
        case "load_state":
            var saved = [String: String]()
            for key in keys { saved[key] = try? String(contentsOf: file(key), encoding: .utf8) }
            return replyHandler(saved, nil)
        case "save_state":
            do { try save(args) } catch { return replyHandler(nil, "Could not save local state") }
        case "title": window.title = args["title"] as? String ?? "pop_OUT Mac"
        case "notify":
            // A Dock badge needs no notification permission and keeps the task private.
            NSApp.dockTile.badgeLabel = "!"
            return replyHandler(1, nil)
        case "close_notification": NSApp.dockTile.badgeLabel = nil
        case "attention":
            if let attention { NSApp.cancelUserAttentionRequest(attention) }
            attention = args["wanted"] as? Bool == true ? NSApp.requestUserAttention(.informationalRequest) : nil
            if attention == nil { NSApp.dockTile.badgeLabel = nil }
        default: return replyHandler(nil, "Unsupported command")
        }
        replyHandler(NSNull(), nil)
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if !quitting {
            quitting = true
            web.callAsyncJavaScript("await window.desktopEvent?.('close')", arguments: [:], in: nil, in: .page) { _ in
                sender.reply(toApplicationShouldTerminate: true)
            }
        }
        return .terminateLater
    }
}

umask(0o077)
let app = NSApplication.shared
let desktop = Desktop()
app.delegate = desktop
app.setActivationPolicy(.regular)
app.run()
