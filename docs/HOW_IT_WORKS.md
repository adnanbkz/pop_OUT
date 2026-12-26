# How pop_OUT works (plain language)

A tour for anyone who wants to understand pop_OUT or change it. First the whole, then the browser
extension in detail, because it is the smallest complete app.

## The idea in five lines

1. You write what you are going to do and for how long.
2. The clock moves only while you are where that task happens.
3. If you go somewhere else, the clock stops. After a grace time the pet asks about it.
4. You answer: go back, five more minutes, or "it's for the task", and then it lets you be.
5. At the end it asks if you finished. If not, the task stays on your list.

## The pieces

```
crates/popout-core   the rules, in Rust: what counts, when the pet speaks, tasks, diary
crates/popout-wasm   the same rules, packed so that a web page can call them
crates/popout-pets   draws every pet, place and icon with code
rules/               questions about the rules with their answers; every app has to pass them
pets/                the recipe of each pet, the drawings that come out, what the pets say, and when they evolve
design/              the look they share: colours, pixel fonts, the app icon
desktop/             the desktop app
android/  ios/       the phone apps
extension/           the browser extension
site/  demo/         the website and the demo
```

The rules are plain functions. They read no clock, no file and no network: the app tells them the time and
what is on the screen, and gets back the new state and what the pet should do. So a whole afternoon of work
can be tested in a moment, and the same input always gives the same answer.

The desktop app runs the Rust rules as they are. The extension and the Android app have their own copy of the
rules they need, in their own language, and the questions in [`rules/`](../rules/README.md) check that they
answer the same.

## Why it uses almost nothing

Most trackers check what you are doing every second. pop_OUT waits to be told:

- **Desktop:** the system says when another window comes to the front, when you come back, when the computer sleeps.
  A Mac tells when you move the mouse again, but not when you touch the keyboard: there the app looks every half minute,
  only while you are away in a session.
- **Browser:** the browser wakes the extension when you change tab or page, and at the moment something is due.
- **Android** gives no such notice, so there the app does look, every few seconds, only during a session and only with the screen on.

A pet that nobody can see does not move: not in a hidden window, nor with animations turned off in the system.

## The extension

```
extension/src/
  background.ts      the part that is always there, asleep most of the time
  overlay.ts         draws the pet on a web page when it has something to say
  popup/             the small window of the toolbar: the pet at home, the task, the diary
  options/           the Settings tab: pets, profiles, diary, settings
  ui/                what those two windows share
  shared/
    engine.ts        the rules of the clock: status, focus time, reminders, alarms
    match.ts         "does this address go with the task?"
    presets.ts       the profiles it starts with, and their two lists
    today.ts         the tasks of the day
    stats.ts         a few numbers per day, kept 14 days
    diary.ts         the week, and the days in a row
    brain.ts         what the pet says and does when something happens
    message.ts       turns that into a bubble: words, buttons and what each one does
    storage.ts       reading and saving, on this device only
    clean.ts         reads what was saved whatever its state, from older versions too
    i18n/            the words in five languages
```

### What wakes it

- you switch tabs, or the address of a tab changes,
- the browser window comes to the front or leaves it,
- you go idle or come back,
- you save Settings, or press a shortcut,
- one of four alarms, each set only when it is needed: the next minute, quarter or goal while you focus; the next
  reminder while you are on a site that does not go with the task; the end of a break; and one question 15 minutes
  into a pause without an end.

Each time it does the same small job (`evaluateNow` in `background.ts`):

1. If you were focused since last time, that time is added. An alarm is always due within about a minute while you focus, so if far more has passed the computer was asleep, and only the time until that alarm counts.
2. It looks at the active tab and decides the status.
3. If you just drifted, it sets the reminder for after the grace time. Going from one such site to another does not start the count again. Twenty seconds of work, going idle or a pause cancel it; a shorter visit to the work does not.
4. It checks the quarters and the goal, and sets the next alarm.
5. If anything changed, it saves and updates the badge. Then the browser puts it back to sleep.

The clock you see moving in the toolbar window is worked out by that window, only while it is open.

### Statuses

| Status | When | Clock |
|---|---|---|
| `focus` | the page goes with the task (or you are outside the browser and the profile counts that) | runs |
| `distracted` | a page that is on the "distracts me" list, or on neither list | stops, and the pet will come |
| `neutral` | a new tab, browser settings, a local file the profile does not name, or the browser behind another window | stops, and nobody says anything |
| `idle` | no keyboard or mouse for the minutes you chose, or for half the session if that is less (never under one minute) | stops |
| `paused` | you paused, or you are on a break | stops |

On a page of neither list the pet waits twice as long, and the first time it asks instead of telling. If you have
also been to something that distracts you since you left the task, it waits the short time and tells (with the
gentle tone it always asks). "Count when the browser is in the background" exists because a browser cannot see
other programs: with the Code and Work profiles you are probably in one of them.

### The two lists

A site covers what is inside it (`github.com` also means `gist.github.com`; `*.google.com` is the same as
`google.com`). Add a path to be more exact (`docs.google.com/document`), a port to mean only that port
(`localhost:3000`), or a folder to count local files in it (`file:///Users/me/Notes`). When both lists name the
page, the more exact one wins. Settings warns about lines that can never match.

