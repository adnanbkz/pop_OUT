# popout-wasm

The rules of pop_OUT ([`popout-core`](../popout-core)) for the Windows app and the browser extension.

| File | What it is |
|---|---|
| `src/lib.rs` | the door: takes a question as JSON, gives the answer as JSON |
| `popout.wasm` | the result, ready to use. It is saved here so that building an app needs no Rust |
| `core.ts` | what the apps import: every rule with the name and types it had in TypeScript |
| `build.mjs` | builds `popout.wasm` again |
| `test.mjs` | all the shared cases of [`rules/`](../../rules), and what `core.ts` adds |
| `measure.mjs` | size and speed |

```sh
rustup target add wasm32-unknown-unknown   # once
node crates/popout-wasm/build.mjs          # build
node crates/popout-wasm/build.mjs --check  # is the saved file the one this code gives?
node --test crates/popout-wasm/test.mjs    # test (Node 24 or later)
node crates/popout-wasm/measure.mjs        # the numbers below
```

## Using it

```ts
import { evaluateTick, initCore } from '../../../crates/popout-wasm/core.ts';
import wasm from '../../../crates/popout-wasm/popout.wasm'; // esbuild: loader { '.wasm': 'binary' }

await initCore(wasm);   // once, before anything else (about 1 ms)
const out = evaluateTick(session, settings, win, Date.now());
```

With the `binary` loader the file travels inside the app's own script, so nothing is loaded from
anywhere. A page needs `'wasm-unsafe-eval'` in the `script-src` of its CSP; despite the name, it only
allows WebAssembly, not `eval`.

The module imports nothing: it has no clock, no network and no screen. It is given the time and the
window, and gives back an answer.

What is not the same as with the TypeScript files:

- An answer is always a new object, never one of those passed in. Compare fields, not objects.
- Text cut through an emoji comes back with `�` in place of the half that was left.
- `cleanBrowserTitle`, `isNeutralWindow` and `friendlyTarget` take the preset, not the list of names made from it.

## Numbers

Measured on 23 December 2026 with Node 26.15, on a computer that was busy with other work.

| | |
|---|---|
| Size | 327,043 bytes, **129,051 compressed** (gzip). The limit was 150 KB |
| Start | 0.9 ms |

| Time of one `evaluateTick` | TypeScript | This |
|---|---|---|
| a session just started (10 pieces in the bar) | 13 µs | **41 µs** |
| the longest session there can be (200 pieces) | 14 µs | **99 µs** |

It is three to seven times slower than the TypeScript, and it does not matter: the app checks when the
window changes, not all the time. Even with one change every second, the worst case is 0.1 ms of each
1,000.

**Why JSON.** Of those 99 µs, 33 are JavaScript writing and reading the session, and most of the rest
is the same work on the other side. A binary format would save part of that and bring its own code
and its own mistakes, on both sides. Keeping the session inside the module would save nearly all of
it, but the apps read and change the session everywhere. Neither is worth it for a tenth of a
millisecond.

**Why three functions and no wasm-bindgen.** It would write one more file of JavaScript, need one more
tool with exactly the same version, and copy the objects in the same way. `core.ts` is short and can be read.

**Why optimised for size.** Asking for speed gives a bigger file that is not faster here:

| `opt-level` | Compressed | 10 pieces | 200 pieces |
|---|---|---|---|
| `z` | 118,977 | 62 µs | 171 µs |
| **`s`** | **129,051** | **41 µs** | **99 µs** |
| `2` | 170,593 | 40 µs | 103 µs |

## The same file every time

`build.mjs` fixes the options and takes the folders of the computer out of the file. The same Rust
gives the same bytes from any folder (checked). Another version of Rust can give other bytes, so after
updating it, build and save the file again. This one is from 1.100.1.
