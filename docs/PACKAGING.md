# Firefox packages

From `extension/`, run `npm ci` and `npm run build` for the local Chrome and Firefox builds. Load the Firefox manifest from `dist/firefox` in `about:debugging#/runtime/this-firefox`. This build supports Firefox 121.0 and later.

For a new Firefox Add-ons submission, run `npm run build -- --firefox-amo` and package the **contents** of `dist/firefox-amo`. This target declares that pop_OUT collects no data without asking (and, once the leaderboard and the accounts have a server, what Firefox has to ask about) and sets the minimum to Firefox 140 on desktop and 142 on Android, where Mozilla supports the data-consent declaration. Firefox 121 rejects a manifest containing that field. The store build keeps the same add-on ID and leaves the local build available. [Mozilla's submission requirements](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/) · [Firefox manifest compatibility issue](https://bugzilla.mozilla.org/show_bug.cgi?id=1996829)

The version declaration follows Mozilla's platform support. Extension behavior on Android still needs testing, so leave Firefox for Android unticked in the Add-ons upload form for now. Before uploading, run `npm run lint:firefox`: it builds `dist/firefox-amo` and checks it with addons-linter, the checker Firefox Add-ons runs on upload (CI runs it on every change).

Safari has no idle or notifications API. The timer and nudges work there, but "Away" detection and the notification fallback are off.

## For Firefox Add-ons reviewers

The Add-ons package is bundled with esbuild but not minified. From `extension/`, `npm run source:zip` writes `dist/pop_OUT-extension-source.zip` (the committed extension folder and the files it shares with the other apps, listed in `extension/shared-files.mjs`); upload it as the source code. CI rebuilds the package from that archive on every pull request and checks it is identical. The reviewer's build steps (Node.js 24, `npm ci`, `node build.mjs --firefox-amo`) and the reasons for each permission are in [extension/BUILDING.md](../extension/BUILDING.md).
