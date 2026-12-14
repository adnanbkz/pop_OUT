# pop_OUT Mac for local testing

This app is independent of the Safari extension. It uses the desktop timer and Pip
in an AppKit window. Each running browser counts as one application. Use the
Safari extension for rules about individual websites.

## Build on a Mac with Xcode and Node 24

From the repository root, run these commands.

```sh
(cd extension && npm ci)
./macos/build.sh
```

The script uses the project's esbuild dependency and the local Swift 6 compiler.
It prints the path to a fresh, ad hoc signed app for this Mac. Copy **pop_OUT Mac.app**
from there to your Applications folder. Keep **pop_OUT.app**, which manages Safari.
This is a test build for the local architecture and OS, with no notarization or updater.

## Try it

1. Enter a task. Leave the app list empty to run a manual timer.
2. Start the session. Pause, quit and reopen. Check that the session resumes only
   when you press Resume. Choose New session to end it.
3. Pick one open app, choose a short reminder delay and start. Switch to that
   app to advance the countdown. Switch to another to pause it. Watch the Dock
   for a badge and return to your work app to clear it.

macOS sends app changes, display sleep and wake events to the window. It uses
bundle IDs and app names. It reads no window titles or browser content.
The test build has Dock alerts and no keyboard or mouse inactivity detection.
Pip stays inside the window. The web view uses temporary storage. Settings,
the unfinished session and today's total live in three private files under
`~/Library/Application Support/io.github.adnanbkz.popout.mac.test/`.
Quit before moving that directory to the Trash to reset this build.
