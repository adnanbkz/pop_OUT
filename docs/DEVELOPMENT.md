# Building pop_OUT from source

For people who want to change the code. If you only want to use pop_OUT, start at the [README](../README.md).

How the code works is in [HOW_IT_WORKS.md](HOW_IT_WORKS.md), and the format of the pets in [PET_FORMAT.md](PET_FORMAT.md).

## What's in this repository

| Folder | What it is | Status |
|---|---|---|
| [`extension/`](../extension) | Browser extension (Manifest V3, TypeScript) | Beta |
| [`desktop/`](../desktop/README.md) | Desktop app for Windows, Linux and macOS (Tauri 2, Rust). | Beta. The Mac one is the first |
| [`android/`](../android/README.md) | Android app (Kotlin, Jetpack Compose) | In development |
| [`ios/`](../ios/README.md) | iOS app (SwiftUI, Live Activities, Screen Time) | In development, not redesigned yet |
| [`crates/`](../crates) | The rules of a session and the pet drawings, in Rust | Used by the desktop app |
| [`rules/`](../rules/README.md) | The rules written as questions with their answers, so that every app gives the same ones | |
| [`pets/`](PET_FORMAT.md) | Recipes, drawings and words of the pets | |
| [`site/`](../site/index.html), [`demo/`](../demo/index.html) | Website and a demo you can play with, offline, no outside requests | Published from `main` |

## Build the browser extension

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

What GitHub does by itself, from a pull request to the stores, is in [PIPELINE.md](PIPELINE.md).

1. Set the same version in every app, then check it from the repository root: `node .github/scripts/check-versions.mjs`.
2. Write what is new in [.github/release-notes.md](../.github/release-notes.md). It becomes the text of the release.
3. Merge to `main`, then tag it: `git tag v0.4.1 && git push origin v0.4.1`.
4. The **Release** workflow builds and tries everything (the extension, the Windows installers, the Linux `.deb`, `.rpm` and AppImage for two kinds of processor, and the Mac `.dmg`), checks that no file is missing, and creates a **draft** release with checksums. Read it on GitHub, check that there is only one draft and that it has 16 files, and press **Publish release**. If the last job failed, delete the draft it left before you run it again: it would make a second one. A pull request that changes one of these workflows does the same without the draft.
5. The website (`site/` with `demo/` inside) is on Vercel, which deploys `main` by itself using `vercel.json`. So, from the merge until you publish, it talks about a version nobody can download yet: do steps 3 and 4 right after each other. Vercel runs `node site/tests/build-pages.mjs _site`, the same build the site tests check. One-time setup: import the repository in Vercel and keep the settings from `vercel.json` (framework: Other). The pages get the project's domain at build time; set `SITE_URL` in Vercel if you use your own domain.
6. When you publish the release, it also goes to the stores that are switched on: see [PIPELINE.md](PIPELINE.md#the-stores).
