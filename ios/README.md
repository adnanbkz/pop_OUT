# pop_OUT for iOS

Native **SwiftUI** iOS companion for `pop_OUT` (iOS 17+, 100% local & offline, zero network calls, zero analytics, MIT open source).

## Highlights

- **100% Local & Offline:** Zero network clients, zero telemetry, atomic on-device JSON persistence in `Application Support/pop_OUT`.
- **Dynamic Island & Lock Screen Live Activities (`PopOutWidgets`):** Displays Pip, Miso, or Ollie alongside your live OS-driven countdown timer (`Text(timerInterval:)`, zero background app CPU) and active shield indicator while you work in other apps.
- **Native Apple Screen Time Shield (`FamilyControls` + `ManagedSettings`):** On signed physical iPhones with Apple's Family Controls capability, users pick distracting apps/categories/websites natively via `FamilyActivityPicker` and shield them during focus blocks, lifting every shield instantly on Stop or Emergency Restore. Protects Phone, Messages, Settings, Emergency, localhost, and RFC1918 LAN IPs.
- **Native Apple HIG UI:** Continuous squircle corners, single locked accent per curated theme (`Obsidian`, `Paper`, `Forest`, `Sakura`, `Auto`), SF Symbols exclusively (zero emoji in chrome), `.monospacedDigit()` tabular timers, Reduce Motion support, native `PhotosPicker` for custom 4×5 PNG sprite sheets, and full haptics.
- **5 Major World Languages:** English (`en`), Simplified Chinese (`zh`), Spanish (`es`), Arabic (`ar` with automatic right-to-left layout), and French (`fr`).

## Build & Test

```bash
# Pure Swift core unit tests
cd ios/PopOutCore
swift test

# Compile full iOS app + Dynamic Island Widget Extension for Simulator
xcodebuild -project ios/PopOut.xcodeproj \
  -scheme PopOut \
  -sdk iphonesimulator \
  -configuration Debug \
  CODE_SIGNING_ALLOWED=NO \
  build
```

Open `ios/PopOut.xcodeproj` in Xcode, select your Apple Development Team under *Signing & Capabilities* (and add the **Family Controls** capability when deploying Screen Time shielding to a physical iPhone), and press **Run**.
