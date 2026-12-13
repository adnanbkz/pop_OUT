# pop_OUT for Linux

pop_OUT runs a focus timer in a Tauri 2 window. It works offline and comes in English, Simplified Chinese, Spanish, Arabic and French, like the Windows app. It follows your system language until you pick one from the menu at the top; Arabic lays the window out right to left.

## Focus with Pip

1. Pick a preset under **Work apps**: **Work**, **Study** or **Project**. Each preset has its own list of work apps; **New preset** adds one, and **Rename** lets you rename or delete the selected one. To fill the list, select your work apps under **Open now**, which shows every app with an open window. For an app that isn't open yet, open it, switch back to pop_OUT and select **Add** next to its name.
2. Enter a task and duration and start the session. Switch to an app in your list to start counting.
3. Switch to a different app. The timer stops, and Pip sends a desktop notification that names your task after the selected delay (10, 30 or 60 seconds; 30 by default). If you stay away, Pip reminds you again every 2 minutes (or every 5, or never). Return to a work app and the reminder disappears; the timer continues from where you left off.
4. When the time is up, pop_OUT sends a notification and shows how the session went: minutes focused, how often you drifted and your longest streak. The ready screen shows today's focus total.

You can pause at any time. The pop_OUT window and windows without a detected application leave the timer waiting. Leave the app list empty for a manual timer. The taskbar title shows the minutes left, and pop_OUT asks for attention there when Pip nudges you.

The timer also pauses while you are away: after 5 minutes without keyboard or mouse input (2, 10 or 15 in **More settings**), and while the screen is locked. Those idle minutes are not counted as focus. This works in manual sessions too.

If you close pop_OUT, log out or it crashes during a session, the session comes back paused the next time you open it. Opening pop_OUT again while it runs brings the open window to the front instead of starting a second timer.

The language, duration, reminder settings, presets and their work-app lists, the session in progress and today's focus total are saved on this device, as small files in `~/.local/share/io.github.adnanbkz.popout` that only your user can read. Ending a session deletes its file right away, and a deleted preset leaves no copy behind. Only today's total is kept: at midnight pop_OUT deletes it, whatever screen it shows (if the computer is asleep then, as soon as it wakes), or the next time you open pop_OUT if it was closed then. Each preset keeps separate X11 and Wayland lists because the two identify apps differently. If you used an earlier version, your old list is now the **Work** preset.

## How Linux differs from the other pop_OUT apps

- **Pip is the only pet.** Miso, Ollie and the other pets, and importing a pet of your own, are in the other pop_OUT apps for now.
- **The nudge is a notification.** When you drift, Pip reminds you with a desktop notification and changes mood in the pop_OUT window. It doesn't pop out over the app you're using.
- **Presets list apps, not websites.** A browser counts as one app, whatever site is open. To allow or flag single websites, use the browser extension.
- **GNOME Wayland and KDE Plasma Wayland get a manual timer** (see below).

## Desktop support

- **Wayland** uses the compositor's foreign-toplevel management protocol. Tested on Sway with native Wayland and XWayland apps. The detector uses each app ID and activation state.
- **X11** uses the window manager's active-window events, application class and window PID. The PID and pop_OUT's own names are used to ignore pop_OUT itself.
- **Other desktop configurations** keep manual mode when the desktop does not expose a compatible focus API. This includes GNOME Wayland and KDE Plasma Wayland in this build.

Away detection uses the compositor's idle notifications on Wayland (Sway, KDE Plasma, Hyprland and others) and the X server's idle-time alarms on X11. Screen locks come from systemd-logind and from the screensaver of GNOME, KDE, Xfce, Cinnamon and MATE. Desktops without these keep working; the timer just doesn't pause on its own. systemd-logind also tells pop_OUT when the computer wakes from sleep, so a day that ended while it slept starts at once.

The detector processes local events. It does not subscribe to screenshots or record window titles, URLs, or text. For **Open now** it reads the app ID (Wayland) or application class (X11) of each open window; that list is only shown, never saved. To show apps by name and icon (Firefox instead of org.mozilla.firefox), pop_OUT reads the installed `.desktop` launcher files and their icons from your disk, in your system language. Apps without one show their ID. The Wayland protocol also sends window titles; pop_OUT drops them without reading or storing them. [Wayland protocol](https://github.com/swaywm/wlr-protocols/blob/master/unstable/wlr-foreign-toplevel-management-unstable-v1.xml) · [X11 protocol](https://specifications.freedesktop.org/wm/latest-single/)

Notifications go straight to your desktop's notification service over the local D-Bus session bus. Linux notification settings can silence them. Pip also shows the reminder in the app while you are distracted.

## Install

Each release has three Linux packages, for 64-bit PCs (`amd64`/`x86_64`) and ARM (`arm64`/`aarch64`):

- **Debian, Ubuntu, Linux Mint, Pop!_OS:** `pop_OUT_…_amd64.deb`. Install it with `sudo apt install ./pop_OUT_…_amd64.deb`.
- **Fedora, openSUSE, RHEL:** `pop_OUT-…-1.x86_64.rpm`. Install it with `sudo dnf install ./pop_OUT-…-1.x86_64.rpm` (or `sudo zypper install` on openSUSE).
- **Other distributions:** `pop_OUT_…_amd64.AppImage` runs without installing. Make it executable with `chmod +x pop_OUT_…_amd64.AppImage`, then open it. It is larger because it carries its own copy of GTK and WebKitGTK; the `.sources.txt` file next to it on the release page says where to get their source code.

Then open **pop_OUT** from your app launcher. pop_OUT never checks for updates on its own (it makes no network requests), so download a new release to update. The packages install the MIT license, [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) (the license and copyright notices of every Rust library in the program) under `/usr/share/doc/pop-out/` (the .rpm puts the license in `/usr/share/licenses/pop-out/`).

## Build the packages

Use a Debian 12 or Ubuntu 22.04 (or newer) system with WebKitGTK 4.1, Rust and Node.js. Install the [Tauri Linux prerequisites](https://v2.tauri.app/start/prerequisites/) on the build machine.

From this directory:

```sh
npm ci
npm test
(cd src-tauri && cargo test --locked && cargo clippy --locked --all-targets -- -D warnings)
npm run build
```

`npm test` checks the interface logic and the package settings; `cargo test` checks the focus, idle and notification code.

When `src-tauri/Cargo.lock` changes, run `npm run licenses` (it needs cargo) and commit the new `THIRD_PARTY_LICENSES.md`. It copies each Rust library's license, copyright and NOTICE files from the crates cargo downloaded. `npm test` fails while the file lists different crates than `Cargo.lock`, and CI runs `npm run licenses -- --check` to catch any other difference.

The build writes a `.deb`, an `.rpm` and an AppImage to `src-tauri/target/release/bundle/` (`deb/`, `rpm/` and `appimage/`). Each package works on the CPU architecture it was built on. Building the AppImage downloads Tauri's packaging tools from GitHub; the app itself never goes online.

The AppImage carries unmodified copies of the build system's libraries, most of them under the LGPL. After `npm run build`, `npm run appimage-sources` checks that it also carries every license text their copyright notices name (from `src-tauri/packaging/common-licenses/`), and writes `<AppImage>.sources.txt` next to it: the exact source package and version of every bundled library, with a link to its source code. CI runs it and attaches the list to each release.
