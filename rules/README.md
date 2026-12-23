# The rules of pop_OUT, as cases

The rules (what counts as focus, when the pet speaks, how days are counted) live in one library,
[`crates/popout-core`](../crates/popout-core). Every app uses it, each in its own language. This
folder is how we know they all give the same answers: a list of questions with the answer expected.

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
| `cases/new-rules.json` | the rules added in 0.4, written by hand in `new-cases.mjs` |

All but the last are made by running the TypeScript rules of the Windows app. So "the library does the
same as before" is not an opinion: it is these files.

## Commands

From the root of the project, with Node 24 or later:

```sh
node rules/make-cases.mjs            # write the files again
node rules/make-cases.mjs --check    # are they up to date?
node rules/make-cases.mjs --show 12 34   # what walk 12 looks like after step 34

cd crates && cargo test -p popout-core   # the library against the files
node --test crates/popout-wasm/test.mjs  # the WebAssembly build against the files
```

When a check fails it names the file, the case and the first field that is different.

## When a rule changes

1. Add the case first, in `new-cases.mjs`, with the answer you want.
2. Change the rule in `crates/popout-core` until it passes.
3. If the TypeScript still has that rule, change it too and run `make-cases.mjs`. When the last app
   stops using the TypeScript, `make-cases.mjs` and `typescript.mjs` go away and the files stay.

## The format

Each file has `about`, `zones` (the clock changes of each time zone it uses), `shared` (values used by
many cases) and then `groups`, `looks` or `walks`.

A **group** is a list of calls made in order: `{ "fn": "pauseSession", "args": [...], "want": ... }`.

- `{ "$": "s" }` is the shared value `s`; `{ "$": "s", "with": { "status": "idle" } }` is a copy with that changed.
- `keep: { "s": "" }` saves the answer as `s` for the next calls; `{ "s": "session" }` saves one field of it.
- `want` is the whole answer. `has` is only the fields that matter; `null` there means "not present".
- `digest` stands for a long answer: a short code calculated from it. A walk has one for every step,
  so that the first wrong step is known without saving 40,000 sessions.

`run-cases.mjs` reads all this in JavaScript and `crates/popout-core/tests/golden.rs` in Rust.
