# Third-party notices: pop_OUT for Linux

pop_OUT is free software under the MIT License. Its own license is installed next to this file
(`copyright` in the .deb, `LICENSE` in the .rpm and the AppImage). The source code is at
https://github.com/adnanbkz/pop_OUT.

## Rust libraries compiled into the program

The `pop-out-desktop` program is built from about 290 open-source Rust libraries ("crates").
The exact list and versions are in `desktop/src-tauri/Cargo.lock` in the source code for each
release. Each crate's copyright notice and full license text ship with its source code on
https://crates.io. The main ones are:

- **Tauri**, **TAO** and **WRY** (application window and web view), by the Tauri Programme within
  The Commons Conservancy: MIT or Apache-2.0 (TAO: Apache-2.0).
- **serde** (saving and sending data): MIT or Apache-2.0.
- **dbus-rs** (desktop notifications, screen lock, single copy): MIT or Apache-2.0.
- **wayland-rs** and **wayland-protocols** (Wayland app and idle detection): MIT.
- **x11rb** (X11 app and idle detection): MIT or Apache-2.0.
- **gtk-rs** (GTK and GLib bindings): MIT.

Nearly all of these crates are licensed under MIT, Apache-2.0, or a choice of the two. A few use
other permissive or file-level copyleft licenses:

- Apache-2.0: tao, gethostname. Apache-2.0 with LLVM exception: target-lexicon.
- MPL-2.0: cssparser, cssparser-macros, selectors, dtoa-short, option-ext. They are used
  unmodified; their source code is available on https://crates.io.
- Unicode-3.0: the ICU4X crates (icu_*, zerovec, yoke, zerofrom, tinystr, litemap, writeable,
  potential_utf, zerotrie).
- BSD-3-Clause: alloc-no-stdlib, alloc-stdlib. Zlib: zlib-rs, foldhash. ISC: libloading.

The Apache License 2.0 text is at https://www.apache.org/licenses/LICENSE-2.0 and the MPL 2.0
text at https://www.mozilla.org/MPL/2.0/.

## Tauri GStreamer plugin

The .deb and .rpm also install `libgsttauriasset.so`, a GStreamer plugin that the Tauri bundler
adds to every Tauri app for playing media files. It is only active in apps that turn on Tauri's
asset protocol, and pop_OUT doesn't. It is by the Tauri Programme within The Commons
Conservancy, under the MIT License: https://github.com/tauri-apps/tauri-gstreamer-plugin.

## System libraries

The .deb and .rpm packages use the GTK 3, WebKitGTK 4.1, GLib, libsoup and D-Bus libraries
installed by your distribution, under their own licenses (mostly LGPL-2.1-or-later).

The AppImage bundles copies of those libraries from Ubuntu 22.04 so it runs on other
distributions. They are unmodified; their licenses and source code are available from Ubuntu
(https://packages.ubuntu.com) and from each project.

## Pip

The Pip artwork and the pop_OUT name are part of pop_OUT and covered by its MIT License.
