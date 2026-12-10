# pop_OUT for Linux

This first desktop version runs a manual focus timer in a Tauri 2 window. Enter a task and duration, then start, pause or resume the countdown. Pip displays the session state in the window. The app comes with Spanish and English, requires no extension or account, and runs offline. Closing the window ends the session. Automatic app detection and desktop notifications are outside this prototype.

## Build a Debian package

Use a Debian 12 or Ubuntu system with WebKitGTK 4.1, Rust and Node.js. Install the [Tauri Linux prerequisites](https://v2.tauri.app/start/prerequisites/) on the build machine.

From this directory:

```sh
npm ci
npm test
npm run build
```

The build produces a `.deb` in `src-tauri/target/release/bundle/deb/`. Install the package with `sudo apt install ./path/to/package.deb` and open **pop_OUT** from the app launcher. Use a package built for your CPU architecture.

The UI and Pip image ship inside the binary. The window has no Tauri commands, plugins, or server to start. The countdown computes time from a deadline and refreshes the seconds while visible.
