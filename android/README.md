# pop_OUT for Android

Native **Kotlin + Jetpack Compose + Material 3** Android companion for `pop_OUT` — 100% local, zero servers, zero telemetry, MIT open source.

## Features

- **Draggable Floating Companion Pet (`TYPE_APPLICATION_OVERLAY`):** Pip, Miso, Ollie, or your own picture floating anywhere over Android apps (≤10 FPS, resting between idle cycles, paused while the screen is off). Tap to pat with vector hearts, double-tap to open `pop_OUT`, drag to reposition, plus a minutes-left pill and a speech bubble that never moves the pet. It leaves by itself a few seconds after the end-of-session celebration or a Test Pet preview. Sprite sheets are decoded off the main thread, only as big as needed, and shared between the screens and the overlay.
- **Calm Pet:** A Settings switch keeps the pet still (no bouncing or hearts); it is also on whenever Android's animations are off.
- **Custom Pets:** Import a 4×5 PNG sprite sheet, or any picture as a still pet. The picture is read in the background (never at full size if it is huge), kept in shape, and shown in a preview with a name before anything is saved. Reading can be cancelled; saving takes a moment and can't, so no picture is left behind without its pet (and one left by a closed app is deleted the next time pop_OUT starts).
- **Event & Deadline-Driven Session Tracking (`FocusSessionService`):** Listens to `ACTION_SCREEN_OFF` / `ACTION_SCREEN_ON` (nothing runs while the screen is off, except one alarm at the end of a break) and wakes only at deadlines (`FocusEngine.nextWakeDelayMs`: every 5–10 s while on task, at the grace deadline when you drift, straight through breaks). Each check reads Android's on-device app-switch events and credits the time since the last check app by app, so fewer checks don't make the timer less exact. Reads happen off the main thread; disk writes go through one ordered, conflated writer.
- **Crash-Proof Sessions:** The running session is saved with your stats in the app's private storage and picks up again after Android kills the app or restarts the service. Durations use the monotonic clock, so changing the phone's clock never adds or removes time; Stop and Break bank the last seconds exactly; a gap longer than the idle pause (or a reboot) is never credited.
- **Only Your Work Apps Count:** The timer moves only while you're in the profile's allowed apps (or in pop_OUT). Any other app (a game, the browser, the home screen, a call) pauses it without a nudge; distractions get the pet's nudge after your grace delay. A per-profile **Count other apps as focus** switch (off by default) brings back the lenient rule where every app that isn't a distraction or blocked counts. Profile entries match whole parts of a package name, so `docs` no longer matches `googledocs`.
- **One Detour, Three Nudges:** Hopping from one distraction to the next is one detour with one grace delay, so it can't dodge the pet; going through the home screen and back is still the same visit. Twenty seconds of real work, a break or a minute away ends it. After three unanswered nudges the pet waits quietly. It says "welcome back" once per nudge, and only when you're really back on a work app or in pop_OUT.
- **Breaks That End Out Loud:** When a 5-minute break runs out, the pet says so, or a notification does if the screen is off or locked or the pet can't be shown. The grace delay starts then, whatever you opened during the break.
- **First-Run Intro:** Three short steps on a fresh install: what pop_OUT does; each permission with its reason, a "stays on your phone" note and its own Allow button; then pick a pet and a first profile. Every step can be skipped, and without Usage Access sessions run in the clearly labelled Timer-only mode. Permissions are re-checked whenever you come back to the app.
- **Plain-Words Permission Explanations:** Before Android's screen for Usage Access, Display over other apps or the Full Shield VPN opens, pop_OUT explains what it reads or does, that it stays on the phone, and how to turn it off; nothing opens unless you tap Continue. Settings shows a short privacy summary with a link to the full policy.
- **Honest Timer-Only Mode:** Without Usage Access, Start explains why it's needed and offers a plain timer instead. A timer-only session is clearly labelled, never claims "Shield On", and its time is marked as unverified in the summary. "Shield On" also stays off when the profile has nothing to block.
- **Safe Focus Shield (Zero Root, Zero `INTERNET` Permission):**
  - **Nudge:** Gentle companion reminders after your grace delay (three at most per detour).
  - **App Shield:** Instant return-to-focus when opening explicitly blocked apps, with a "back to focus" card that names the app. It needs "Display over other apps" (Android only lets a background app open a screen with it); the profile editor says so, and without it a high-priority notification is posted instead, so blocking never fails silently. That notice goes away when you're back in pop_OUT or the session ends. Each visit to a blocked app counts as one block. Permanently protects Android System UI, Settings, Phone/Dialer, Emergency, Launchers, Keyboards, and `pop_OUT`.
  - **Full Shield (100% Offline Local `VpnService`):** Zero `INTERNET` permission in `AndroidManifest.xml`, zero external VPN servers, zero custom DNS forwarders. Uses `setBlocking(true)` and `allowFamily(AF_INET6 / AF_INET)` so unrelated IPv6/IPv4 traffic is never disrupted: takes explicitly blocked non-protected apps offline via `addAllowedApplication()`, or, for a profile without blocked apps, blackholes validated public IP/CIDR routes (rejecting localhost, RFC1918 LAN, link-local, multicast, and broad masks `< /8` IPv4 / `< /32` IPv6). Blocked apps always win: when a profile has both, the apps go offline and the IP list is not used, and the app says so in the profile editor and on the running session. Blocked apps that aren't on the phone are skipped (then the IPs are used); the editor uses the same check, so its note matches what the shield does. The shield is down during a break, leaves out an app you allowed once, and comes back afterwards. Android allows one VPN at a time, so pop_OUT takes it over only when you turn Full Shield on: opening the app never disconnects your own VPN, and if another VPN is in use the network part stays off and the session no longer says the apps are offline. Stopping or closing automatically tears down the TUN interface via Android OS.
