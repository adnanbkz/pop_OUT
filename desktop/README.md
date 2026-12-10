# pop_OUT for Linux

pop_OUT runs a focus timer in a Tauri 2 window. It works offline and comes in Spanish and English.

## Focus with Pip

1. Open a work app, switch back to pop_OUT, and select **Add** next to its name. Repeat for each work app.
2. Enter a task and duration and start the session. Switch to an app in your list to start counting.
3. Switch to a different app. The timer stops, and Pip sends one desktop notification after 30 seconds away. Return to a work app to continue from where you left off.

You can pause at any time. The pop_OUT window and windows without a detected application class leave the timer waiting. Leave the app list empty for a manual timer. Closing pop_OUT ends the session.

Application detection requires a local X11 session and a window manager that publishes the active window. On Wayland, pop_OUT offers the manual timer. The tracker reads the application's X11 class and the window PID used to ignore pop_OUT itself. It keeps the latest app in memory and does not read window titles, URLs, or text. The display is monitored through window manager events. [X11 active window specification](https://specifications.freedesktop.org/wm/latest-single/)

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
