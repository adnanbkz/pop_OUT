# pop_OUT for iOS

Native **SwiftUI** iOS companion for `pop_OUT` (iOS 17+, 100% local & offline, zero network calls, zero analytics, MIT open source).

## Highlights

- **100% Local & Offline:** Zero network clients, zero telemetry, atomic on-device JSON persistence in `Application Support/pop_OUT`. A data file that can't be read at all is set aside (at most three copies) instead of overwritten. If only part of it is damaged, the readable parts load and the next save drops the damaged part, with no copy kept. **Reset statistics**, deleting a profile and deleting a pet also delete the set-aside copies. Pictures no saved pet uses are deleted at launch, or with the set-aside copy that may still need them, so nothing erased stays behind. If a save fails (a full iPhone), the app says so until one works.
- **Dynamic Island & Lock Screen Live Activities (`PopOutWidgets`):** Displays Pip, Miso, or Ollie alongside your live OS-driven countdown timer and progress bar (`Text(timerInterval:)` and `ProgressView(timerInterval:)`, zero background app CPU) and active shield indicator while you work in other apps. **5m Break**, **Resume** and **End Session** buttons work right from the Lock Screen and the expanded Dynamic Island: they are App Intents (`LiveActivityIntent`) that iOS runs inside pop_OUT without opening it, and they do exactly what the app's own buttons do. During a break the big countdown is the focus time left, standing still until the break ends (like the app's clock), with the break's own minutes next to **Break**. At the goal iOS turns the activity into **Goal reached** by itself, even if pop_OUT sleeps through the break and the rest of the session: iOS redraws a Live Activity on its own only once per update, so that one redraw is kept for the goal.
- **What iOS allows, said plainly:** iOS doesn't let an app see which app is in use, so on iPhone pop_OUT is a focus timer with optional Screen Time shields. It can't notice drifting or nudge you back the way the desktop and Android apps do, and the app says so on first launch and in the shield info.
- **Native Apple Screen Time Shield (`FamilyControls` + `ManagedSettings`):** On signed physical iPhones with Apple's Family Controls capability, each profile picks its own apps, categories and websites in Apple's `FamilyActivityPicker`. **Timer only** shields nothing, **App Shield** covers the picked apps, and **Strict Shield** covers every app and site except the ones the profile allows. Ending a session or Emergency Restore lifts every shield at once, and emergency calls always work. A tiny Screen Time monitor extension (`PopOutMonitor`) puts the shields back when a break ends and lifts them at the end of the session, even if the app is suspended or closed; iOS wakes it, nothing runs in the background.
- **Native Apple HIG UI:** Continuous squircle corners, single locked accent per curated theme (`Obsidian`, `Paper`, `Forest`, `Sakura`, `Auto`), SF Symbols exclusively (zero emoji in chrome), `.monospacedDigit()` tabular timers, Reduce Motion support, native `PhotosPicker` for custom 4×5 PNG sprite sheets, and full haptics.
- **Accessible:** text grows with the iPhone's text size (Dynamic Type, up to the larger accessibility sizes), every control has a VoiceOver name and says when it is selected, the pet can be patted with VoiceOver, the Insights bars read their minutes, and every text color reaches WCAG AA contrast in all four themes (a test checks it).
- **Sessions survive the app being closed:** The running session is saved with the rest of your data. Time is worked out from timestamps, so reopening the app (even after iOS ended it) continues or completes the session with the right focus time, and breaks never count as focus. A session that reaches its goal while the app is closed stays in the data file until pop_OUT runs again (you open it, or tap a button on its alert or Lock Screen), which completes and removes it at once: the Screen Time monitor can't reach the app's storage without an App Group.
- **One tap to the next step:** The "Goal reached" alert has two buttons. **5-min break** works right from the alert, without opening the app, and reminds you when the rest is over. **Another round** opens the app and starts the same session again. The "rest is over" reminder has the same two buttons.
- **5 Major World Languages:** English (`en`), Simplified Chinese (`zh`), Spanish (`es`), Arabic (`ar` with automatic right-to-left layout), and French (`fr`). The app's text lives in `PopOutCore/Sources/PopOutCore/I18n.swift`; the names iOS keeps for the Live Activity buttons are in `PopOutWidgets/LiveActivityIntents.xcstrings`.

## Build & Test

```bash
# Pure Swift core unit tests
cd ios/PopOutCore
swift test

# Compile the iOS app with its Live Activity widget and Screen Time monitor extensions for Simulator
xcodebuild -project ios/PopOut.xcodeproj \
  -scheme PopOut \
  -sdk iphonesimulator \
  -configuration Debug \
  CODE_SIGNING_ALLOWED=NO \
  build

# App tests (PopOutTests): alert buttons, Live Activity content, saving and restoring a session.
# They run inside the app, so they need a simulator; pick any iPhone from `xcrun simctl list devices`.
xcodebuild -project ios/PopOut.xcodeproj \
  -scheme PopOut \
  -destination 'platform=iOS Simulator,name=iPhone 16' \
  CODE_SIGNING_ALLOWED=NO \
  test
```

The session rules (start, breaks, saving, what to do after a relaunch) live in `PopOutCore` as `SessionFlow`, so
`swift test` covers them without a simulator. The app only carries out the commands they return.

Open `ios/PopOut.xcodeproj` in Xcode and press **Run** to use the Simulator. No Apple team is needed for that.

## Signing for a real iPhone

The repository carries no Apple team, so forks and CI build without one.

1. Copy `ios/Config/Signing.local.xcconfig.example` to `ios/Config/Signing.local.xcconfig` and set
   `DEVELOPMENT_TEAM` to your Team ID. The file is git-ignored.
2. The app and its monitor extension already ask for the **Family Controls** capability
   (`PopOut/PopOut.entitlements`, `PopOutMonitor/PopOutMonitor.entitlements`), which Screen Time shielding
   needs. Development builds on your own iPhone work with any paid developer account.
3. TestFlight and the App Store also need Apple to approve the **Family Controls (Distribution)**
   entitlement for **both** `io.github.adnanbkz.popout` and `io.github.adnanbkz.popout.monitor`. Request it
   from the Apple Developer site for each bundle ID; approval is manual.

## Store checks

`ios/scripts/check-store-readiness.sh path/to/PopOut.app` checks the things App Store Connect rejects on upload,
such as an icon with an alpha channel or a missing privacy manifest. CI runs it on the Release build.
