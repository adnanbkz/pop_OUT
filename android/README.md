# pop_OUT for Android

Native **Kotlin + Jetpack Compose + Material 3** Android companion for `pop_OUT` — 100% local, zero servers, zero telemetry, MIT open source.

## Features

- **Draggable Floating Companion Pet (`TYPE_APPLICATION_OVERLAY`):** Pip, Miso, Ollie, or your own 4×5 PNG sprite sheet floating anywhere over Android apps (capped at ≤10 FPS for ultra-low battery). Tap to pat with vector hearts, double-tap to open `pop_OUT`, drag to reposition, plus live timer pill & speech bubble actions.
- **Event & Deadline-Driven Session Tracking (`FocusSessionService`):** Listens to `ACTION_SCREEN_OFF` / `ACTION_SCREEN_ON` (0% CPU while screen is off), schedules exact deadlines (`FocusEngine.nextWakeDelayMs`) instead of 1-second background polling, caches `PackageManager` labels in memory, and batches disk writes asynchronously on `Dispatchers.IO`.
- **Safe Focus Shield (Zero Root, Zero `INTERNET` Permission):**
  - **Nudge:** Gentle companion reminders after your grace delay.
  - **App Shield:** Instant return-to-focus when opening explicitly blocked apps. Permanently protects Android System UI, Settings, Phone/Dialer, Emergency, Launchers, Keyboards, and `pop_OUT`.
  - **Full Shield (100% Offline Local `VpnService`):** Zero `INTERNET` permission in `AndroidManifest.xml`, zero external VPN servers, zero custom DNS forwarders. Uses `setBlocking(true)` and `allowFamily(AF_INET6 / AF_INET)` so unrelated IPv6/IPv4 traffic is never disrupted: selectively blackholes validated public IP/CIDR routes (rejecting localhost, RFC1918 LAN, link-local, multicast, and broad masks `< /8` IPv4 / `< /32` IPv6) or isolates explicitly blocked non-protected apps offline via `addAllowedApplication()`. Stopping or closing automatically tears down the TUN interface via Android OS.
- **5 Major World Languages:** English (`en`), Simplified Chinese (`zh`), Spanish (`es`), Arabic (`ar`, full RTL), French (`fr`).
- **4 Curated Themes + Auto:** Obsidian, Paper, Forest, Sakura, and Auto system dark mode.
- **Ultra-Visual Profiles:** Real installed Android app icons via `PackageManager`, 3-column launchpad app grids, icon-orb Focus Shield selector, and instant `+` app/domain/IP pickers.

## Build & Test

Requires **JDK 21** and **Android SDK 35** (`minSdk = 26`, `targetSdk = 35`):

```bash
cd android
gradle testDebugUnitTest
gradle lintDebug
gradle assembleDebug
```

The installable APK is generated at `android/app/build/outputs/apk/debug/app-debug.apk`.
GitHub Actions builds and publishes `pop_OUT-android-apk` automatically via `.github/workflows/android-app.yml`.
