**pop_OUT {{VERSION}} is a public beta.** Write down what you are going to do and pick the apps and sites that go with it. If you wander off, the clock stops and your pet comes to get you. Everything stays on your device: no account, no server, no tracking ([privacy policy](https://github.com/adnanbkz/pop_OUT/blob/main/docs/PRIVACY.md)).

## If you have 0.3.0 on Windows, please update

We promise that pop_OUT never goes online. On Windows, 0.3.0 did not keep that promise in full. Its window is drawn by WebView2, a component made by Microsoft, and 0.3.0 let it connect to Microsoft by itself:

- to ask for its settings and its updates;
- to send a report when it crashed. The report holds a copy of part of its memory, which can include what was on screen, like your task or the title of a window.

pop_OUT itself sent nothing, and none of it came to us. We found it while testing 0.4.0, with a copy of the app that starts WebView2 the way 0.3.0 does. **0.4.0 closed it, and {{VERSION}} keeps it closed:** WebView2 starts with its network closed, and its crash reports stay on your PC. Our tests now fail if that changes.

The browser extension and 0.3.0 for Linux don't use WebView2.

## Download

| Platform | File | How to install |
|---|---|---|
| **Windows 10/11** | `pop_OUT_{{VERSION}}_x64-setup.exe` (or the `.msi`) | Run it. It isn't signed yet, so Windows may stop it: choose **More info → Run anyway**. `pop_OUT_{{VERSION}}_x64_portable.exe` runs without installing. |
| **Chrome, Edge, Brave, Arc** | `pop_OUT_{{VERSION}}_extension-chrome.zip` | Unzip it. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the unzipped folder. If you already have it, see **Updating** below. |
| **Firefox** | `pop_OUT_{{VERSION}}_extension-firefox.zip` | Unzip it. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…** and pick `manifest.json`. Firefox removes it when it closes, until the signed version is in its store. |
| **Linux** (Debian, Ubuntu, Mint…) | `pop_OUT_{{VERSION}}_amd64.deb` | `sudo apt install ./pop_OUT_{{VERSION}}_amd64.deb`, then open **pop_OUT** from your app launcher. |
| **Linux** (Fedora, openSUSE…) | `pop_OUT-{{VERSION}}-1.x86_64.rpm` | `sudo dnf install ./pop_OUT-{{VERSION}}-1.x86_64.rpm` (on openSUSE, `sudo zypper install …`). |
| **Linux** (any other) | `pop_OUT_{{VERSION}}_amd64.AppImage` | `chmod +x pop_OUT_{{VERSION}}_amd64.AppImage`, then open it. Nothing is installed. |
| **Mac** with Apple silicon (M1 or later) and macOS 14 or later | `pop_OUT_{{VERSION}}_aarch64.dmg` | macOS stops it the first time: see **Opening it on a Mac** below. |

**Linux on ARM** (a Raspberry Pi with a 64-bit system, for example): take `pop_OUT_{{VERSION}}_arm64.deb`, `pop_OUT-{{VERSION}}-1.aarch64.rpm` or `pop_OUT_{{VERSION}}_aarch64.AppImage`.

Android and iOS aren't in this release. They will come through Google Play and the App Store.

## New in {{VERSION}}

Your pet can grow, there are three new ones, and we mended what we found after 0.4.0.

**In the browser, Windows, Linux and Mac**
- **Pets evolve.** Each one has three forms. The second comes with 3 days in a row and 2 hours of focus with that pet; the third, with 10 days and 10 hours. A pet never goes back a form: missing a day only delays the next one. **Pets** shows the forms to come and what is missing. The hours start to count with this version, and a pet you brought doesn't evolve.
- **Three new pets**, so now there are 123: Sack, a grey tabby cat; Kimby, a grey rabbit; and Candy, a Yorkshire terrier. They are at the top of **Pets**, with Pip.
- **Pip is the pet you start with**, and the one on the icon. If you already had another one, it stays with you.
- **A long task is read whole** instead of ending in "…", and the browser's window no longer hides its last buttons when there is a lot to say.
- **The privacy policy is one click away**, in **Settings**. It opens in your browser, and only when you click it.

**Windows, Linux and Mac**
- With the disk full, **Start** did nothing, or a session could not be closed. Now pop_OUT says that it could not save, goes on, and tries again with your next change and when you quit.
- On Windows and Linux, when you came back from another app, the first click on a button of pop_OUT could be lost.
- With the **Firm** tone, your pet could stay at the edge of the screen instead of going home, and forget where it lived.
- **Nearly, 10 min more** and **Try just 10 min** no longer change the length that pop_OUT offers you the next time.
- In the lists of a profile, Enter only adds. On something that was already there, it took it off.

**Windows**
- If you turned off pop_OUT in Task Manager, **Start with Windows** said it was on, and you could not turn it on again.
- In a profile, an address that pop_OUT never blocks, like one of your own network, now says so.
- The installers bring the licences of what pop_OUT is made with, in a `licenses` folder.

**Mac and Linux**
- If the part of the system that draws the windows crashed, pop_OUT could come back with an empty window. Now the window comes back, and your pet with it. If it crashes again and again, your pet stays inside the window.

**Firefox**
- The notifications you get when you are in another app never came. Now they do.

## New since 0.3.0 (it came with 0.4.0)

**In every app**
- **A new look, in pixels**, with six places for your pet to live in: a study, an attic, a forest, cherry trees, a bakery and a tea room.
- **120 pets** (123 now), each with a trick of its own. You can still bring your own.
- **A list for today.** Write a few tasks, start one, and at the end your pet asks if you finished. What you didn't stays on the list.
- **A diary** with your minutes by day and your days in a row. One button deletes it.
- **It asks before it tells you off.** A profile has two lists: what goes with the task and what distracts you. If you open something that is on neither, your pet waits twice as long and asks if it was for the task.
- **It knows when to stop.** Two or three reminders and no more, and you choose how it gives them.

**Windows**
- The diary also says which apps and well-known sites took you away.
- Jumping from one distraction to the next no longer starts the count again, so your pet comes when it should.
- **Start with Windows** now also works if no other app had ever used it on your PC.

**Linux**
- It is now the same app as on Windows. Before, there was only Pip, and it could only send you notifications. Now any of them can live on your desktop.
- If your desktop says which window is open, pop_OUT also knows which site you are on, and it can take you back to your work and put distractions away. There is a table of what each desktop allows below.

**Mac**
- 0.4.0 was the first version. It asks for no permission except notifications, and only when it has one to show.

## Updating

From 0.4.1, 0.4.0 or 0.3.0, the steps are the same.

- **Windows:** quit pop_OUT (right click on its icon next to the clock, **Quit pop_OUT**) and run the new installer, of the same kind as last time (`.exe` or `.msi`). The `.exe` asks what to do with the version you have: choose **Do not uninstall**. Your settings, your profiles, your pet (also one you brought) and your minutes stay.
  - It suggests uninstalling first. If you do, leave **Delete the application data** unticked, or all of that is gone, and turn **Start with Windows** on again afterwards, in **Settings**.
  - With the portable one, quit the old one before you open the new one. If not, the old one comes up again. Then you can delete the old file.
- **Chrome, Edge, Brave, Arc:** unzip the new files **into the folder you used before**, replacing the old ones, and press the reload arrow of pop_OUT in `chrome://extensions`. Your profiles, your pet and your totals stay, and it asks for no new permissions. From another folder, the browser takes it for a new extension and you start from zero.
- **Linux:** quit pop_OUT and install the new package over the old one. With the AppImage, quit pop_OUT, delete the old file and then open the new one: in that order, the start with your computer keeps working.
- **Mac:** quit pop_OUT, open the new `.dmg`, drag **pop_OUT** to **Applications** and choose **Replace**. macOS stops it again, as the first time.
- **Linux, from 0.3.0:** your language, your profiles with their apps, your times, today's minutes and a session you left half done come along.
  - If you open YouTube, Instagram or another distraction during a session, pop_OUT now minimizes that window, where the desktop lets it. If you only want to be told, choose **Just tell me** in **Settings**.
  - A session you leave half done now waits for an hour. After that it ends, and its minutes go to the diary.

## Opening it on a Mac

Apple has not checked this app, so macOS can't tell who made it and stops it the first time. These are the steps [in Apple's own guide](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac):

1. Open the `.dmg`, drag **pop_OUT** to **Applications** and open it from there. macOS says no. Close that message, without moving the app to the Trash.
2. Open **System Settings → Privacy & Security**, go down to **Security** and click **Open**, then **Open Anyway**. You can do this for about an hour after you tried to open it.
3. Enter the password of your Mac and click **OK**. From then on it opens like any other app, until you install a new version: Apple has not checked that one either, so macOS asks again.

Apple advises against it for any app it has not checked, because this is the most common way a Mac gets infected. So do it only if you trust this app and downloaded it from this page. If you would rather not, the browser extension works on any Mac and needs none of this.

Nobody has used this app by hand on a Mac yet, or followed these steps with it. A program tried it, on one of GitHub's Macs. If something fails, please [tell us](https://github.com/adnanbkz/pop_OUT/issues).

## What it can do on your Linux desktop

Not every desktop tells an app which window is open. pop_OUT hides or explains what yours doesn't allow.

| Your desktop | Notices your apps and sites | Pet on the desktop | Puts distractions away |
|---|---|---|---|
| **X11** (Xfce, Cinnamon, MATE and others) | Yes | Yes, if it can draw see-through windows | Yes, except where nothing can be minimized, like i3 |
| **GNOME or KDE on Wayland** (what Ubuntu and Fedora start with) | **No.** You start and pause the clock yourself | Yes | No |
| **Sway** | Yes | No: it speaks with notifications | No |
| **Hyprland** | Yes | Yes | No |
| **labwc, Wayfire** | Yes | Yes | Yes |

The clock stops when you step away wherever the desktop tells how long nobody has touched it, and that is most of them; where it does not, *Settings* does not show that choice and you pause it yourself. Shortcuts that work from any app are only for X11.

A program tried it on X11 and on Sway, on GitHub's computers. The rest of the table is what each desktop says it can do. Nobody has used it by hand on any of them yet, and the ARM packages have only been built and checked.

## Still beta, or missing

- On a Mac, pop_OUT sees which app you are in, but not which site: your browser counts as one app. For sites, add the browser extension.
- Blocking distractions on the network too is only for Windows.
- On Sway, the window came up empty in one of our tests. It didn't happen again, and we don't know why it did.
- Nobody who grew up with Chinese, Arabic or French has read those texts yet. Corrections are welcome.
- pop_OUT never looks for updates, because it never goes online. To update, come back to this page. Only the Windows installer may download something: WebView2, from Microsoft, if your PC doesn't have it.
- Found a bug? [Open an issue](https://github.com/adnanbkz/pop_OUT/issues).

## Check your download

`SHA256SUMS.txt` has a long number for every file here, and it changes if the file does. Download it into the same folder as your file, then:

- **Linux:** `sha256sum -c SHA256SUMS.txt --ignore-missing`
- **Mac:** `shasum -a 256 -c SHA256SUMS.txt --ignore-missing`
- **Windows (PowerShell):** `Get-FileHash .\pop_OUT_{{VERSION}}_x64-setup.exe` (use your file's name)

On Linux and on a Mac your file should say `OK`. On Windows, the number must be the one of that file in `SHA256SUMS.txt` (capital letters don't matter). If it isn't, delete the file and download it again.

Two kinds of file are not for installing: `pop_OUT_{{VERSION}}_extension-firefox-amo.zip` is for Firefox's store, and each `.AppImage.sources.txt` says where to find the source code of the libraries inside that AppImage.

## Code signing policy

The Windows files aren't signed yet. We are asking [SignPath Foundation](https://signpath.org) to do it: [who approves it, and what gets signed](https://github.com/adnanbkz/pop_OUT/blob/main/docs/CODE_SIGNING.md).
