# Where the library and the old TypeScript did not agree

The Windows app had its own copy of the rules, in TypeScript, until 23 December 2026. This is kept as
history: it says what changed for that app the day it started to use the library.

The library copied that TypeScript on purpose, also where one might do it differently. These are the
exceptions. None appears in normal use: they need damaged data, very long
texts or strange words. Each was checked by running it.

Beyond the cases in this folder, both were compared with random titles, lists and sessions in eight
time zones (3.3 million answers). Number 1 was the only difference found.

## Bugs in the TypeScript

### 1. A text cut in the middle of an emoji

JavaScript counts most emoji as two. Cutting "…🎉" by length can leave half of one, which is not valid
text outside JavaScript.

- Case: `cleanRecentTasks([{ task: 'a' × 89 + '🎉', … }])` gives a task that ends in `\ud83c`. Also the
  short name of a window (`friendlyTarget`, 32) and the name of a list (`clean.ts`, 60, which is still in the
  app and was put right the same day).
- Why it matters: `storage.rs` reads `state.json` with a strict reader. With half an emoji inside, it
  takes the whole file for damaged and goes back to the copy. It is hard to reach, since the box for
  the task stops at 90, but it takes an old or edited file, and the price is high.
- The library drops the half.

### 2. Words that JavaScript gives a meaning to

Looking up `MAP[word]` with the word `constructor` or `__proto__` finds something that every object
has.

- Case: `extractBlockDomains(['constructor'])` throws an error, so a list with that word blocked cannot
  turn on the network block. A page called "constructor" has `function Object() …1` visits instead of 1.
- The library treats them as any other word.

### 3. A blocked list with something that is not a text

- Case: `buildShieldPlan` with `blockedKeywords: [5]` throws an error. `clean.ts` stops this for lists
  that come from the saved file, so it is only possible from inside.
- The library ignores what is not a text.

## Damaged data: the library is stricter

The TypeScript trusts what it is given, because `clean.ts` and `restoreSession` have looked at it
first. The library checks it every time, because each app cleans in its own way.

| What comes in | TypeScript | Library |
|---|---|---|
| A count that is missing or not a number | `NaN`, which spreads to every total, or an error | 0 |
| A piece of the bar that is not a piece, like `['nope', 5]` | kept until the next restart | dropped |
| Fields nobody knows | kept | dropped |
| No session, or a moment that is not a number | an error of the language, or `NaN` | an error that says which argument is wrong |
| Focus over more than 400 days in one step (`splitAcrossDays`) | goes through all of them | the first 400. A session never has a gap like that |

"Dropped" has a consequence: **a new field of `Session` has to be added to the library too**
(`crates/popout-core/src/types.rs`), or it is lost at the next check.

## New rules, not differences

What the library does only when the settings have a `tone` (the double wait for things on no list, the
reminder of a forgotten pause, two nudges at most with the soft tone) is in `new-cases.mjs`. Without a
`tone` it does what version 0.3 did.
