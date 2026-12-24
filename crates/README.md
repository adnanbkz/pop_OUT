# The Rust part of pop_OUT

| Library | What it does | Who uses it today |
|---|---|---|
| `popout-core` | The rules: what counts as focus, when the pet speaks, tasks of the day, diary, what may be blocked. No clock, files, network or threads of its own | the desktop app |
| `popout-wasm` | Packs `popout-core` as one file (`popout.wasm`) that a page can call, and `core.ts`, the typed door to it | the desktop app's window |
| `popout-pets` | Draws every pet, place and icon from the recipes in `../pets/recipes`. `petgen` writes the pictures and checks that nobody changed one by hand | everybody, through the pictures in `../pets/atlas` |
| `popout-ffi` | The same rules for Kotlin and Swift, made with UniFFI | **nobody yet** |

`popout-ffi` is ready but not in the phone apps: Android has its own rules in Kotlin, which pass the same cases
([`rules/`](../rules/README.md)), and changing them for this library would add a native file per type of phone
without changing anything you can see. It is here so that a new app, or iOS, can start from the shared rules.

## Working on it

```bash
cd crates
cargo test
cargo clippy --all-targets -- -D warnings
node popout-wasm/build.mjs           # writes popout.wasm again after a change in popout-core
node popout-wasm/test.mjs            # asks it every shared case
node popout-ffi/build.mjs --check    # the Kotlin and Swift files are the ones this code gives
node ../rules/make-cases.mjs --check
```

A rule changes in `popout-core`, with a question for it in `rules/`. Then the apps with their own copy
(the extension and Android) fail their tests until they agree, if it is one of the rules they share.
