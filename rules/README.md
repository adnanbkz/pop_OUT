# The rules of pop_OUT, as cases

The rules (what counts as focus, when the pet speaks, how days are counted) live in one library,
[`crates/popout-core`](../crates/popout-core). The desktop app runs it as it is. The browser extension and
the Android app still have their own copy, in their own language, of the rules they need. This folder is
how we know they all give the same answers: a list of questions with the answer expected.

| Who | Which questions it answers |
|---|---|
| `crates/popout-core` | all of them |
| `extension/tests/shared-cases.test.ts` | tasks of the day, days and time zones, the diary |
| `android/…/SharedCasesTest.kt` | tasks of the day, the diary, the story of a session |

Not shared: the extension's rules for websites and Android's for apps, because each sees something different.

| File | What it asks |
|---|---|
| `cases/looks.json` | which window is focus, a detour or neither, and what it is called |
| `cases/sessions.json` | single steps of a session: pause, resume, save, restore, next deadline |
| `cases/walks.json` | 200 whole sessions of 200 random steps: window changes, idle time, the computer asleep, breaks, midnight, clock changes |
| `cases/calendar.json` | days, midnight and clock changes in several time zones |
| `cases/statistics.json` | minutes per day, the week, days in a row |
| `cases/lists.json` | names of apps and sites, and teaching a list |
| `cases/tasks.json` | the tasks of the day |
| `cases/bubbles.json` | which bubble is shown, held or dropped, recent tasks and the bar at the end |
| `cases/shield.json` | what the Focus Shield would block |
| `cases/windows-tests.json` | what the tests of the Windows app asked when it had its own copy of the rules, test by test |
| `cases/new-rules.json` | the rules added in 0.4, written by hand in `new-cases.mjs` |

The answers of all but the last came first from the TypeScript rules of the Windows app. So "the library
does the same as before" is not an opinion: it is these files. That TypeScript is gone, and the files
are now the agreement between the apps.

`make-cases.mjs` still makes the questions, and now the library answers them. That is good for adding
questions and useless as proof: a mistake in the library would be written down as the right answer. What
protects us is git. **A line of `cases/` that changes is a rule that changed**, and somebody has to
have wanted it. To make that easy to see, the script leaves alone a file that says the same, and keeps
the order of the fields in the others.

## Commands

From the root of the project, with Node 24 or later:

```sh
node rules/make-cases.mjs            # write the files again
node rules/make-cases.mjs --check    # does the library still give those answers? Writes nothing
node rules/make-cases.mjs --show 12 34   # what walk 12 looks like after step 34

node --test crates/popout-wasm/test.mjs  # the WebAssembly build against the files
cd crates && cargo test -p popout-core   # the library against the files
```

When a check fails it names the file, the case and the first field that is different.

## When a rule changes

1. Add the case first, in `new-cases.mjs`, with the answer you want.
2. Change the rule in `crates/popout-core` until it passes.
3. Build `popout.wasm` (`node crates/popout-wasm/build.mjs`): `make-cases.mjs` asks that file.
4. Run `make-cases.mjs --check`. If it names a file, run it without `--check` and read the `git diff` of
   `cases/`: every line there must be something you meant to change.

## The format

Each file has `about`, `zones` (the clock changes of each time zone it uses), `shared` (values used by
many cases) and then `groups`, `looks` or `walks`.

A **group** is a list of calls made in order: `{ "fn": "pauseSession", "args": [...], "want": ... }`.

- `{ "$": "s" }` is the shared value `s`; `{ "$": "s", "with": { "status": "idle" } }` is a copy with that changed.
- `keep: { "s": "" }` saves the answer as `s` for the next calls; `{ "s": "session" }` saves one field of it.
- `want` is the whole answer. `has` is only the fields that matter; `null` there means "not present".
- `digest` stands for a long answer: a short code calculated from it. A walk has one for every step,
  so that the first wrong step is known without saving 40,000 sessions.

`run-cases.mjs` reads all this in JavaScript and `crates/popout-core/tests/golden.rs` in Rust. `library.mjs`
calls the rules by name and `zones.mjs` changes the time zone.

In `windows-tests.json` a group is called like the test it comes from (`match: a site page titled…`), and its
questions are only there: they were recorded once, not made by the script. Nobody has to add to it.
