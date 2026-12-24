# popout-wasm

The rules of pop_OUT ([`popout-core`](../popout-core)) for the desktop app (`desktop/`, on every system) and the browser extension.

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

await initCore(await (await fetch('popout.wasm')).arrayBuffer());   // once, before anything else (about 1 ms)
const out = evaluateTick(session, settings, win, Date.now());
```

The app copies `popout.wasm` next to its own scripts, so `fetch` reads a file of the app, not the
internet. A page needs `'wasm-unsafe-eval'` in the `script-src` of its CSP, and `connect-src 'self'` for
that file. Despite the name, the first only allows WebAssembly, not `eval`. If `initCore` fails, say so on
the screen: without the rules there is no app (see `desktop/src/ui/cannot-start.ts`).

**Why a file of its own.** It could travel inside the script instead (esbuild: `loader: { '.wasm':
'binary' }`), written as text. In the Windows app that is bigger and slower:

| The Windows app's main window | All it loads | Compressed | Time to the first screen |
|---|---|---|---|
| before, with the rules in TypeScript | 234,867 bytes | 74,136 | 42 to 45 ms |
| **`popout.wasm` as a file** | **534,146** | **194,718** | **48 to 49 ms** |
| `popout.wasm` inside the script | 644,815 | 237,053 | 52 to 54 ms |

The time is the middle one of 25 and of 40 starts in Chromium, from asking for the page to the first
button. The pet's own window does not load the rules at all: the main window sends it what it shows.

The module imports nothing: it has no clock, no network and no screen. It is given the time and the
window, and gives back an answer.

Not every system tells the same about a window, so a window can say what is known of it, in `sees`:
`titles` (what is understood when it is left out), `apps` (a browser is then one app, like any other) or
`nothing` (a plain timer: no detours and no nudges). It is how one set of rules is honest on all of them.

What is not the same as with the TypeScript files:

- An answer is always a new object, never one of those passed in. Compare fields, not objects.
- Text cut through an emoji comes back with `�` in place of the half that was left.
- `cleanBrowserTitle`, `isNeutralWindow` and `friendlyTarget` take the preset, not the list of names made from it.

## Numbers

Measured on 23 December 2026 with Node 26.15, on a computer that was busy with other work. The TypeScript is
the copy of the rules that the Windows app had until that day.

| | |
|---|---|
| Size | 332,019 bytes, **131,049 compressed** (gzip). The limit was 150 KB |
| Start | 1 ms |

| Time of one `evaluateTick` | TypeScript | This |
|---|---|---|
| a session just started (10 pieces in the bar) | 13 µs | **41 µs** |
| the longest session there can be (200 pieces) | 14 µs | **110 µs** |

It is three to eight times slower than the TypeScript, and it does not matter: the app checks when the
window changes, not all the time. Even with one change every second, the worst case is 0.1 ms of each
1,000.

**Why JSON.** Of those 110 µs, 36 are JavaScript writing and reading the session, and most of the rest
is the same work on the other side. A binary format would save part of that and bring its own code
and its own mistakes, on both sides. Keeping the session inside the module would save nearly all of
it, but the apps read and change the session everywhere. Neither is worth it for a tenth of a
millisecond.

**Why three functions and no wasm-bindgen.** It would write one more file of JavaScript, need one more
tool with exactly the same version, and copy the objects in the same way. `core.ts` is short and can be read.

**Why optimised for size.** Asking for speed gives a bigger file that is not faster here (measured a few
hours earlier, when the file was 1% smaller):

| `opt-level` | Compressed | 10 pieces | 200 pieces |
|---|---|---|---|
| `z` | 118,977 | 62 µs | 171 µs |
| **`s`** | **129,051** | **41 µs** | **99 µs** |
| `2` | 170,593 | 40 µs | 103 µs |

## The same file every time

`build.mjs` fixes the options and takes the folders of the computer out of the file. The same Rust
gives the same bytes from any folder (checked). Another version of Rust can give other bytes, so after
updating it, build and save the file again. This one is from 1.100.1.
