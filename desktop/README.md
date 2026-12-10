# pop_OUT for Linux

pop_OUT runs a focus timer in a Tauri 2 window. It works offline and comes in Spanish and English.

## Focus with Pip

1. Open a work app, switch back to pop_OUT, and select **Add** next to its name. Repeat for each work app.
2. Enter a task and duration and start the session. Switch to an app in your list to start counting.
3. Switch to a different app. The timer stops, and Pip sends one desktop notification after the selected delay. Choose 10, 30 (default), or 60 seconds. Return to a work app to continue from where you left off.

You can pause at any time. The pop_OUT window and windows without a detected application leave the timer waiting. Leave the app list empty for a manual timer. Closing pop_OUT ends the session. The language, duration, reminder delay and work-app lists are saved on this device. X11 and Wayland have separate lists because they identify apps differently.

## Desktop support

- **Wayland** uses the compositor's foreign-toplevel management protocol. Tested on Sway with native Wayland apps. The detector uses each app ID and activation state.
- **X11** uses the window manager's active-window events, application class and window PID. The PID is used to ignore pop_OUT itself.
- **Other desktop configurations** keep manual mode when the desktop does not expose a compatible focus API. This includes GNOME Wayland and KDE Plasma Wayland in this build.

The detector processes local events. It does not subscribe to screenshots or record window titles, URLs, or text. [Wayland protocol](https://github.com/swaywm/wlr-protocols/blob/master/unstable/wlr-foreign-toplevel-management-unstable-v1.xml) · [X11 protocol](https://specifications.freedesktop.org/wm/latest-single/)

The package installs `notify-send` for desktop notifications. Linux notification settings can silence them. Pip also displays the reminder in the app while you are distracted.

## Build a Debian package

Use a Debian 12 or Ubuntu system with WebKitGTK 4.1, Rust and Node.js. Install the [Tauri Linux prerequisites](https://v2.tauri.app/start/prerequisites/) on the build machine.

From this directory:

```sh
npm ci
npm test
npm run build
```

The build produces a `.deb` in `src-tauri/target/release/bundle/deb/`. Install it with `sudo apt install ./path/to/package.deb` and open **pop_OUT** from the app launcher. Use a package built for your CPU architecture.
