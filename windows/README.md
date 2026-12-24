# pop_OUT for Windows

**A tiny, 100% local, native Windows 10/11 focus companion that pulls you out of autopilot.**

Built with **Tauri 2 + native Win32 APIs (`windows-sys`)**, `pop_OUT for Windows` watches which Windows app or browser tab you are actually using — event-driven, without a server, and without sending a single byte off your PC.

---

## Highlights

- **Event-driven native Win32 tracking:**
  Uses `SetWinEventHook` (`EVENT_SYSTEM_FOREGROUND` + an `EVENT_OBJECT_NAMECHANGE` hook that listens only to the app in front and moves with it) on a sleeping Win32 message thread, so title changes in background apps never wake `pop_OUT` up. Windows notifies `pop_OUT` the instant you switch apps (e.g. `Code.exe` → `Discord.exe`) or switch tabs in Edge, Chrome, Firefox, Brave, Opera, or Arc. There is no polling loop: during a session `pop_OUT` only wakes for its own deadlines (the end of your grace period, the next idle check, a break ending, your goal), plus a 1-second clock while its window is on screen. Between sessions nothing runs, and the desktop pet holds still. (CPU use hasn't been measured on Windows yet, so we don't quote a number.)
- **Microsoft Edge profiles:** Edge adds the profile name to its window titles ("lofi - YouTube - Work"). `pop_OUT` knows Edge's default names, and learns a custom one the first time Edge's New Tab page, or a window with several tabs ("lofi - YouTube and 2 more pages - Claude": Edge always puts the profile after "and 2 more pages"), is in front after it starts. Until then a blocked site's pages are still caught ("lofi - YouTube - Adnan"). In a profile named after a site, though ("lofi - YouTube - Claude", "YouTube - Claude"), the page counts as that site until then: with a single profile Edge adds no name, and "Video script - YouTube - Google Docs" (with or without "and 2 more pages") is a document, not YouTube. The name of a blocked or well-known distracting site is never taken for a profile.
- **Native idle detection:** Uses Win32 `GetLastInputInfo` to automatically pause your focus timer when you step away from keyboard/mouse.
- **A pet that holds you to your task, on your desktop:**
  120 pixel pets drawn by our own code (**Mofle**, a peach hamster, is the first one), each with 22 animations and a trick of its own, or a pet you bring. When you stay off the task past the time you chose, it asks you back in its own voice, with *Take me back*, *Give me 5 min*, *It's for the task* and *Always goes with {profile}*. You choose the tone: *gentle* (two reminders at most), *normal* (three) or *firm* (it also comes to the middle of the screen you're working on). It never takes the keyboard. During a presentation, a full-screen game or video, or Windows' quiet hours, good news waits for later and nudges don't walk across the screen.
- **Your list of the day:** write what you want to do, start one, and at the end say if it's done, nearly or for later. What you didn't finish is there tomorrow, without a reproach.
- **Windows notifications when the pet is hidden:**
  Turn off *Keep it on the desktop* and nudges, milestones and "goal reached" come as Windows notifications (with the same answers), which screen readers read and Do not disturb holds. If Windows won't show them (not installed, or notifications off for `pop_OUT`), the pet pops out as before.
- **Teach a profile in one click:**
  *Always goes with {profile}* on a nudge, and *Goes with the task* / *Distracts me* next to each detour in the Diary, add the app or site to the profile.
- **Windows System Tray & Compact Floating Pill:**
  Lives quietly in the Windows system tray with a live countdown tooltip and localized right-click menu, or shrinks into a sleek always-on-top floating pill (`Ctrl+M`). With nothing running, the tray offers your last three tasks: *Start "Report" · 25 min*. Started with Windows, `pop_OUT` waits in the tray instead of opening its window.
