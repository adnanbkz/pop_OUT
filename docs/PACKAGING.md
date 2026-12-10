# Firefox packages

From `extension/`, run `npm ci` and `npm run build` for the local Chrome and Firefox builds. Load the Firefox manifest from `dist/firefox` in `about:debugging#/runtime/this-firefox`. This build supports Firefox 121.0 and later.

For a new Firefox Add-ons submission, run `npm run build -- --firefox-amo` and package the **contents** of `dist/firefox-amo`. This target declares that pop_OUT collects no data and sets the minimum to Firefox 140 on desktop and 142 on Android, where Mozilla supports the data-consent declaration. Firefox 121 rejects a manifest containing that field. The store build keeps the same add-on ID and leaves the local build available. [Mozilla's submission requirements](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/) · [Firefox manifest compatibility issue](https://bugzilla.mozilla.org/show_bug.cgi?id=1996829)

The version declaration follows Mozilla's platform support. Extension behavior on Android still needs testing.
