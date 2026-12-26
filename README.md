# pop_OUT

**A tiny, open-source focus companion that pulls you out of autopilot ("piloto automático").**

You write down what you are going to do and a little pet keeps you company while you do it.
The clock only moves while you are on the apps and sites that go with the task. Drift to something else and your pet
pops out and asks: go back, five minutes more, or was it for the task after all? At the end it asks if you finished.

- 🔒 **100% local.** No account, no server, no analytics. Everything stays on your device ([privacy policy](docs/PRIVACY.md)).
- 🐹 **120 pets**, and Mofle, the one you start with. Six ways of talking, six places to live in, all drawn by code in this repository. You can also bring your own: pop_OUT writes the request for any image AI, you bring back the picture. The iOS app still has the first ten.
- 📝 **Your day.** A short list of tasks, a diary of the week, and no scolding: stopping early is an answer too.
- 🪶 **Light.** Nothing checks what you do in a loop: the system tells pop_OUT when something changes. There are two exceptions. Android has no such notice, so the app looks every few seconds, only during a session. And a Mac does not say when you touch the keyboard again without a permission to read all you type, which pop_OUT never asks for: while you are away it looks every half minute.
- 🌍 English, Chinese, Spanish, Arabic (right to left) and French in every app, the website and the demo.

Status: **version 0.4.1, public beta**, for the browser, Windows, Linux and the Mac. [What is new](https://github.com/adnanbkz/pop_OUT/releases/latest).

## Download

Get the files from the [latest release](https://github.com/adnanbkz/pop_OUT/releases/latest):

| Platform | File | Notes |
|---|---|---|
| **Windows 10/11** | `pop_OUT_…_x64-setup.exe` or `.msi` | Not code-signed yet: if SmartScreen warns you, choose **More info → Run anyway**. See [desktop/README.md](desktop/README.md). |
| **Linux** (Debian, Ubuntu…) | `pop_OUT_…_amd64.deb` or `…_arm64.deb` | `sudo apt install ./pop_OUT_…_amd64.deb`. What it can do depends on your desktop: see [the table](desktop/README.md#what-works-on-each-system). |
| **Linux** (Fedora, openSUSE…) | `pop_OUT-…-1.x86_64.rpm` or `…-1.aarch64.rpm` | `sudo dnf install ./pop_OUT-…-1.x86_64.rpm` (openSUSE: `sudo zypper install …`). |
| **Linux** (any distribution) | `pop_OUT_…_amd64.AppImage` or `…_aarch64.AppImage` | Runs without installing: `chmod +x` it, then open it. It doesn't update itself. |
| **Mac** (Apple silicon, macOS 14 or later) | `pop_OUT_…_aarch64.dmg` | Apple has not checked it, so macOS stops it the first time: [how to open it](desktop/README.md#on-a-mac). |
| **Chrome, Edge, Brave, Arc** | `pop_OUT_…_extension-chrome.zip` | Unzip it, then follow the Chrome steps below with the unzipped folder. |
| **Firefox** | `pop_OUT_…_extension-firefox.zip` | Unzip it, then follow the Firefox steps below. This is a developer install: Firefox removes it when it closes, until the signed version is on Firefox Add-ons. |
| **Android, iOS** | — | Coming later through Google Play and the App Store. To try them now, build from [android/](android/README.md) or [ios/](ios/README.md). |

## What's in this repository

| Folder | What it is | Status |
|---|---|---|
| [`extension/`](extension) | Browser extension (Manifest V3, TypeScript) | Beta |
| [`desktop/`](desktop/README.md) | Desktop app for Windows, Linux and macOS (Tauri 2, Rust). | Beta. The Mac one is the first |
| [`android/`](android/README.md) | Android app (Kotlin, Jetpack Compose) | In development |
| [`ios/`](ios/README.md) | iOS app (SwiftUI, Live Activities, Screen Time) | In development, not redesigned yet |
| [`crates/`](crates) | The rules of a session and the pet drawings, in Rust | Used by the desktop app |
| [`rules/`](rules/README.md) | The rules written as questions with their answers, so that every app gives the same ones | |
| [`pets/`](docs/PET_FORMAT.md) | Recipes, drawings and words of the pets | |
| [`site/`](site/index.html), [`demo/`](demo/index.html) | Website and a demo you can play with, offline, no outside requests | Published from `main` |

Open [demo/index.html](demo/index.html) in your browser to try pop_OUT without installing anything.

## Install (from source)

You need [Node.js](https://nodejs.org) 24.

```bash
git clone https://github.com/adnanbkz/pop_OUT.git
cd pop_OUT/extension
npm install
npm run build
```

That creates `extension/dist/chrome` and `extension/dist/firefox`.

**Chrome / Edge / Brave / Arc**
1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `extension/dist/chrome` folder.
4. Pin pop_OUT to the toolbar (puzzle-piece icon → pin).

**Firefox**
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and pick `extension/dist/firefox/manifest.json`.
3. Press **Start** after entering a task name. If Firefox asks for site access, choose **Allow** to let your pet appear on web pages. The focus timer can still run if you choose **Deny**.
   Temporary add-ons are removed when Firefox closes. A signed version will come through Firefox Add-ons.

**Safari (macOS, needs Xcode)**
```bash
xcrun safari-web-extension-converter extension/dist/chrome --app-name pop_OUT --macos-only
```
Xcode opens a project. Press ▶ Run, then enable pop_OUT in Safari → Settings → Extensions
(turn on Develop → Allow Unsigned Extensions first).

## How to use it

1. Click the pet in the toolbar.
2. Write what you are going to do, pick a profile (Code, Work, Study or your own) and the minutes, and press **Start**.
3. Work. The badge shows the minutes left: green = on track, red = off track, grey = waiting or away, yellow = paused.
4. Spend a while on a site that does not go with the task (30 seconds unless you change it, twice as long if it is on neither of your lists) and the pet pops out. Jumping between such sites does not start the count again.
5. When the time is up it asks if you finished. If not, the task stays on your list.

Profiles, places, pets, language and how the pet reminds you are in **Settings**.

Keyboard: Alt+Shift+O opens pop_OUT, Alt+Shift+K pauses or resumes, and Alt+Shift+J moves to your pet's buttons when it pops out (Esc closes it). On a Mac use Control+Shift+O, K and J (⌃⇧O, ⌃⇧K, ⌃⇧J). You can change them in your browser's extension shortcuts; Settings says when one isn't set.

## How it works

See [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md) for a plain-language tour of the code, and
[docs/PET_FORMAT.md](docs/PET_FORMAT.md) for the sprite format.

## Development

```bash
cd extension
npm run watch      # rebuild on save
npm run typecheck  # TypeScript checks
npm test           # unit tests
npm run test:e2e   # the built extension in a real headless Chromium (Playwright)
npm run lint:firefox  # Mozilla's addons-linter on the Firefox Add-ons package
```

Checks for every change, by folder:

| Folder | Checks |
|---|---|
| `extension/`, `desktop/` | `npm ci && npm run typecheck && npm test && npm run build`. The extension also runs `npm run lint:firefox` and `npm run test:e2e` (first time: `npx playwright install chromium`) |
| `desktop/src-tauri/`, `crates/` | `cargo test` and `cargo clippy --all-targets -- -D warnings` |
| `rules/` | `node rules/make-cases.mjs --check`; a line of `rules/cases` that changes is a rule that changed |
| `site/`, `demo/` | `npm ci && npm test` from `site/tests` |
| `android/`, `ios/` | See their READMEs |

## Releasing

1. Set the same version in every app, then check it from the repository root: `node .github/scripts/check-versions.mjs`.
2. Write what is new in [.github/release-notes.md](.github/release-notes.md). It becomes the text of the release.
3. Merge to `main`, then tag it: `git tag v0.4.1 && git push origin v0.4.1`.
4. The **Release** workflow builds and tries everything (the extension, the Windows installers, the Linux `.deb`, `.rpm` and AppImage for two kinds of processor, and the Mac `.dmg`), checks that no file is missing, and creates a **draft** release with checksums. Read it on GitHub, check that there is only one draft and that it has 16 files, and press **Publish release**. If the last job failed, delete the draft it left before you run it again: it would make a second one. A pull request that changes one of these workflows does the same without the draft.
5. The website (`site/` with `demo/` inside) is on Vercel, which deploys `main` by itself using `vercel.json`. So, from the merge until you publish, it talks about a version nobody can download yet: do steps 3 and 4 right after each other. Vercel runs `node site/tests/build-pages.mjs _site`, the same build the site tests check. One-time setup: import the repository in Vercel and keep the settings from `vercel.json` (framework: Other). The pages get the project's domain at build time; set `SITE_URL` in Vercel if you use your own domain.

## Roadmap

1. ✅ Browser extension, Windows and Linux apps (public beta)
2. ✅ The redesign: a home for the pet, 120 pets, tasks of the day and a diary
3. ✅ One desktop app for Windows, Linux and the Mac
4. Store releases: Chrome Web Store, Firefox Add-ons, a signed Windows installer and a Mac app checked by Apple
5. Android (Google Play) and iOS (App Store)

## Privacy

pop_OUT collects nothing. Read exactly what each app reads and saves on your device in [docs/PRIVACY.md](docs/PRIVACY.md).

## Code signing policy

The Windows packages aren't signed yet: we are asking [SignPath Foundation](https://signpath.org) to sign them. From the first signed version: free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

- Committers, reviewers and approvers: [adnanbkz](https://github.com/adnanbkz).
- Privacy: this program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. See the [privacy policy](docs/PRIVACY.md).

What gets signed, and how: [docs/CODE_SIGNING.md](docs/CODE_SIGNING.md).

## License

[MIT](LICENSE)
