# pop_OUT

**A tiny, open-source focus companion that pulls you out of autopilot ("piloto automático").**

You tell pop_OUT what you're going to do and pick a preset (Work, Study, Project…).
The timer only moves while you're on the apps and sites that belong to that preset (on Linux, apps only: a browser counts as one app).
Drift to something else and your pet pops out to ask what happened. On Linux, Pip sends a desktop notification instead.

- 🔒 **100% local.** No account, no server, no analytics. Everything stays on your device ([privacy policy](docs/PRIVACY.md)).
- 🪶 **Light.** The browser extension has no background loop: the browser wakes it only when you switch tab, change page or go idle, or when something is due (the next minute of the timer, a nudge, the end of a break). Its code is about 190 KB, mostly texts in five languages; the part drawn into web pages is about 6 KB.
- 🐾 **Pets.** Ten pets in three styles (Cozy, Pixel 16-bit, Studio 2D), from Pip the blob to Kuma the red panda, in the browser extension and the Windows, Android and iOS apps. Linux has Pip only for now. Add your own (not on Linux yet): pop_OUT writes the prompt for any image AI, you import the result.
- 🌍 English, Chinese, Spanish, Arabic (right to left) and French in every app, the website and the demo.

Status: **v0.3.0, public beta** for the browser extension, Windows and Linux. Android and iOS are in development.

## Download

Get the files from the [latest release](https://github.com/adnanbkz/pop_OUT/releases/latest):

| Platform | File | Notes |
|---|---|---|
| **Windows 10/11** | `pop_OUT_…_x64-setup.exe` or `.msi` | Not code-signed yet: if SmartScreen warns you, choose **More info → Run anyway**. See [windows/README.md](windows/README.md). |
| **Linux** (Debian, Ubuntu…) | `pop_OUT_…_amd64.deb` or `…_arm64.deb` | `sudo apt install ./pop_OUT_…_amd64.deb`. See [desktop/README.md](desktop/README.md). |
| **Linux** (Fedora, openSUSE…) | `pop_OUT-…-1.x86_64.rpm` or `…-1.aarch64.rpm` | `sudo dnf install ./pop_OUT-…-1.x86_64.rpm` (openSUSE: `sudo zypper install …`). |
| **Linux** (any distribution) | `pop_OUT_…_amd64.AppImage` or `…_aarch64.AppImage` | Runs without installing: `chmod +x` it, then open it. It doesn't update itself. |
| **Chrome, Edge, Brave, Arc** | `pop_OUT_…_extension-chrome.zip` | Unzip it, then follow the Chrome steps below with the unzipped folder. |
| **Firefox** | `pop_OUT_…_extension-firefox.zip` | Unzip it, then follow the Firefox steps below. This is a developer install: Firefox removes it when it closes, until the signed version is on Firefox Add-ons. |
| **Android, iOS** | — | Coming later through Google Play and the App Store. To try them now, build from [android/](android/README.md) or [ios/](ios/README.md). |

## What's in this repository

| Folder | What it is | Status |
|---|---|---|
| [`extension/`](extension) | Browser extension (Manifest V3, TypeScript) | Beta |
| [`windows/`](windows/README.md) | Windows app (Tauri 2 + Win32) | Beta |
| [`desktop/`](desktop/README.md) | Linux app (Tauri 2, X11 and wlroots Wayland) | Beta |
| [`android/`](android/README.md) | Android app (Kotlin, Jetpack Compose) | In development |
| [`ios/`](ios/README.md) | iOS app (SwiftUI, Live Activities, Screen Time) | In development |
| [`site/`](site/index.html) | Website, 5 languages, no external requests. Browser checks in [`site/tests`](site/tests) | Published with each release |
| [`demo/`](demo/index.html) | Interactive demo that simulates the extension, offline | Published with the website |

Open [demo/index.html](demo/index.html) in your browser to try pop_OUT without installing anything. Start the demo, switch to a distraction, then return to the task to see what Pip does. The demo opens in your language, and its clock runs 60 times faster, so you see Pip's milestones and the 25-minute goal in 25 seconds.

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
4. Spend 30 s on sites outside the preset (switching between them doesn't restart the countdown) and the pet pops out. Come back and it's happy again.

Edit presets, language, timings and pets in **Settings**.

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
npm run pets       # redraw the built-in pets (needs cwebp: brew install webp, and Playwright's Chromium: npx playwright install chromium)
```

Checks for every change, by folder: `extension/` and `windows/` run `npm ci && npm run typecheck && npm test && npm run build` (the extension's CI also runs `npm run lint:firefox` and `npm run test:e2e`; run `npx playwright install chromium` once first). `desktop/` runs `npm ci && npm test`. `site/` and `demo/` run `npm ci && npm test` from `site/tests` (the first time, `npx playwright install chromium`). Android and iOS have their own commands in their READMEs.

## Releasing

1. Set the same version in every app, then check it from the repository root: `node .github/scripts/check-versions.mjs`.
2. Merge to `main`, then tag it: `git tag v0.3.0 && git push origin v0.3.0`.
3. The **Release** workflow builds the extension, the Linux `.deb`, `.rpm` and AppImage files and the Windows installers, and creates a **draft** release with checksums. Read it on GitHub and press **Publish release**.
4. The website (`site/` with `demo/` inside) is on Vercel, which deploys `main` by itself using `vercel.json`: it runs `node site/tests/build-pages.mjs _site`, the same build the site tests check. One-time setup: import the repository in Vercel and keep the settings from `vercel.json` (framework: Other). The pages get the project's domain at build time; set `SITE_URL` in Vercel if you use your own domain.

## Roadmap

1. ✅ Browser extension (presets, focus timer, pop-ups, 5 languages, custom pets)
2. ✅ Ten default pets in the extension, Windows, Android and iOS (Linux has Pip for now); next, the pop_OUT character (from Adnan's 2D art)
3. ✅ Windows and Linux apps (public beta)
4. Store releases: Chrome Web Store, Firefox Add-ons, code-signed Windows installers
5. Android (Google Play) and iOS (App Store)
6. Optional on-device AI (Chrome's built-in Gemini Nano) for smarter messages, only where the browser already has it
7. macOS app

## Privacy

pop_OUT collects nothing. Read exactly what each app reads and saves on your device in [docs/PRIVACY.md](docs/PRIVACY.md).

## License

[MIT](LICENSE)