From the pet's bubble you can let a site in for this session only, or put it on the list for good. In Firefox the
second one is only in the toolbar window, because Firefox cannot tell whether a page is covering the bubble.

### Incognito and private windows

Extensions can't see incognito (Chrome) or private (Firefox) windows unless you allow it:
Chrome → Extensions → pop_OUT → Details → **Allow in Incognito**; Firefox → Add-ons → pop_OUT → **Run in Private Windows** → Allow.
Until then, time in such a window looks like time outside the browser. pop_OUT shows this tip while access is off.

### What the pet says

`shared/brain.ts` is a small set of rules, no AI model, so it is instant and works offline:

- the first reminder of a detour is friendly; the next ones are firmer. **Gentle** stops after two and never scolds; **Normal** after three,
- a site you have opened three times or more in the session is called by its name,
- after 50 minutes of focus, the first slip gets a "shall we rest?" instead of a reminder,
- coming back gets a happy welcome, each quarter a small party, the goal a big one.

The words are in `pets/voices`, one file per language, in six ways of talking. They take turns, so the pet does not repeat itself.

### How a pet evolves

In the extension and the desktop app each of our 120 pets has three forms. The next one asks for two things at once: days in a
row (the diary's, which forgive one missed day a week) and focus time with that pet.

| Form | Days in a row | Focus with that pet |
| ---- | ------------- | ------------------- |
| 2    | 3             | 2 h                 |
| 3    | 10            | 10 h                |

The numbers are in `STEPS`, in `pets/growth.ts`. It is only looked at when a session ends, so nothing runs in the background.
If you change pet halfway, each one keeps the minutes it was there.
A form is never lost: missing a day is no reason to punish anybody.

### Drawing the pet on a page

When there is something to say, the background puts `overlay.js` into the tab and sends it the words, the buttons
and the pet. It draws inside a *closed Shadow DOM*: the page's styles can't change it and the page can't read it.
Words are added as plain text, never as HTML, and it removes itself when it closes. Where nothing can be drawn
(new tab, browser pages, extension stores), a system notification says it.

While a page has a player in full screen, the browser gives every click to that player, so the bubble goes inside it
and comes out when full screen ends. A bare video, a picture or a page inside the page can't hold it: there the pet
only says its words, and its buttons appear when you leave full screen.

A page could try to get one of those presses for something else: cover the bubble, empty it of words or make it too
small to see. So the bubble always keeps its size; its colours have names that change every time, and a page can't say
what they mean without knowing them; if a page touches its letters, it writes with the system's; and in Chrome and Edge
a press only counts when the bubble has been whole and in sight for half a second.

The picture travels inside the message, so the extension opens no files to web pages and a site can't tell that it
is there. The pet is drawn on a canvas, which also works on pages that forbid pictures. For screen readers a
reminder is an alert dialog and the rest a polite status; Alt+Shift+J (Control+Shift+J on a Mac) moves to its
buttons and Esc closes it.

## Privacy

[PRIVACY.md](PRIVACY.md) lists everything each app reads, keeps and deletes, and why it asks for each permission.
Only two things talk to the network, both in the extension and only for who asks for them: the leaderboard with friends
and the account. They go through one door, `shared/server.ts`. The tests of the extension, the desktop app and the Android app look for anything else, so adding some by mistake makes
them fail.

## The leaderboard with friends

A group of friends sees who focused the most this week, from Monday. It lives in `shared/board.ts` (what is sent),
`options/friends.ts` (the page) and [`supabase/`](../supabase/README.md) (the database).

- **Nobody has an account.** The extension makes a long random secret and keeps it. It works like the ticket of a
  cloakroom: whoever has it is that person. The server keeps only a fingerprint of the ticket.
- **Whole days are sent, not what to add.** "Today I have 45 minutes", instead of "add 20". So a message that gets lost
  or arrives twice does no harm: the next one puts it right. That is why there is no list of things to send later.
- **Nobody asks for news all the time.** Minutes go when a session ends, and the leaderboard is read when it is opened.
- **It can be cheated.** The minutes are counted in each person's browser, so somebody who knows how could send others.
  Between friends that is a fair price for not watching anyone. No day can have more than 24 hours.

## The account that keeps your progress

Optional: without it nothing changes. It lives in `shared/account.ts` (signing in, and when to save), `shared/progress.ts`
(the sums), `options/account.ts` (the page) and [`supabase/`](../supabase/README.md) (the database).

- **There is no password.** You write your e-mail, a code arrives and you copy it. A password can be forgotten, guessed or
  stolen from us; a code that lasts an hour can't. Supabase makes the codes and the sessions: that is not something to
  invent at home.
- **Each browser has its own drawer.** Imagine two purses, one at home and one at school. Each browser only writes what
  is in its purse, and what you see is the sum of both. So a message that arrives twice adds nothing, and two browsers
  can't step on each other. To know what is in its own purse, a browser takes away from what it shows what came from
  the others (`takeAway`).
- **Deleting the diary empties all the drawers.** When another browser finds that its drawer is gone, it deletes the
  minutes it had already sent, and keeps the ones done since.
- **Only the background talks to the server,** one thing at a time, and the clock of the session never waits for it.
- **What is saved is only numbers.** Tasks and profiles are words that somebody wrote, and can say a lot about them. The
  progress doesn't need them, so they stay in the browser.
