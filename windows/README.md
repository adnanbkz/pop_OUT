# pop_OUT for Windows

**A tiny, 100% local, native Windows 10/11 focus companion that pulls you out of autopilot.**

Built with **Tauri 2 + native Win32 APIs (`windows-sys`)**, `pop_OUT for Windows` watches which Windows app or browser tab you are actually using — event-driven, without a server, and without sending a single byte off your PC.

---

## Highlights

- **Event-driven native Win32 tracking:**
  Uses `SetWinEventHook` (`EVENT_SYSTEM_FOREGROUND` + an `EVENT_OBJECT_NAMECHANGE` hook that listens only to the app in front and moves with it) on a sleeping Win32 message thread, so title changes in background apps never wake `pop_OUT` up. Windows notifies `pop_OUT` the instant you switch apps (e.g. `Code.exe` → `Discord.exe`) or switch tabs in Edge, Chrome, Firefox, Brave, Opera, or Arc. There is no polling loop: during a session `pop_OUT` only wakes for its own deadlines (the end of your grace period, the next idle check, a break ending, your goal), plus a 1-second clock while its window is on screen. Between sessions nothing runs, and the desktop pet holds still. (CPU use hasn't been measured on Windows yet, so we don't quote a number.)
- **Microsoft Edge profiles:** Edge adds the profile name to its window titles ("lofi - YouTube - Work"). `pop_OUT` knows Edge's default names, and learns a custom one the first time Edge's New Tab page, or a window with several tabs ("lofi - YouTube and 2 more pages - Claude": Edge always puts the profile after "and 2 more pages"), is in front after it starts. Until then a blocked site's pages are still caught ("lofi - YouTube - Adnan"). In a profile named after a site, though ("lofi - YouTube - Claude", "YouTube - Claude"), the page counts as that site until then: with a single profile Edge adds no name, and "Video script - YouTube - Google Docs" (with or without "and 2 more pages") is a document, not YouTube. The name of a blocked or well-known distracting site is never taken for a profile.
- **Native idle detection:** Uses Win32 `GetLastInputInfo` to automatically pause your focus timer when you step away from keyboard/mouse.
- **Transparent always-on-top floating pet overlay:**
  When you stay off-track past your grace period, your animated companion (**Pip**, **Miso**, **Ollie**, or your own AI-generated 2D pet) ambushes you without stealing keyboard focus: it vanishes from its spot, drops in from the top corner of the screen, walks to the top middle and shouts a huge pixel-art **"DON'T GET DISTRACTED!"** bubble, with *"I'm back on it"*, *"5 min break"*, *"Allow this session"* and *"Always allow in {preset}"* buttons. With several monitors it drops in on the one you're working on. (Turn the ambush off in Settings and it speaks from its corner instead.) During a presentation, a full-screen game or video, or Windows' quiet hours, good news waits for later and nudges don't walk across the screen. A 5-minute break ends with a "break's over" line.
- **Windows notifications when the pet is hidden:**
  Turn off "Always show draggable pet on desktop" and nudges, milestones and "goal reached" come as Windows notifications (with the same answers), which screen readers read and Do not disturb holds. If Windows won't show them (not installed, or notifications off for `pop_OUT`), the pet pops out as before.
- **Teach a preset in one click:**
  "Always allow in {preset}" on a nudge, and *Block* / *It's work* under each top detour in Insights, add the app or site to the preset.
- **Windows System Tray & Compact Floating Pill:**
  Lives quietly in the Windows system tray with a live countdown tooltip and localized right-click menu, or shrinks into a sleek always-on-top floating pill (`Ctrl+M`). With nothing running, the tray offers your last three tasks: *Start "Report" · 25 min*. Started with Windows, `pop_OUT` waits in the tray instead of opening its window.
