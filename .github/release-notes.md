**pop_OUT {{VERSION}} is a public beta.** Tell pop_OUT what you're working on. When you drift off, your pet pops out to bring you back. Everything runs on your device: no account, no server, no tracking ([privacy policy](https://github.com/adnanbkz/pop_OUT/blob/main/docs/PRIVACY.md)).

## Download

| Platform | File | How to install |
|---|---|---|
| **Windows 10/11** | `pop_OUT_{{VERSION}}_x64-setup.exe` (or the `.msi`) | Run it. These builds aren't code-signed yet, so Windows SmartScreen may warn you: choose **More info → Run anyway**. `…_x64_portable.exe` runs without installing. |
| **Linux** (Debian, Ubuntu and derivatives) | `pop_OUT_{{VERSION}}_amd64.deb` or `…_arm64.deb` | `sudo apt install ./pop_OUT_{{VERSION}}_amd64.deb`, then open **pop_OUT** from your app launcher. |
| **Chrome, Edge, Brave, Arc** | `pop_OUT_{{VERSION}}_extension-chrome.zip` | Unzip it. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the unzipped folder. |
| **Firefox** | `pop_OUT_{{VERSION}}_extension-firefox.zip` | Unzip it. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…** and pick `manifest.json`. Firefox removes temporary add-ons when it closes; the signed version will come through Firefox Add-ons. |

`pop_OUT_{{VERSION}}_extension-firefox-amo.zip` is the package for the Firefox Add-ons store. `SHA256SUMS.txt` lists each file's checksum.

Android and iOS are coming later through Google Play and the App Store.

## Known limits

- The Windows installers aren't code-signed, so SmartScreen warns on first run.
- Linux detects your active app automatically on X11 and on wlroots compositors such as Sway. On GNOME Wayland and KDE Plasma Wayland the timer is manual.
- Found a bug? [Open an issue](https://github.com/adnanbkz/pop_OUT/issues).
