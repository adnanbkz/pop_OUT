# Building pop_OUT from source (for store reviewers)

pop_OUT's extension is written in TypeScript and bundled with [esbuild](https://esbuild.github.io/).
This page explains how to rebuild the exact package that was uploaded to a store, so a reviewer can
check it against the source.

## What the build does

- `build.mjs` compiles the four entry points in `src/` (`background.ts`, `overlay.ts`,
  `popup/popup.ts`, `options/options.ts`) into one plain JavaScript file each, and copies the
  HTML, CSS and `_locales` next to them.
- Some of what it needs is **shared with the other pop_OUT apps** and lives beside this folder:
  the look (`design/retro.css`), the letters and their licence (`design/fonts/`), the icons
  (`design/icon/`), the pets and their player (`pets/`), and a few small files of the Windows app.
  `shared-files.mjs` is the whole list, with where each one goes. The build uses nothing else from
  outside this folder.
- The **Firefox Add-ons package** (`--firefox-amo`) is bundled but **not minified**: names,
  structure and the order of the code stay as in `src/`, with a `// src/...` comment above each
  file's part. The Chrome package is minified.
- There is no remote code, no obfuscation and no code downloaded or evaluated at run time. The
  extension makes network requests only for the leaderboard with friends and the optional account, and only once
  the person has asked to join a group or to sign in: one `fetch`, in `src/shared/server.ts`, to the server in
  `src/shared/board-server.ts`.
- The 120 pets in `pets/atlas/` are copied as they are: one small PNG each, and `pets.json` with
  their names and movements. A program of this repository draws them (`crates/popout-pets`), which a
  rebuild does not need.
- The extension has **no runtime dependencies**. Everything in `package.json` is a build or test
  tool: `esbuild` and `typescript` build it, `@types/chrome` holds type definitions, and
  `addons-linter` and `playwright` only run checks.

## Requirements

- Node.js **24** (any 24.x release) with the npm it ships with.
- macOS, Linux or Windows. No other tools are needed.

## Rebuild the Firefox Add-ons package

From the folder that contains this file (`extension/`, inside the archive or the repository):

```bash
npm ci                          # installs the exact versions in package-lock.json
node build.mjs --firefox-amo    # writes dist/firefox-amo/
```

`dist/firefox-amo/` now holds the same files as the uploaded package. To compare, unzip the
uploaded file into another folder and run `diff -r dist/firefox-amo <that folder>`: there
should be no differences. The build is deterministic: the same sources and lock file always
give the same bytes.

The Chrome package is built the same way with `node build.mjs` (it writes `dist/chrome/` and a
local Firefox build in `dist/firefox/`).

## The source archive

`npm run source:zip` builds the Firefox package and writes `dist/pop_OUT-extension-source.zip`,
an archive of this folder and the shared files above, in the same places as in the repository and as
committed in git (`git archive`), without `node_modules` or build output. That archive is what gets uploaded to Firefox Add-ons as the source code.

## Where to look

| File | What it does |
|---|---|
| `src/background.ts` | Wakes up on browser events and one-shot alarms, keeps the session, shows the pet. |
| `src/shared/engine.ts` | The timer's rules, as plain functions without browser calls. |
| `src/shared/match.ts` | Decides which of the user's two lists the active tab's address is on. |
| `src/shared/clean.ts` | Reads what was saved, also by older versions, and mends what is damaged field by field. |
| `src/overlay.ts` | Injected into the active tab only when the pet pops out; draws it in a closed Shadow DOM. |
| `src/popup/`, `src/options/` | The toolbar popup and the Settings page. |
| `src/shared/server.ts` | The only code that goes online, for the two below. |
| `src/shared/board.ts` | The leaderboard with friends, and all that it sends. |
| `src/shared/account.ts`, `src/shared/progress.ts` | The optional account, and all that it sends. |
| `src/shared/storage.ts` | Everything saved, in the browser's local extension storage only. |
| `shared-files.mjs` | What is taken from the rest of the repository. |

## Permissions, and why

- **tabs** and **host access to all sites**: to read the active tab's address (compared with the
  user's profile, on the device) and to draw the pet on the page.
- **scripting**: to inject `overlay.js` into the active tab when the pet pops out.
- **idle**: to stop the timer when the user steps away.
- **alarms**: one-shot wake-ups only when something is due (the next minute, a reminder, the end of
  a break, one question after a long pause).
- **notifications**: when the pet can't be drawn on a page, or the browser is in the background
  when the time is up.
- **storage**: settings, profiles, the tasks of the day, daily totals (numbers only, 14 days),
  imported pets and the session in progress, on the device.

The Firefox manifest declares `data_collection_permissions` with `required: ["none"]`: by itself pop_OUT
sends nothing. With a server it adds `optional: ["personallyIdentifyingInfo",
"technicalAndInteraction"]` (the nickname or the e-mail, and the minutes of focus) and, with accounts, `"authenticationInfo"` (the code
that signs in). Firefox asks the person about them when they join a group or sign in, and if they say no, or take it back later, nothing is sent.

## Keyboard shortcuts

The manifest suggests three shortcuts (`commands`). People can change them in the browser; the
Settings page lists the keys the browser really gave and opens the page where they are changed.
It writes them the way the computer does: Chrome and Edge report them ready to show ("⌃⇧O" on a
Mac), while Firefox reports the manifest's words ("MacCtrl+Shift+O"), which Settings turns into
the same symbols (`src/shared/shortcuts.ts`).

| Shortcut | Windows, Linux, ChromeOS | macOS |
|---|---|---|
| Open pop_OUT | Alt+Shift+O | Control+Shift+O |
| Pause or carry on | Alt+Shift+K | Control+Shift+K |
| Move to the buttons of the pet's bubble | Alt+Shift+J | Control+Shift+J |

Why these keys:

- A browser never gives an extension a key it uses itself: the suggestion is silently left
  unset. Chrome and Edge on Windows and Linux use Alt+Shift with A, B, C, D, I, N, P, R, T, W, X
  and Z (Alt+Shift+P is "Create new tab group"), and ChromeOS keeps I, L, M, N, P, S and V for
  the system. Firefox has no Alt+Shift shortcuts. O, K and J are free in all of them;
  `tests/build-manifests.test.ts` checks it.
- On a Mac, Option (or Option+Shift) with a letter types a character, like "Ø" for
  Option+Shift+O, so a shortcut there would stop people typing it. Control+Shift types nothing,
  and neither Chrome nor Firefox uses it with a letter (Firefox's Control shortcuts on a Mac are
  M, U, X and Z, without Shift).
- An extension's shortcut reaches the browser before the web page, so while pop_OUT is installed
  no page sees those keys. The keys therefore also avoid what pages and text fields commonly use:
  on a Mac, Control+Shift with A, B, E, F, N, P or V extends the selection in text fields, and VS
  Code for the web (vscode.dev, github.dev) uses Control+Shift with A, E, G (Source Control), M, Q
  and R. That is why the third shortcut is J ("jump to your pet") and not G. Off a Mac, VS Code
  uses Alt+Shift with A, C, D, F, H, I, O and R. Alt+Shift+O has opened pop_OUT since v0.1 and
  stays, so on Windows and Linux it takes VS Code's "Organize Imports" key while pop_OUT is
  installed; anyone who needs it can give pop_OUT another key. The tests check the rest.
- If the keys are still taken (by another extension, or by a later browser version), that
  shortcut stays unset. Settings then says "not set" with a warning sign and how to choose other
  keys.
