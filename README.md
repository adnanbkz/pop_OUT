# pop_OUT

**A little pet that keeps you company while you work, and comes to get you when you wander off.**

You write down what you are going to do and press **Start**. The clock only moves while you are on the apps and
websites that go with your task. If you drift to something else, it stops, and your pet pops out and asks you to come back.

![pop_OUT ready to start a task: the pet in its room, the list for today, the minutes and the Start button](docs/images/app-today.png)

- **It's free, and it stays on your device.** No account, no ads, no tracking. pop_OUT never goes online ([privacy policy](docs/PRIVACY.md)).
- **It works in your browser or on your whole computer:** Chrome, Edge, Brave, Arc, Firefox, Windows, Linux and Mac.
- **It speaks** English, Spanish, French, Chinese and Arabic.

pop_OUT is a public beta. Want to see it first? [Try the demo in your browser](https://popout-red.vercel.app/demo/), with nothing to install.

**On this page:** [Which one do I need?](#which-one-do-i-need) · [Install](#install) · [Your first session](#your-first-session) · [When your pet pops out](#when-your-pet-pops-out) · [Make it yours](#make-it-yours) · [Update or uninstall](#update-or-uninstall) · [Questions](#questions)

## Which one do I need?

| If you… | Install |
|---|---|
| work mostly in the browser | the **browser extension**. It knows which website you are on. |
| also use other programs (Word, Photoshop, a code editor…) | the **desktop app**. On Windows, and on some Linux desktops, it knows both your apps and your websites. |
| have a Mac | the **desktop app** for your apps, the **browser extension** for your websites, or both. The Mac app sees a browser as one single app. |
| want it on your phone | wait a little: the **Android and iPhone** apps aren't out yet. |

The extension and the desktop app don't talk to each other: each has its own tasks, profiles and diary.

## Install

Every file is on the **[download page](https://github.com/adnanbkz/pop_OUT/releases/latest)**, under **Assets**. Where you see
`…` in a name below, the file has the version number.

pop_OUT isn't in the app stores yet, so your browser or your computer may warn you, and there are a few more steps than usual.

### Chrome, Edge, Brave or Arc

1. Download `pop_OUT_…_extension-chrome.zip` and unzip it. Keep the folder somewhere it can stay: if you delete it, the extension stops working.
2. Open `chrome://extensions` (in Edge, `edge://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the unzipped folder.
5. Click the puzzle piece in the toolbar and pin **pop_OUT**.

### Firefox

1. Download `pop_OUT_…_extension-firefox.zip` (not the one that ends in `firefox-amo`) and unzip it.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and choose the file `manifest.json` in the unzipped folder.
4. The first time you press **Start**, Firefox asks for access to websites. Choose **Allow**, so that your pet can appear on the pages.

Firefox removes it each time it closes, and you have to load it again. That will end when pop_OUT is in the Firefox store.

### Windows 10 or 11

1. Download `pop_OUT_…_x64-setup.exe` and open it.
2. If Windows shows a blue warning, choose **More info → Run anyway**. It appears because the app isn't signed yet.

There is also an `.msi` installer, and a `portable.exe` that runs without installing.

### Mac

You need a Mac with Apple silicon (M1 or later) and macOS 14 or later. On any other Mac, use the browser extension.

1. Download `pop_OUT_…_aarch64.dmg`, open it and drag **pop_OUT** to **Applications**.
2. macOS stops it the first time, because Apple has not checked the app. Read [how to open it, and what Apple advises](desktop/README.md#on-a-mac) before you decide.

This is the first version for Mac. It has been tested by programs, but nobody has used it by hand yet.

### Linux

| Your system | File | How to install it |
|---|---|---|
| Debian, Ubuntu, Mint | `pop_OUT_…_amd64.deb` | `sudo apt install ./pop_OUT_…_amd64.deb` |
| Fedora | `pop_OUT-…-1.x86_64.rpm` | `sudo dnf install ./pop_OUT-…-1.x86_64.rpm` |
| openSUSE | `pop_OUT-…-1.x86_64.rpm` | `sudo zypper install ./pop_OUT-…-1.x86_64.rpm` |
| Any other | `pop_OUT_…_amd64.AppImage` | `chmod +x pop_OUT_…_amd64.AppImage`, then open it |

On an ARM computer, such as a Raspberry Pi with a 64-bit system, take the file with `arm64` or `aarch64` in its name.

> [!IMPORTANT]
> **With GNOME or KDE on Wayland, which is what Ubuntu and Fedora start with, pop_OUT can't see which app you are using.** There it is
> a timer that you pause yourself, and your pet can't tell when you wander off. The browser extension does work there.
> See [what works on each desktop](desktop/README.md#what-works-on-each-system).

## Your first session

1. **Open pop_OUT.** In the browser, click its icon in the toolbar.
2. **Write what you are going to do.** One small thing is best: "Write the history essay".
3. **Choose the minutes and a profile.** A profile says what goes with the task and what distracts you. **Work**, **Study** and **Code** are ready to use.
4. **Press Start** and get to work.
5. **When the time is up**, your pet asks if you finished. Answer **Yes, done**, **Nearly, 10 min more** or **No, later**. What you don't finish stays on your list.

You can press **Pause**, take a **5 min break** or stop early with **I'm stopping** whenever you like. The clock also stops
by itself when you leave the computer: after 5 minutes without touching it, or sooner in a short session.

Not ready to start something? Write it and press **+** to keep it on the list for today.

<img src="docs/images/extension-popup.png" width="300" alt="The browser extension: the pet, the list for today, the minutes, the profile and the Start button">

In the browser, the icon shows the minutes left, and its colour says how it is going:

| Colour | What it means |
|---|---|
| Green | You are on your task. The clock is moving. |
| Red | You are on something else. The clock is stopped. |
| Grey | The clock is waiting: you are away, or on a new tab. |
| Yellow | You paused it. |

## When your pet pops out

**In the browser,** your pet comes after 30 seconds on a website that distracts you. On a website that is on neither of your lists
it waits twice as long, because it may be for the task. It never closes anything.

**In the desktop app,** a window that is in **Distracts me** is put away at once (minimized, or hidden on a Mac) and you go back to
your work, where your system allows it. For anything else that isn't on your lists, your pet comes and asks. If you would rather
only be told, choose **Settings → What happens to distractions → Just tell me**.

<img src="docs/images/pet-reminder.png" width="480" alt="The pet on a web page, asking you to come back, with its buttons: I'm on it, Give me 5 min, It's for the task, Always goes with Work">

| Button | What it does |
|---|---|
| **Take me back** | Takes you to where you were working. In the browser, if it doesn't know where that was, it says **I'm on it** and only closes. |
| **Give me 5 min** | Leaves you alone for five minutes. The clock waits too. |
| **It's for the task** | Counts that app or website as work, for this session. |
| **Always goes with "Work"** | Adds it to your profile, so it never asks about it again. |

It reminds you two or three times and then lets you be.

## Make it yours

**Profiles: the most useful thing to set up.** Each one has two lists, **Goes with the task** and **Distracts me**. Add the apps and
websites you use, or make a new profile for each kind of task.

![A profile with its two lists: what goes with the task and what distracts you](docs/images/app-profiles.png)

**Pets.** There are 120 to choose from. With **Bring yours** you can also add your own: pop_OUT writes a request that you give to
any image AI, and you bring back the picture.

![The page of the pets, with Mofle, the peach hamster you start with](docs/images/app-pets.png)

**Diary.** Your minutes by day and your days in a row. **Delete my diary** erases it.

**Settings.** The ones people look for most:

- **Where your pet lives:** six places, each with its own colours.
- **How it reminds you:** **Gentle** or **Normal**, and on the desktop also **Firm**, which comes to the middle of the screen. You can also change how long it waits.
- **What happens to distractions** (desktop app): put the window away, which is how it starts, or only tell you. On Windows it can also [block websites on the network](desktop/README.md#network-block-what-it-changes-and-how-to-undo-it).
- **Language.**

<details>
<summary><b>Keyboard shortcuts</b></summary>

In the browser:

| What it does | Windows, Linux | Mac |
|---|---|---|
| Open pop_OUT | Alt+Shift+O | Control+Shift+O |
| Pause or carry on | Alt+Shift+K | Control+Shift+K |
| Go to your pet's buttons | Alt+Shift+J | Control+Shift+J |
| Close your pet's bubble | Esc | Esc |

If one doesn't work, another extension may be using it. **Settings** shows which ones are not set.

In the desktop app they are off until you choose them, in **Settings → Shortcuts**.

</details>

## Update or uninstall

pop_OUT never goes online, so it can't tell you when there is a new version. Look at the [download page](https://github.com/adnanbkz/pop_OUT/releases/latest) from time to time.

**To update**

- **Chrome, Edge, Brave, Arc:** unzip the new files into **the same folder** as before, replacing the old ones. Then press the reload arrow of pop_OUT in `chrome://extensions`. From another folder, you would start from zero.
- **Windows, Mac, Linux:** quit pop_OUT and install the new version over the old one. Your tasks and settings stay. If the Windows installer asks, choose **Do not uninstall**.

**To uninstall,** remove it like any other app or extension. The browser deletes everything it saved. On a computer, the folder with your data can
stay: [how to delete it](docs/PRIVACY.md#deleting-your-data).

## Questions

**Can it see what I do?**
It looks at which app or website is in front, only on your device, to know if it goes with your task. It doesn't read the page or what you
type, and it sends nothing anywhere. [Exactly what each app reads and keeps](docs/PRIVACY.md).

**The clock isn't moving.**
You are probably on something that isn't in **Goes with the task**. Add it in **Profiles**. A new tab also stops the clock.

**My pet doesn't appear on a page.**
Browsers don't let extensions draw on some pages, such as their own settings or their store. There you get a notification instead (in Firefox, only from version 0.4.1). In Firefox,
also check that you chose **Allow** when it asked for access to websites.

**It doesn't notice private windows.**
Extensions can't see them unless you allow it. In Chrome: **Extensions → pop_OUT → Details → Allow in Incognito**.

**I closed the window and it is still running.**
The desktop app stays next to the clock, so that the session goes on. To quit, open the menu of its icon and choose **Quit pop_OUT**. You can change this in **Settings**.

**Something is wrong, or I have an idea.**
[Tell us here](https://github.com/adnanbkz/pop_OUT/issues), and say which system or browser you use and what you were doing.

## For developers

pop_OUT is open source, and changes are welcome.

- [Building and testing it](docs/DEVELOPMENT.md), and what is in each folder.
- [How it works](docs/HOW_IT_WORKS.md), in plain language.
- [The format of the pets](docs/PET_FORMAT.md).
- More about each app: [desktop](desktop/README.md), [Android](android/README.md) and [iOS](ios/README.md). The last two are still being made.

## Code signing policy

The Windows packages aren't signed yet: we are asking [SignPath Foundation](https://signpath.org) to sign them. From the first signed version: free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

- Committers, reviewers and approvers: [adnanbkz](https://github.com/adnanbkz).
- Privacy: this program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. See the [privacy policy](docs/PRIVACY.md).

What gets signed, and how: [docs/CODE_SIGNING.md](docs/CODE_SIGNING.md).

## License

[MIT](LICENSE)