- **Optional global shortcuts (off by default):**
  In Settings, pick `Ctrl+Alt+Shift` or `Ctrl+Alt` + **P** (pause/resume), **B** (close the pet's bubble) or **F** (start your last task). They use Windows' `RegisterHotKey`, so nothing reads your keyboard; they're off by default because a global shortcut takes those keys from every other app.
- **One-click open Windows apps picker:**
  Uses Win32 `EnumWindows` so you can add currently open Windows apps to any focus profile in one click.
- **5 major world languages (excluding Hindi):**
  **English (`en`)**, **简体中文 (`zh`)**, **Español (`es`)**, **العربية (`ar`, full RTL layout)**, and **Français (`fr`)** — including the Windows NSIS installer language selector and system tray menu.
- **Pixel-art look:** each theme is a place where the pet lives, drawn by code like the pets, with the Jersey pixel fonts (SIL Open Font License, in `../design/fonts`). Every square takes a whole number of your screen's pixels, so it stays sharp at 125 % or 150 %. Nothing loads from the web.
- **6 places + Match Windows:**
  Study, Attic, Forest, Cherry trees, Bakery and Tea room (plus automatic Windows light/dark matching). Text meets WCAG AA contrast (4.5:1) in every one of them.
- **A diary that stays here:**
  Focus minutes by day, days in a row (one missed day a week is forgiven) and what takes you away, stored atomically in `%APPDATA%\io.github.adnanbkz.popout\state.json`, plus your list of the day and your last five task names (to start them again). *Delete my diary* deletes the days, the finished tasks and those names right away, with no older copy left behind (`state.json.bak`, or a damaged file kept aside); a session in progress then only adds what comes after that. Removing a pet or deleting a profile rewrites `state.json.bak` right away too, but leaves a damaged file kept aside (`state.corrupt-….json`): when nothing else could be read, that file is your only copy of everything from before, so only *Delete my diary* deletes it. If such a save fails (disk full, the file held by another program), `pop_OUT` says so and tries again with every later save and once more when you quit. A save that fails or is cut short leaves no temporary copy behind. Detours are counted by app name (Discord, or the `.exe` name for other apps), well-known site (YouTube) or an entry from your own lists; other pages are counted together as "Other websites", and Store apps not on your lists as "Other apps". Window and tab titles are never saved. "Goal reached" shows how the session went (on track, off track, breaks) from a timeline of statuses and lengths only. Zero cloud, zero accounts, zero analytics.
- **Accessible:**
  The pet's window never keeps keyboard focus (after a click on it, your window gets it back), so a nudge is also shown in the main window (as an alert) and can be answered from the tray menu. The status is announced to screen readers, and with Windows animations turned off the pet doesn't walk across the screen.

---

## Network Block: what it changes and how to undo it

With **Block it on the network too** (Settings), `pop_OUT` also blocks your profile's distracting sites for the whole PC while a session runs. Windows asks for admin rights (UAC) when the session starts and again when it ends. If you allow one of those sites during the session (**Always goes with** on a nudge, or **Goes with the task** in the Diary), Windows asks once more, to take that site out of the block; if you say no, the block stays as it was until the session ends.

What it changes, and nothing else:
- **Hosts file** (`C:\Windows\System32\drivers\etc\hosts`): one block of lines between `# >>> pop_OUT Focus Shield START (auto-cleaned)` and `# <<< pop_OUT Focus Shield END`. Everything else in the file is kept byte for byte. If the file can't be read (or is saved as UTF-16), `pop_OUT` leaves it alone and tells you. A copy of the previous version is kept next to it as `hosts.pop_out.bak` while the block is on.
- **Windows Defender Firewall**: outbound block rules named `pop_OUT_Shield_IPs_0`, `pop_OUT_Shield_IPs_1`, … (only when a profile lists IP addresses).
- A note of what is active, `shield_receipt.json`, in `%APPDATA%\io.github.adnanbkz.popout`.

It is removed when the session ends, when you choose another way in Settings, with **Remove the block** (window) or **Remove the network block** (tray menu), and when you quit from the tray (open `pop_OUT` again within the hour and it picks the session back up: if the block was on when you quit, Windows asks to turn it back on, and when `pop_OUT` starts with Windows its window opens first to say why; if you had declined or removed the block, it doesn't ask). After a crash, a forced shutdown or a restart, `pop_OUT` removes it the next time it opens, unless it picks that same session back up; then the block stays until the session ends. Uninstalling removes it too, with the setup `.exe` or the `.msi` (Windows asks for admin rights only if a block is still on).

**Without opening the app**, run this in a terminal (Windows asks for admin rights once):

```powershell
& "$env:LOCALAPPDATA\pop_OUT\pop-out-windows.exe" --clear-shield
```

Installed with the `.msi`? Use `& "$env:ProgramFiles\pop_OUT\pop-out-windows.exe" --clear-shield` instead. Portable: use the path of your `.exe`.

**By hand**, as a last resort: open Notepad as administrator, open the hosts file above, delete the lines from the `START` marker to the `END` marker, and save. Then, in an administrator terminal, remove any firewall rules: `netsh advfirewall firewall delete rule name=pop_OUT_Shield_IPs_0` (and `_1`, `_2`, … if they exist), and run `ipconfig /flushdns`.

---

## Download & Install on Windows 10 / 11

Download the installer from the [latest release](https://github.com/adnanbkz/pop_OUT/releases/latest). The packages aren't code-signed yet, so Windows SmartScreen may warn you: choose **More info → Run anyway**.

1. Run the **NSIS installer (`pop_OUT_<version>_x64-setup.exe`)**. It installs for your current user, needs no admin prompt, and lets you pick EN/ZH/ES/AR/FR.
2. Or use the **`.msi` installer**, or run `pop_OUT_<version>_x64_portable.exe` without installing.

Every pull request that touches `windows/` also builds these packages in **Actions → Windows Desktop Build** (artifact `pop_OUT-windows-x64-installers`).

*(Windows 10/11 already includes Microsoft Edge WebView2.)*

---

## Build from source on Windows

Prerequisites:
- [Node.js 20+](https://nodejs.org)
- [Rust (MSVC toolchain)](https://rustup.rs) + Visual Studio Build Tools (C++ workload)

```powershell
cd windows
npm ci
npm run typecheck
npm test
npm run build
npm run tauri:build
```

Outputs:
- `src-tauri/target/release/bundle/nsis/*.exe` — Multi-language Windows installer
- `src-tauri/target/release/bundle/msi/*.msi` — Windows MSI installer
- `src-tauri/target/release/pop-out-windows.exe` — Portable executable

---

## Architecture (easy to unify with `desktop/` later)

```text
windows/
├── src/
│   ├── shared/
│   │   ├── types.ts        # Settings, presets, session, active window, daily stats
│   │   ├── i18n/           # The app's texts, one file per language (AR is RTL)
│   │   ├── brain.ts        # Picks what the pet says (no AI / no network), from ../pets/voices
│   │   ├── profile.ts      # A profile as two lists: goes with the task, distracts me
│   │   ├── clean.ts        # Reads saved data and puts right what is damaged, field by field
│   │   ├── storage.ts      # Saves and loads, and what to do with a damaged file
│   │   ├── pets.ts         # Pets you bring, the text for an image AI, 12 FPS safety cap
│   │   ├── evaluation.ts   # Runs session checks one at a time (sleep guard, Instant Shield)
│   │   ├── sound.ts        # Offline Web Audio gentle chimes (0 KB assets)
│   │   └── bridge.ts       # Tauri v2 invoke/event bridge (+ browser preview fallback)
│   ├── ui/                 # One file per page (home, pets, profiles, diary, settings)
│   │   ├── session.ts      # Starting, checking and ending a session
│   │   ├── bubbles.ts      # When the pet speaks, and how
│   │   ├── cannot-start.ts # What the window says if the rules cannot start
│   │   └── preview.ts      # `npm run preview`: the app in a browser (never loaded by the app)
│   └── overlay/            # The pet's own see-through window
├── src-tauri/
│   ├── src/
│   │   ├── main.rs         # Tauri commands, compact window sizing, close-to-tray
│   │   ├── platform/
│   │   │   ├── mod.rs      # Cross-platform ActiveWindowInfo / RunningAppInfo API
│   │   │   ├── shield.rs   # Network Block: hosts + firewall changes, receipt, --clear-shield
│   │   │   ├── toast.rs    # Windows notifications (WinRT) when the pet is hidden
│   │   │   └── win32.rs    # SetWinEventHook, GetLastInputInfo, EnumWindows, HKCU Run, RegisterHotKey
│   │   ├── overlay.rs      # Work-area corner positioning above the Windows taskbar
│   │   ├── tray.rs         # System tray icon, live tooltip, localized menu, recent tasks
│   │   ├── hotkeys.rs      # Optional global shortcuts (which keys, which command)
│   │   ├── notify.rs       # Windows notification XML and its buttons
│   │   └── storage.rs      # Atomic local JSON persistence in %APPDATA%
│   ├── capabilities/       # Tauri v2 strict local-only capability
│   ├── nsis/hooks.nsh      # Uninstaller removes a leftover Network Block
│   ├── wix/uninstall-cleanup.wxs # Same for the .msi uninstaller
│   └── tauri.conf.json     # Main + overlay windows, strict CSP, NSIS/MSI bundle
└── tests/                  # Tests of the app (`npm test`): sessions, saving, 5-language texts, pets, contrast…
```

**The rules are not here.** What counts as focus, when the pet speaks and how days are counted live once,
in Rust, for all the apps: [`crates/popout-core`](../crates/popout-core). This app loads them as
`popout.wasm`, a file inside the app, and calls them through
[`crates/popout-wasm/core.ts`](../crates/popout-wasm). It is saved in the repository, so building the
app does not build it. The cases every app must pass are in [`rules/`](../rules).

Shared with the other apps: `../design` (colours, shapes and letters), `../pets` (drawings, voices and the
player that moves them) and `../crates/popout-pets` (the program that draws every pet and place).

> **Note on collaboration:** This folder lives under `windows/` so it does not conflict with `desktop/` in PR #6 (`codex/linux-desktop`). `src-tauri/src/platform/win32.rs` and `src/shared/` are kept cleanly decoupled so Linux, macOS, and Windows can later share a single unified `desktop/` codebase.
