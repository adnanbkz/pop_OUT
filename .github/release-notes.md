**pop_OUT {{VERSION}} is a public beta.** Tell pop_OUT what you're working on. When you drift off, your pet pops out to bring you back. Everything runs on your device: no account, no server, no tracking ([privacy policy](https://github.com/adnanbkz/pop_OUT/blob/main/docs/PRIVACY.md)).

## Download

| Platform | File | How to install |
|---|---|---|
| **Windows 10/11** | `pop_OUT_{{VERSION}}_x64-setup.exe` (or the `.msi`) | Run it. These builds aren't code-signed yet, so Windows SmartScreen may warn you: choose **More info → Run anyway**. `…_x64_portable.exe` runs without installing. |
| **Linux** (Debian, Ubuntu and derivatives) | `pop_OUT_{{VERSION}}_amd64.deb` or `…_arm64.deb` | `sudo apt install ./pop_OUT_{{VERSION}}_amd64.deb`, then open **pop_OUT** from your app launcher. |
| **Linux** (Fedora, openSUSE and other RPM distributions) | `pop_OUT-{{VERSION}}-1.x86_64.rpm` or `…-1.aarch64.rpm` | `sudo dnf install ./pop_OUT-{{VERSION}}-1.x86_64.rpm` (on openSUSE, `sudo zypper install …`), then open **pop_OUT** from your app launcher. |
| **Linux** (any distribution, no install) | `pop_OUT_{{VERSION}}_amd64.AppImage` or `…_aarch64.AppImage` | `chmod +x pop_OUT_{{VERSION}}_amd64.AppImage`, then run it. It doesn't update itself. The `.AppImage.sources.txt` file next to it lists the source code of the libraries it carries. |
| **Chrome, Edge, Brave, Arc** | `pop_OUT_{{VERSION}}_extension-chrome.zip` | Unzip it. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the unzipped folder. |
| **Firefox** | `pop_OUT_{{VERSION}}_extension-firefox.zip` | Unzip it. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…** and pick `manifest.json`. Firefox removes temporary add-ons when it closes; the signed version will come through Firefox Add-ons. |

`pop_OUT_{{VERSION}}_extension-firefox-amo.zip` is the package for the Firefox Add-ons store.

Android and iOS aren't in this release. They will come through Google Play and the App Store; until then you can build them from source ([Android](https://github.com/adnanbkz/pop_OUT/tree/main/android), [iOS](https://github.com/adnanbkz/pop_OUT/tree/main/ios)).

## What's new

**Every app** speaks English, Chinese, Spanish, Arabic (right to left) and French.

**Browser extension**
- **Take me back** in the nudge returns you to your work tab in one click. The nudge can also allow a site for this session, and the popup can add it to your preset.
- A summary when you reach your goal, and your last 7 days in the popup. Only numbers are kept, for 14 days, and **Delete daily totals** in Settings erases them.
- Keyboard shortcuts: Alt+Shift+O opens pop_OUT, Alt+Shift+K pauses or resumes, and Alt+Shift+J moves to the pet's buttons when it pops out (Control+Shift+O, K and J on a Mac). You can change them in your browser's extension shortcuts.
- All ten pets, and the pet's message works with screen readers.
- Time while your computer sleeps no longer counts as focus. Allowed sites can include a port (`localhost:3000`), `*.example.com` or a local folder.

**Windows**
- A session survives quitting, a crash, a restart or an update: it resumes if pop_OUT opens again within an hour, otherwise it is saved to your statistics. Time while the PC sleeps never counts.
- Nudges have a fourth answer, **Always allow in** your preset (for example, *Always allow in Work*), and Insights can **Block** a detour or mark it **It's work**.
- The tray offers your last three tasks to start again. Started with Windows, pop_OUT waits in the tray.
- During a presentation or a full-screen game or video, good news waits. With several monitors, the pet walks onto the one you're using.
- Optional keyboard shortcuts (off by default), and Windows notifications when the desktop pet is hidden.
- **Reset local history** deletes your statistics and recent tasks from every copy on disk right away. Removing a pet or a preset also takes it out of the backup copy right away.

**Linux**
- New `.rpm` and AppImage packages next to the `.deb`.
- Named presets (Work, Study, Project or your own), a one-click chip for every open app, and apps shown by name and icon.
- The timer pauses when you're away or the screen is locked, reminds you again while you stay distracted, and keeps your session paused if you close the app.
- Your data is now in three small files that only your user account can read. An ended session is deleted at once, and only today's focus total is kept.

**Android and iOS** (build from source)
- Android: a session notification with a break and resume button, a Quick Settings tile, a Calm pet setting, and 90 days of focus history you can delete. Nothing it keeps goes into a cloud backup or onto a new phone.
- iOS: Break, Resume and End buttons on the Live Activity, text that follows your iPhone's text size, and VoiceOver labels on every control.

## Still beta, or missing

- Android and iOS aren't in the stores yet.
- The Windows installers aren't code-signed, so SmartScreen warns on first run.
- The Firefox zip installs only as a temporary add-on until the Firefox Add-ons version is signed.
- Linux detects your active app automatically on X11 and on wlroots compositors such as Sway. On GNOME Wayland and KDE Plasma Wayland the timer is manual.
- On Linux, Pip is the only pet, nudges arrive as desktop notifications instead of popping out over your app, and presets list apps, not websites.
- pop_OUT never checks for updates (it makes no network requests). To update, download the new release.
- Found a bug? [Open an issue](https://github.com/adnanbkz/pop_OUT/issues).

## Check your download

`SHA256SUMS.txt` lists the SHA-256 checksum of every file in this release. Download it into the same folder as your file, then:

- **Linux:** `sha256sum -c SHA256SUMS.txt --ignore-missing`
- **macOS:** `shasum -a 256 -c SHA256SUMS.txt --ignore-missing`
- **Windows (PowerShell):** `Get-FileHash .\pop_OUT_{{VERSION}}_x64-setup.exe` (use your file's name)

On Linux and macOS each file you downloaded should say `OK`. On Windows, the long hash must match the line for that file in `SHA256SUMS.txt` (capital letters don't matter). If it doesn't match, delete the file and download it again.
