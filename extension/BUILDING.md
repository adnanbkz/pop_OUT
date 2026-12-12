# Building pop_OUT from source (for store reviewers)

pop_OUT's extension is written in TypeScript and bundled with [esbuild](https://esbuild.github.io/).
This page explains how to rebuild the exact package that was uploaded to a store, so a reviewer can
check it against the source.

## What the build does

- `build.mjs` compiles the four entry points in `src/` (`background.ts`, `overlay.ts`,
  `popup/popup.ts`, `options/options.ts`) into one plain JavaScript file each, and copies the
  HTML, CSS, icons, pets and `_locales` next to them.
- The **Firefox Add-ons package** (`--firefox-amo`) is bundled but **not minified**: names,
  structure and the order of the code stay as in `src/`, with a `// src/...` comment above each
  file's part. The Chrome package is minified.
- There is no remote code, no obfuscation and no code downloaded or evaluated at run time. The
  extension makes no network requests.
- The ten built-in pets in `pets/` are copied as they are: each is a `pet.json` and a sprite sheet
  stored as **lossless WebP** (the same pixels as the original PNG, a fraction of the size). They
  are made with `npm run pets` and `cwebp` from libwebp, which a rebuild does not need.
- The extension has **no runtime dependencies**. Everything in `package.json` is a build or test
  tool: `esbuild` and `typescript` build it, `@types/chrome` holds type definitions, and
  `addons-linter` and `playwright` only run checks.

## Requirements

- Node.js **24** (any 24.x release) with the npm it ships with.
- macOS, Linux or Windows. No other tools are needed.

## Rebuild the Firefox Add-ons package

From the folder that contains this file:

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
an archive of this folder as committed in git (`git archive`), without `node_modules` or build
output. That archive is what gets uploaded to Firefox Add-ons as the source code.

## Where to look

| File | What it does |
|---|---|
| `src/background.ts` | Wakes up on browser events and one-shot alarms, keeps the session, shows the pet. |
| `src/shared/engine.ts` | The timer's rules, as plain functions without browser calls. |
| `src/shared/match.ts` | Decides whether the active tab's address is on the user's allowed list. |
| `src/overlay.ts` | Injected into the active tab only when the pet pops out; draws it in a closed Shadow DOM. |
| `src/popup/`, `src/options/` | The toolbar popup and the Settings page. |
| `src/shared/storage.ts` | Everything saved, in the browser's local extension storage only. |

## Permissions, and why

- **tabs** and **host access to all sites**: to read the active tab's address (compared with the
  user's preset, on the device) and to draw the pet on the page.
- **scripting**: to inject `overlay.js` into the active tab when the pet pops out.
- **idle**: to stop the timer when the user steps away.
- **alarms**: one-shot wake-ups only when something is due (the next minute, a nudge, the end of
  a break).
- **notifications**: when the pet can't be drawn on a page, or the browser is in the background
  when the goal is reached.
- **storage**: settings, presets, imported pets and the session in progress, on the device.

The Firefox manifest declares `data_collection_permissions: { required: ["none"] }`: pop_OUT
collects and sends nothing.
