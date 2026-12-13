# pop_OUT for iOS

Native **SwiftUI** iOS companion for `pop_OUT` (iOS 17+, 100% local & offline, zero network calls, zero analytics, MIT open source).

## Highlights

- **100% Local & Offline:** Zero network clients, zero telemetry, atomic on-device JSON persistence in `Application Support/pop_OUT`.
- **Dynamic Island & Lock Screen Live Activities (`PopOutWidgets`):** Displays Pip, Miso, or Ollie alongside your live OS-driven countdown timer and progress bar (`Text(timerInterval:)` and `ProgressView(timerInterval:)`, zero background app CPU) and active shield indicator while you work in other apps. **5m Break**, **Resume** and **End Session** buttons work right from the Lock Screen and the expanded Dynamic Island: they are App Intents (`LiveActivityIntent`) that iOS runs inside pop_OUT without opening it, and they do exactly what the app's own buttons do.
- **Native Apple Screen Time Shield (`FamilyControls` + `ManagedSettings`):** On signed physical iPhones with Apple's Family Controls capability, users pick distracting apps/categories/websites natively via `FamilyActivityPicker` and shield them during focus blocks, lifting every shield instantly on Stop or Emergency Restore. A tiny Screen Time monitor extension (`PopOutMonitor`) puts them back when a break ends and lifts them at the end of the session, even if the app is suspended or closed; iOS wakes it, nothing runs in the background. Protects Phone, Messages, Settings, Emergency, localhost, and RFC1918 LAN IPs.
- **Native Apple HIG UI:** Continuous squircle corners, single locked accent per curated theme (`Obsidian`, `Paper`, `Forest`, `Sakura`, `Auto`), SF Symbols exclusively (zero emoji in chrome), `.monospacedDigit()` tabular timers, Reduce Motion support, native `PhotosPicker` for custom 4×5 PNG sprite sheets, and full haptics.
- **Sessions survive the app being closed:** The running session is saved with the rest of your data. Time is worked out from timestamps, so reopening the app (even after iOS ended it) continues or completes the session with the right focus time, and breaks never count as focus.
- **One tap to the next step:** The "Goal reached" alert has two buttons. **5-min break** works right from the alert, without opening the app, and reminds you when the rest is over. **Another round** opens the app and starts the same session again. The "rest is over" reminder has the same two buttons.
- **5 Major World Languages:** English (`en`), Simplified Chinese (`zh`), Spanish (`es`), Arabic (`ar` with automatic right-to-left layout), and French (`fr`).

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