- **Optional global shortcuts (off by default):**
  In Settings, pick `Ctrl+Alt+Shift` or `Ctrl+Alt` + **P** (pause/resume), **B** (close the pet's bubble) or **F** (start your last task). They use Windows' `RegisterHotKey`, so nothing reads your keyboard; they're off by default because a global shortcut takes those keys from every other app.
- **One-click open Windows apps picker:**
  Uses Win32 `EnumWindows` so you can add currently open Windows apps to any focus preset in one click.
- **5 major world languages (excluding Hindi):**
  **English (`en`)**, **简体中文 (`zh`)**, **Español (`es`)**, **العربية (`ar`, full RTL layout)**, and **Français (`fr`)** — including the Windows NSIS installer language selector and system tray menu.
- **Pixel-art look:** square corners, chunky pressable buttons, and two bundled pixel fonts (Press Start 2P and VT323, SIL Open Font License, in `public/fonts`), drawn over every theme. Nothing loads from the web.
- **6 themes + Match Windows:**
  Obsidian Dark, Cozy Paper, Midnight Forest, Sakura Dusk, Butter Cream and Botanical Matcha (plus automatic Windows light/dark matching). Small text meets WCAG AA contrast (4.5:1) in every theme.
- **100% local insights:**
  Daily focus minutes, 7-day chart, focus streak, and most frequent autopilot detours stored atomically in `%APPDATA%\io.github.adnanbkz.popout\state.json`, plus your last five task names (to start them again). *Reset local history* deletes both right away, with no older copy left behind (`state.json.bak`, or a damaged file kept aside); a session in progress then only adds what comes after the reset. Removing a pet or deleting a preset rewrites `state.json.bak` right away too, but leaves a damaged file kept aside (`state.corrupt-….json`): when nothing else could be read, that file is your only copy of everything from before, so only *Reset local history* deletes it. If such a save fails (disk full, the file held by another program), `pop_OUT` says so and tries again with every later save and once more when you quit. A save that fails or is cut short leaves no temporary copy behind. Detours are counted by app name (Discord, or the `.exe` name for other apps), well-known site (YouTube) or an entry from your own lists; other pages are counted together as "Other websites", and Store apps not on your lists as "Other apps". Window and tab titles are never saved. "Goal reached" shows how the session went (on track, off track, breaks) from a timeline of statuses and lengths only. Zero cloud, zero accounts, zero analytics.
- **Accessible:**
  The pet's window never takes keyboard focus, so a nudge is also shown in the main window (as an alert) and can be answered from the tray menu. The status is announced to screen readers, and with Windows animations turned off the pet doesn't walk across the screen.

---

## Network Block: what it changes and how to undo it

In **Network Block** mode, `pop_OUT` also blocks your preset's distracting sites for the whole PC while a session runs. Windows asks for admin rights (UAC) when the session starts and again when it ends. If you allow one of those sites during the session (**Always allow** on a nudge, or **It's work** in Insights), Windows asks once more, to take that site out of the block; if you say no, the block stays as it was until the session ends.

What it changes, and nothing else:
- **Hosts file** (`C:\Windows\System32\drivers\etc\hosts`): one block of lines between `# >>> pop_OUT Focus Shield START (auto-cleaned)` and `# <<< pop_OUT Focus Shield END`. Everything else in the file is kept byte for byte. If the file can't be read (or is saved as UTF-16), `pop_OUT` leaves it alone and tells you. A copy of the previous version is kept next to it as `hosts.pop_out.bak` while the block is on.
- **Windows Defender Firewall**: outbound block rules named `pop_OUT_Shield_IPs_0`, `pop_OUT_Shield_IPs_1`, … (only when a preset lists IP addresses).
- A note of what is active, `shield_receipt.json`, in `%APPDATA%\io.github.adnanbkz.popout`.

It is removed when the session ends, when you switch away from Network Block, with **Restore all blocks** (Presets or Settings) or **Restore blocked sites & IPs** (tray menu), and when you quit from the tray (open `pop_OUT` again within the hour and it picks the session back up: if the block was on when you quit, Windows asks to turn it back on, and when `pop_OUT` starts with Windows its window opens first to say why; if you had declined or removed the block, it doesn't ask). After a crash, a forced shutdown or a restart, `pop_OUT` removes it the next time it opens, unless it picks that same session back up; then the block stays until the session ends. Uninstalling removes it too, with the setup `.exe` or the `.msi` (Windows asks for admin rights only if a block is still on).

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
│   │   ├── i18n.ts         # EN, ZH, ES, AR (RTL), FR dictionary
│   │   ├── brain.ts        # 5-language local companion rules (no AI / no network)
│   │   ├── match.ts        # Windows .exe + browser tab title matcher
│   │   ├── pets.ts         # v1 sprite format, AI prompt generator, 12 FPS safety cap
│   │   ├── engine.ts       # Pure, deterministic session state machine & 7-day insights
│   │   ├── evaluation.ts   # Runs session checks one at a time (sleep guard, Instant Shield)
│   │   ├── sound.ts        # Offline Web Audio gentle chimes (0 KB assets)
│   │   └── bridge.ts       # Tauri v2 invoke/event bridge (+ browser preview fallback)
│   ├── ui/                 # Custom Fluent titlebar, 5 views, 6 themes, compact bar
│   │   └── preview-pet.ts  # Stand-in pet for the browser preview (never loaded by the app)
│   └── overlay/            # Transparent always-on-top corner pet window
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
└── tests/                  # Unit tests (`npm test`): matcher, engine, 5-language i18n, pets, contrast…
```

> **Note on collaboration:** This folder lives under `windows/` so it does not conflict with `desktop/` in PR #6 (`codex/linux-desktop`). `src-tauri/src/platform/win32.rs` and `src/shared/` are kept cleanly decoupled so Linux, macOS, and Windows can later share a single unified `desktop/` codebase.
