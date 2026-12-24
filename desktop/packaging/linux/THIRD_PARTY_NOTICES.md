# Third-party notices: pop_OUT for Linux

pop_OUT is free software under the MIT License. Its own license is installed next to this file
(`copyright` in the .deb, `LICENSE` in the .rpm and the AppImage). The source code is at
https://github.com/adnanbkz/pop_OUT.

## Rust libraries compiled into the program

The `pop-out-desktop` program is built from open-source Rust libraries ("crates").
**`THIRD_PARTY_LICENSES.md`, installed next to this file, lists every one of them with its license
and the full copyright, license and NOTICE files it ships.** The main ones are:

- **Tauri**, **TAO** and **WRY** (application window and web view), by the Tauri Programme within
  The Commons Conservancy: MIT or Apache-2.0 (TAO: Apache-2.0).
- **serde** (saving and sending data): MIT or Apache-2.0.
- **dbus-rs** (desktop notifications, screen lock, sleep): MIT or Apache-2.0.
- **zbus** (only one pop_OUT at a time): MIT.
- **wayland-rs** and **wayland-protocols** (Wayland app and idle detection): MIT.
- **x11rb** (X11 app and idle detection): MIT or Apache-2.0.
- **gtk-rs** (GTK and GLib bindings): MIT.
- **libappindicator-rs** (icon in the panel): MIT or Apache-2.0.

Nearly all of them are licensed under MIT, Apache-2.0, or a choice of the two. A few use other
permissive licenses (BSD-3-Clause, ISC, Zlib, Unicode-3.0) or the file-level copyleft MPL-2.0
(cssparser, cssparser-macros, dtoa-short, option-ext and selectors, used unmodified; their source
code is on https://crates.io).

## Letters

The window uses three fonts, **Jersey 10**, **Jersey 15** and **Jersey 20**, cut down to the letters
it needs. Copyright 2023 The Soft Type Project Authors (https://github.com/scfried/soft-type-jersey).
They are under the SIL Open Font License 1.1, installed next to this file as `OFL.txt`.

## Tauri's JavaScript and GStreamer plugin

The window talks to the program through **@tauri-apps/api**. The .deb and .rpm also install
`libgsttauriasset.so`, a GStreamer plugin that the Tauri bundler adds to every Tauri app for playing
media files. It is only active in apps that turn on Tauri's asset protocol, and pop_OUT doesn't. It
comes from https://github.com/tauri-apps/tauri-gstreamer-plugin. Both may be used under the MIT
License or the Apache License 2.0. pop_OUT uses them under the MIT License:

```text
MIT License

Copyright (c) 2017 - Present Tauri Apps Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## System libraries

The .deb and .rpm packages use the GTK 3, WebKitGTK 4.1, GLib, libsoup, D-Bus and Ayatana (or
libappindicator) libraries installed by your distribution, under their own licenses (mostly
LGPL-2.1-or-later).

### In the AppImage

The AppImage carries unmodified copies of those libraries, and of the ones they need, from
Ubuntu 22.04, so it runs on other distributions. Most are under the GNU Lesser General Public
License (LGPL) version 2 or 2.1 or later; the rest under their own, mostly permissive, licenses.
Inside the AppImage (run it with `--appimage-extract` to unpack it):

- `usr/share/doc/<package>/copyright` holds each library's copyright notice and license terms.
- `usr/share/common-licenses/` holds the full license texts those notices point to, among them
  `LGPL-2.1`, `LGPL-2`, `LGPL-3`, `GPL-2` and `GPL-3`.
- `usr/lib/` holds the libraries themselves. pop_OUT loads them at run time, so you can replace
  any of them with your own build: unpack the AppImage, swap the file and start `AppRun`.

**Source code.** Each GitHub release that has an AppImage also has a
`<AppImage name>.sources.txt` file next to it, at https://github.com/adnanbkz/pop_OUT/releases.
It lists the exact Ubuntu source package and version of every library in that AppImage, with a
link to its complete source code on Launchpad, Ubuntu's archive of every version it has
published. The AppImage bundler copies a few small libraries and data files (such as GTK type
libraries and settings schemas) without their `copyright` file; that list carries those notices
at its end.

The AppImage starts through the AppImage runtime (https://github.com/AppImage/type2-runtime,
MIT), which includes libfuse (LGPL-2.1), squashfuse, zstd, zlib and musl. Run the AppImage with
`--appimage-help` to see their licenses and where to get their source code.

## The pets

The pets, the places they live in, their voices and the pop_OUT name are part of pop_OUT and covered
by its MIT License.
