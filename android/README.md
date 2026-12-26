# pop_OUT for Android

A pixel pet that keeps you company with your tasks and comes to get you when you wander off. Native **Kotlin + Jetpack Compose**, no account, no server, no telemetry, no `INTERNET` permission. MIT.

## What it does

- **Today:** the pet in its place, the tasks of the day, how many minutes, and Start. During a session the pet works too, with a clock, a pause, a 5-minute break that counts down, "I'm done" and "I'm stopping". Stopping asks why, kindly: the reason only chooses what the pet answers and is not kept. At the end it asks "Did you finish it?" and shows how the session went, without celebrating what didn't happen.
- **Pets:** the 120 pets of `../pets/atlas`, with search, groups, a card where you can pat it, feed it and see its trick, and "Bring yours": a picture with 4 columns and 5 rows moves; any other one stays still. Pictures are read in the background, never at full size if they are huge.
- **Profiles:** two lists, "Goes with the task" and "Distracts me", with the real icons of your apps, and a lock for the apps that should bring you back at once.
- **Diary:** each day is a jar that fills up, days in a row (one missed day in seven is forgiven), and what takes you away. It is kept for 90 days, on this phone only, and "Delete my diary" says "deleted" only once the file no longer has it.
- **Settings:** six places to live in (each is a theme) and "Study by day and attic by night", language, the floating pet, how it reminds you, permissions, privacy and licences.
- **Languages:** English, Spanish, French, Chinese and Arabic (mirrored). It follows the phone until you choose one.

## How it holds you to your task

- The clock moves only in the apps that go with the task, or in pop_OUT. Anywhere else it stops, and the pet, the notification and the screen say so. A profile can also count other apps.
- Android doesn't tell an app whether somebody is there, only that the screen went off: that is when the clock stops. If your screen stays on for longer than a short session, it can reach its goal without you.
- After a grace time the pet asks about it: "Take me back", "Give me 5 min", "It's for the task", or "Always goes with ...". On an app of neither list it waits twice as long, and the first time it asks instead of telling, unless you have also been to something that distracts you since you left the task. Going from one distraction to another is one detour, so it can't dodge the pet.
- **Gentle** reminds twice at most, and always asks. **Normal**, three times. With **Firm**, the pet walks to the middle of the screen.
- A pause without an end gets one reminder after 15 minutes, and no more. If the screen is off, it waits until you are back.
- What the locks do, by profile: **Just tell me**; **Bring me back** (pop_OUT comes to the front; it needs "Display over other apps", and without it you get a notification); or **Cut the network too** (a local `VpnService` that sends nothing anywhere, down during breaks and always closed when you turn it off). System screens, the phone, keyboards and launchers can never be locked.
- Without Usage Access it is "Just the clock", and it says so: it never claims you were on track when it couldn't see.

## Light on the phone

- No loops: the session wakes at its next deadline (`FocusEngine.nextWakeDelayMs`), and not at all while the screen is off, except for one alarm at the end of a break.
- A resting pet doesn't draw. Its small habits are one delayed frame at a time (`core/pets/PetPlayer`), and nothing moves with Android's animations off, with "Keep it still", in the background or with the screen off.
- The running session is saved and goes on after Android kills the app. Durations use the monotonic clock, so changing the time of the phone adds or removes nothing.
- Android's cloud backup and the copy to a new phone are off for every file of the app.

## Where things are

`app/src/main/java/io/github/adnanbkz/popout/`:

| Folder | What is in it |
| --- | --- |
| `core` | The rules, without Android: the session (`FocusEngine`), tasks of the day, days in a row, what may be locked, texts (`core/i18n`), pets (`core/pets`) and what they say (`core/voice`) |
| `data` | What is saved (`LocalStore`, `StateCodec`: damaged data goes back to its default field by field, and a file that can't be read at all is set aside) and pictures |
| `service` | The session in the background, the floating pet, notifications, the network block |
| `ui/kit` | The look: every box, button and letter is made of squares that are a whole number of screen pixels |
| `ui/...` | One folder per screen |

What is shared with the other apps is not copied here:

- The pictures, `pets.json`, the voices and the licence of the font are copied from `../pets` and `../design/fonts` when building (task `sharedAssets` in `app/build.gradle.kts`).
- `SharedCasesTest` and `SharedHistoriesTest` run the cases of `../rules/cases` that this app has a rule for.
- `PaletteTest` compares the six themes with `../design/retro.css` and checks their contrast.
- The icons of the app are drawn by `tools/icons.py` from `../design/icon`; run it again if those pictures change. The letters in `res/font` are `../design/fonts` converted to TTF.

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

`./gradlew assembleRelease` makes the release APK, and `./gradlew bundlePlay` the bundle (AAB) for Google Play. They are signed with the upload key when these four values are set, either as environment variables or in `~/.gradle/gradle.properties` (never in this repo):

```properties
POPOUT_UPLOAD_STORE_FILE=/absolute/path/to/upload.jks
POPOUT_UPLOAD_STORE_PASSWORD=...
POPOUT_UPLOAD_KEY_ALIAS=upload
POPOUT_UPLOAD_KEY_PASSWORD=...
```

Without them the release build is unsigned, which is fine for checks. GitHub Actions (`.github/workflows/android-app.yml`) runs the tests, lint and both release builds on every change. When the repo has the secrets `POPOUT_UPLOAD_KEYSTORE_BASE64` (the `.jks` file in base64), `POPOUT_UPLOAD_STORE_PASSWORD`, `POPOUT_UPLOAD_KEY_ALIAS` and `POPOUT_UPLOAD_KEY_PASSWORD`, it also verifies the signatures and uploads the signed APK and AAB as the `pop_OUT-android-release` artifact. Debug and unsigned APKs are never published: they can't be upgraded to the signed build later, and reinstalling would lose the user's data.

The Play bundle is the same app **without "Cut the network too"**. That lock needs Android's `VpnService`, and Google Play only accepts it for the uses in [its list](https://support.google.com/googleplay/android-developer/answer/12564964), where holding somebody to a task isn't. The build type `play` sets `NETWORK_BLOCK` to `false` and takes the service out of the manifest (`app/src/play`); a profile that asked for that lock brings you back instead. `PlayBuildTest` and a step of GitHub Actions check that nothing of it is left. `lintPlay` gives a false alarm about the foreground service type, because it reads that small manifest alone: use `lintDebug`.

Every upload to Google Play needs a higher `versionCode` than the last one.
