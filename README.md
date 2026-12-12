# pop_OUT

**A tiny, open-source focus companion that pulls you out of autopilot ("piloto automático").**

You tell pop_OUT what you're going to do and pick a preset (Work, Study, Project…).
The timer only moves while you're on the apps and sites that belong to that preset.
Drift to something else and your pet pops out to ask what happened.

- 🔒 **100% local.** No account, no server, no analytics. Everything stays on your device ([privacy policy](docs/PRIVACY.md)).
- 🪶 **Light.** The browser extension has no background loop: the browser wakes it only when you switch tab, change page, go idle, or once a minute. Its code is about 40 KB.
- 🐾 **Pets.** Pip (a blob), Miso (a cat) and Ollie (an owl) everywhere; the Windows and mobile apps add seven more. Add your own: pop_OUT writes the prompt for any image AI, you import the result.
- 🌍 English and Spanish everywhere. The Windows, Android and iOS apps also speak Chinese, Arabic and French.

Status: **v0.3.0, public beta** for the browser extension, Windows and Linux. Android and iOS are in development.

## Download

Get the files from the [latest release](https://github.com/adnanbkz/pop_OUT/releases/latest):

| Platform | File | Notes |
|---|---|---|
| **Windows 10/11** | `pop_OUT_…_x64-setup.exe` or `.msi` | Not code-signed yet: if SmartScreen warns you, choose **More info → Run anyway**. See [windows/README.md](windows/README.md). |
| **Linux** (Debian, Ubuntu…) | `pop_OUT_…_amd64.deb` or `…_arm64.deb` | `sudo apt install ./pop_OUT_…_amd64.deb`. See [desktop/README.md](desktop/README.md). |
| **Chrome, Edge, Brave, Arc** | `pop_OUT_…_extension-chrome.zip` | Unzip it, then follow the Chrome steps below with the unzipped folder. |
| **Firefox** | `pop_OUT_…_extension-firefox.zip` | Unzip it, then follow the Firefox steps below. |
| **Android, iOS** | — | Coming later through Google Play and the App Store. To try them now, build from [android/](android/README.md) or [ios/](ios/README.md). |

## What's in this repository

| Folder | What it is | Status |
|---|---|---|
| [`extension/`](extension) | Browser extension (Manifest V3, TypeScript) | Beta |
| [`windows/`](windows/README.md) | Windows app (Tauri 2 + Win32) | Beta |
| [`desktop/`](desktop/README.md) | Linux app (Tauri 2, X11 and wlroots Wayland) | Beta |
| [`android/`](android/README.md) | Android app (Kotlin, Jetpack Compose) | In development |
| [`ios/`](ios/README.md) | iOS app (SwiftUI, Live Activities, Screen Time) | In development |
| [`site/`](site/index.html) | Website, 5 languages, no external requests | Published with each release |
| [`demo/`](demo/index.html) | Interactive demo that simulates the extension, offline | Published with the website |

Open [demo/index.html](demo/index.html) in your browser to try pop_OUT without installing anything. Start the demo, switch to a distraction, then return to the task to see what Pip does.

## Install (from source)

You need [Node.js](https://nodejs.org) 20 or newer.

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
3. Press **Start** after entering a task name. If Firefox asks for site access, choose **Allow** to let Pip appear on web pages. The focus timer can still run if you choose **Deny**.
   Temporary add-ons are removed when Firefox closes. A signed version will come through Firefox Add-ons.

**Safari (macOS, needs Xcode)**
```bash
xcrun safari-web-extension-converter extension/dist/chrome --app-name pop_OUT --macos-only
```
Xcode opens a project. Press ▶ Run, then enable pop_OUT in Safari → Settings → Extensions
(turn on Develop → Allow Unsigned Extensions first).

## How to use it

1. Click the pet in the toolbar.
2. Write what you're going to do, pick a preset, set the minutes, **Start**.
3. Work. The badge shows minutes left: green = on track, red = off track, grey = waiting/away, yellow = paused.
4. Stay on a site outside the preset for 30 s and the pet pops out. Come back and it's happy again.

Edit presets, language, timings and pets in **Settings**.

## How it works

See [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md) for a plain-language tour of the code, and
[docs/PET_FORMAT.md](docs/PET_FORMAT.md) for the sprite format.

## Development

```bash
cd extension
npm run watch      # rebuild on save
npm run typecheck  # TypeScript checks
npm test           # unit tests (Node 22+)
npm run pets       # redraw the built-in pets Pip, Miso and Ollie (needs Playwright installed globally)
```

Checks for every change, by folder: `extension/` and `windows/` run `npm ci && npm run typecheck && npm test && npm run build`; `desktop/` runs `npm ci && npm test`. Android and iOS have their own commands in their READMEs.

## Releasing

1. Set the same version in every app, then check it from the repository root: `node .github/scripts/check-versions.mjs`.
2. Merge to `main`, then tag it: `git tag v0.3.0 && git push origin v0.3.0`.
3. The **Release** workflow builds the extension, the Linux `.deb` files and the Windows installers, and creates a **draft** release with checksums. Read it on GitHub and press **Publish release**.
4. Publishing starts the **Site** workflow, which puts `site/` and `demo/` on GitHub Pages. One-time setup: Settings → Pages → Source: **GitHub Actions**.

## Roadmap

1. ✅ Browser extension (presets, focus timer, pop-ups, EN/ES, custom pets)
2. ✅ Default pets: Pip, Miso, Ollie and seven more on Windows and mobile; next, the pop_OUT character (from Adnan's 2D art)
3. ✅ Windows and Linux apps (public beta)
4. Store releases: Chrome Web Store, Firefox Add-ons, code-signed Windows installers
5. Android (Google Play) and iOS (App Store)
6. Optional on-device AI (Chrome's built-in Gemini Nano) for smarter messages, only where the browser already has it
7. macOS app

## Privacy

pop_OUT collects nothing. Read exactly what each app reads and saves on your device in [docs/PRIVACY.md](docs/PRIVACY.md).

## License

[MIT](LICENSE)