- **5 Major World Languages:** English (`en`), Simplified Chinese (`zh`), Spanish (`es`), Arabic (`ar`, full RTL with a mirrored chart and a right-to-left pet bubble, even when the phone itself is in another language), French (`fr`). It follows the phone's language until you pick one, and on Android 13+ it also appears in Android's per-app language settings. Notification channels, the VPN name and the Quick Settings tile are translated too.
- **Notification & Quick Settings:** The session notification shows a progress bar with Break / Resume and End buttons (a break counts down by itself). End takes two taps: the first turns it into "Tap again to end" for 5 seconds, so a stray tap in the shade can't end a session. A Quick Settings tile shows the minutes left and opens the app. Both update only when something changes.
- **Accessibility:** Choices are announced as selected, buttons have real names ("Remove YouTube", "Add to Allowed Apps"), touch targets are at least 48dp, the Insights chart reads each day aloud, and the floating pet offers "Open pop_OUT" and "Pat" to TalkBack. End Session is held for under a second, with a finger or by holding Enter / the D-pad centre (keyboard and switch focus reach it); TalkBack's double-tap ends it directly.
- **Local Focus History:** Insights shows today, streak, the last 7 days, best day and top distractions. History is kept for 90 days on the phone only: older days are deleted the next time pop_OUT opens (no background job). Settings has "Delete focus history", which says "deleted" only once the file on the phone no longer holds it (and says so if the phone's storage refused), and also clears the last session's card and its end-of-session notice.
- **Nothing Leaves the Phone:** Android's cloud backup and the copy to a new phone (device-to-device transfer) are both turned off, for every storage area of the app, so the history, the running session and imported pet pictures stay on this phone.
- **4 Curated Themes + Auto:** Obsidian, Paper, Forest, Sakura, and Auto system dark mode.
- **Ultra-Visual Profiles:** Real installed Android app icons via `PackageManager`, 3-column launchpad app grids, icon-orb Focus Shield selector, and quick `+` pickers for apps and public IP addresses. (Blocking by website domain is not part of the beta.)

## Build & Test

Requires **JDK 21** and **Android SDK 36** (`minSdk = 26`, `targetSdk = 36`). The Gradle wrapper downloads the right Gradle (8.14.3) the first time:

```bash
cd android
./gradlew testDebugUnitTest
./gradlew lintDebug
./gradlew assembleDebug
```

`PrivacyGuardTest` fails if the merged manifest gains any permission or the code starts using a network class.

Unit tests run on the JVM. UI and accessibility tests use Robolectric (`app/src/test/.../ui`), which downloads its Android runtime into `~/.m2/repository/org/robolectric` the first time.

The debug APK (for your own phone while developing) is generated at `android/app/build/outputs/apk/debug/app-debug.apk`.

### Release builds and signing

`./gradlew assembleRelease bundleRelease` makes the release APK and the Play bundle (AAB). They are signed with the upload key when these four values are set, either as environment variables or in `~/.gradle/gradle.properties` (never in this repo):

```properties
POPOUT_UPLOAD_STORE_FILE=/absolute/path/to/upload.jks
POPOUT_UPLOAD_STORE_PASSWORD=...
POPOUT_UPLOAD_KEY_ALIAS=upload
POPOUT_UPLOAD_KEY_PASSWORD=...
```

Without them the release build is unsigned, which is fine for checks. GitHub Actions (`.github/workflows/android-app.yml`) runs the tests, lint and both release builds on every change. When the repo has the secrets `POPOUT_UPLOAD_KEYSTORE_BASE64` (the `.jks` file in base64), `POPOUT_UPLOAD_STORE_PASSWORD`, `POPOUT_UPLOAD_KEY_ALIAS` and `POPOUT_UPLOAD_KEY_PASSWORD`, it also verifies the signatures and uploads the signed APK and AAB as the `pop_OUT-android-release` artifact. Debug and unsigned APKs are never published: they can't be upgraded to the signed build later, and reinstalling would lose the user's data.
