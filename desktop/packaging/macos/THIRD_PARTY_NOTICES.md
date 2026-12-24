# Third-party notices: pop_OUT for macOS

pop_OUT is free software under the MIT License. Its own license is next to this file, as `LICENSE`.
The source code is at https://github.com/adnanbkz/pop_OUT.

## Rust libraries compiled into the program

The program is built from open-source Rust libraries ("crates"). **`THIRD_PARTY_LICENSES.md`, next to
this file, lists every one of them with its license and the full copyright, license and NOTICE files
it ships.** The main ones are:

- **Tauri**, **TAO** and **WRY** (application window and web view), by the Tauri Programme within
  The Commons Conservancy: MIT or Apache-2.0 (TAO: Apache-2.0).
- **serde** (saving and sending data): MIT or Apache-2.0.
- **objc2** and **block2** (talking to macOS): MIT, and Zlib, Apache-2.0 or MIT for its frameworks.

Nearly all of them are licensed under MIT, Apache-2.0, or a choice of the two. A few use other
permissive licenses (BSD-3-Clause, ISC, Zlib, Unicode-3.0) or the file-level copyleft MPL-2.0
(cssparser, cssparser-macros, dtoa-short, option-ext and selectors, used unmodified; their source
code is on https://crates.io).

## Letters

The window uses three fonts, **Jersey 10**, **Jersey 15** and **Jersey 20**, cut down to the letters
it needs. Copyright 2023 The Soft Type Project Authors (https://github.com/scfried/soft-type-jersey).
They are under the SIL Open Font License 1.1, installed next to this file as `OFL.txt`.

## Tauri's JavaScript

The window talks to the program through **@tauri-apps/api**. It may be used under the MIT License or
the Apache License 2.0. pop_OUT uses it under the MIT License:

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

Everything else (AppKit, WebKit and the rest) is part of macOS and is not copied into the app.

## The pets

The pets, the places they live in, their voices and the pop_OUT name are part of pop_OUT and covered
by its MIT License.
