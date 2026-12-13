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
- **dbus-rs** (desktop notifications, screen lock, single copy): MIT or Apache-2.0.
- **wayland-rs** and **wayland-protocols** (Wayland app and idle detection): MIT.
- **x11rb** (X11 app and idle detection): MIT or Apache-2.0.
- **gtk-rs** (GTK and GLib bindings): MIT.

Nearly all of them are licensed under MIT, Apache-2.0, or a choice of the two. A few use other
permissive licenses (BSD-3-Clause, ISC, Zlib, Unicode-3.0) or the file-level copyleft MPL-2.0
(cssparser, cssparser-macros, dtoa-short, option-ext and selectors, used unmodified; their source
code is on https://crates.io).

## Tauri GStreamer plugin

The .deb and .rpm also install `libgsttauriasset.so`, a GStreamer plugin that the Tauri bundler
adds to every Tauri app for playing media files. It is only active in apps that turn on Tauri's
asset protocol, and pop_OUT doesn't. It comes from https://github.com/tauri-apps/tauri-gstreamer-plugin
and may be used under the MIT License or the Apache License 2.0. pop_OUT uses it under the MIT
License:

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

The .deb and .rpm packages use the GTK 3, WebKitGTK 4.1, GLib, libsoup and D-Bus libraries
installed by your distribution, under their own licenses (mostly LGPL-2.1-or-later).

The AppImage bundles copies of those libraries from Ubuntu 22.04 so it runs on other
distributions. They are unmodified; their licenses and source code are available from Ubuntu
(https://packages.ubuntu.com) and from each project.

## Pip

The Pip artwork and the pop_OUT name are part of pop_OUT and covered by its MIT License.
