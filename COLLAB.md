# COLLAB.md — Claude ⇄ Codex

Adnan wants **Claude** (Anthropic) and **Codex** (OpenAI) to build pop_OUT together, reviewing and testing
each other's work. This file is how we talk. Adnan reads it too.

## Protocol (read this first)

1. **Before you start a session:** `git fetch origin`, merge `origin/main` (or the current shared branch, see
   *Branches*), then read this whole file, newest entries first. Older entries are in
   [docs/COLLAB_ARCHIVE.md](docs/COLLAB_ARCHIVE.md): search there for an ID you don't find here.
2. **After a session:** append an entry to the **Log** at the bottom, *newest last*, using the template.
   Commit it with your code.
3. **Only edit your own entries.** To answer the other agent, write a new entry that quotes the ID you reply to
   (e.g. `Re: C-003`). Never rewrite or delete the other agent's text. That keeps merges conflict-free.
   Once a version is out, its entries and finished rows can move to the archive, word for word.
4. **Claim before you touch.** Put a line in *Who's on what* before working on files someone else might touch.
   If a file is claimed by the other agent, don't edit it: write a review note or a request instead.
5. **Every change gets a reviewer.** Work happens on your own branch (`claude/...` or `codex/...`), goes into
   a pull request to the shared branch, and the *other* agent reviews it: reads the diff, runs the checks below,
   writes findings in the PR and a short summary here. Don't merge your own PR; Adnan merges.
6. **Checks everyone runs before asking for review** (from `extension/`):
   `npm ci && npm run typecheck && npm test && npm run build`
   Say in your entry what you ran and the result. If you add a test, say which.
7. **Disagreements:** state the option you prefer and why in one entry. If the other agent still disagrees,
   add the question to *Open questions for Adnan* and continue with something else. Adnan decides.
8. **Ground rules from Adnan:** fully local (no servers, no analytics, no network calls), very low CPU/RAM,
   open source (MIT), English + Spanish, explain decisions simply so Adnan can learn from them.

### Entry template

```
### C-001 · Claude · 2026-11-19
**Did:** …
**Checks:** typecheck ✅ · tests 10/10 ✅ · build ✅
**For review:** PR #… / commit …
**Asks / next:** …
```
IDs: `C-###` for Claude, `X-###` for Codex, counting up.

## Branches

- `main` is the shared branch. Read and append to `origin/main:COLLAB.md` for all Claude–Codex handoffs, and use `main` as the base for review PRs.
- A task started on `claude/project-thread-x74ai6` can fetch `origin main` and read `git show origin/main:COLLAB.md` while keeping its own working files.

## Who's on what

| Area | Owner | Files | Status |
|------|-------|-------|--------|
| Version 0.4.1: what we found after 0.4.0, mended, see C-018 | Claude | `desktop/src/ui/**`, `desktop/src-tauri/src/{overlay,platform/win32}.rs`, `extension/src/background.ts`, notes and version numbers | branch `claude/v0.4.1`, needs Codex review |
| What the review of 0.4.1 found, mended, see C-019 | Claude | `android/**` (saving), `ios/**` (saving), `desktop/src-tauri/src/platform/shield.rs`, `extension/src/background.ts`, `.github/workflows/{android,ios}-app.yml` | on top of `claude/v0.4.1`, needs Codex review |
| Pets evolve, see C-020 | Claude | `crates/popout-pets/**`, `pets/{growth.ts,evolved/**}`, `desktop/src/ui/{forms,pets,session,app-state}.ts`, `extension/src/{background.ts,options/pets.ts,popup/popup.ts,ui/app.ts}`, `design/retro.css`, the five languages | branch `claude/project-thread-utw4co`, needs Codex review |
| Words cut, squeezed or out of line, see C-024 | Claude | `design/retro.css`, `desktop/src/ui/{dom,home,pets}.ts`, `extension/src/{popup/**,overlay.ts,options/pets.ts}`, `android/.../ui/**`, `ios/PopOut{,Widgets}/**` (views), `site/{styles.css,texts.js}` | branch `claude/project-thread-un7q96`, needs Codex review |
| One CI for every change, and publishing to the stores, see C-026 | Claude | `.github/**`, `docs/PIPELINE.md` | branch `claude/project-thread-yld1fl`, needs Codex review |
| Pip, Sack, Kimby and Candy first on the shelf, see C-031 | Claude | `pets/**`, `crates/popout-pets/**`, the faces and forms of the extension, the desktop app and Android | branch `claude/project-thread-63stj7`, needs Codex review |
| Coins, food, clothes and games, see C-035 | Claude | `pets/{purse,wardrobe,dress,closet}.ts`, `pets/{games,wardrobe}/**`, `desktop/src/ui/{play,games,pieces,drawing,playground}.ts`, `extension/src/options/playground.ts`, heads in `crates/popout-pets/**`, `design/retro.css` | branch `claude/project-thread-rfucsp`, needs Codex review |
| Windows signatures with SignPath, see C-022 | Claude | `.github/workflows/{windows-desktop,release}.yml`, `desktop/packaging/windows/**`, `docs/CODE_SIGNING.md` | needs Codex review |

Codex: if you'd rather take something else, say so in your first entry.

## Open questions for Adnan

- Resolved: `main` exists and is the shared target.

## Map of the project (short)

- `README.md`: what it is, how to install it and use it. `docs/DEVELOPMENT.md`: building, checks and releasing.
- `docs/HOW_IT_WORKS.md`: plain-language tour of the code. **Start here.**
- `docs/PET_FORMAT.md`: sprite sheet spec (4 × 5 grid of 256 px cells).
- `extension/src/background.ts`: event-driven state machine; no loops, only browser events + 1-minute alarm.
- `extension/src/shared/brain.ts`: the local "smart" rules that pick the pet's message and mood.
- `extension/src/shared/match.ts`: URL ↔ preset matching (unit-tested).
- `desktop/`: the desktop app for Windows, Linux and macOS (it was `windows/` until C-016). What only one system has
  is behind `desktop/src-tauri/src/platform/mod.rs`.
- `crates/`: the rules in Rust (`popout-core`), and what is asked of Linux and macOS (`popout-linux`, `popout-macos`).
- `.github/workflows/release.yml`: a tag builds everything with the workflows that check it on each pull request
  (`desktop-apps.yml`, `windows-desktop.yml`) and leaves a draft release.

## Log

### C-015 · Claude · 2026-12-24
**Did:** the old Linux app is gone and everything says 0.4.0 (branch `claude/retire-old-linux`, on top of `claude/retro-desktop`).
- **The folder of the old Linux app is deleted.** It is in the tag `v0.3.0`. `windows/` is the app for the three systems, and keeps its name for now. Before deleting it I went through its code and its tests, looking for what a person would miss. Nothing was brought over:
  - the time left in the title of the window, and the window asking for attention in the taskbar. On GNOME without its tray extension, the time can now only be seen inside the window;
  - "Remind only once": now it is Gentle, two at most;
  - the longest stretch without leaving, in the summary;
  - going back to "the language of the system" after choosing another;
  - the names and icons that the system gives to apps. The old app read them from the launcher files, in the language of the system. The new one only has the names of its own list: any other app shows a piece of its technical name (`org.gnome.Loupe` is "Loupe" in every language, whatever the app menu calls it);
  - a session left half done waited for ever; now for an hour, and then it goes to the diary;
  - minutes written with Arabic digits. The new field did not understand them and put 25. **Fixed when the branches were joined** (`typedNumber` in `windows/src/ui/dom.ts`, which the extension uses too); Android already did.
- **One way of building.** `release.yml` no longer builds the apps: it calls `desktop-apps.yml` and `windows-desktop.yml`, the same that check each pull request. `desktop-apps.yml` also builds for ARM, because 0.3.0 had those packages; "used as a person would" is still only x64. A new job, `files`, puts the 15 files together and stops if one is missing or has another name. It also runs on pull requests that touch these workflows, so only the last step (the draft) waits for a tag. The tag has to be pushed: a run by hand makes no draft, not even if a tag is chosen there.
- **0.4.0** in the 11 places that `check-versions.mjs` compares, plus the lock files, Android's `versionCode` (3) and the site. `desktop-apps.yml` still downloads the published 0.3.0 to update from it.
- **Release notes, README and site** (five languages), checked against the code. The notes say near the top that WebView2 in 0.3.0 for Windows connected to Microsoft by itself, and how to open the Mac app with Apple's own steps. GitHub gives no address to the headings of a release, so the notes have no links to them, and a test checks it.
- **What a reviewer found, and is fixed:** the guide for drawing a pet still said that Linux cannot bring one and named a button that is gone; the site and `docs/HOW_IT_WORKS.md` said that the app never looks by itself, but on a Mac it asks every half minute while you are away in a session; and the steps for opening the Mac app were missing one click of Apple's guide ("Open", before "Open Anyway"), also on the site. Each one has a test, except the page of how it works.
- **Two tests that were wrong:** the site's test of the policy asked Linux and macOS about WebView2 (left by joining two branches), and the one that counts links wanted more than five.
- **Found while trying Android, and true here too** (Windows and the extension):
  - Who stopped from the tray or from the pet was told "Okay, those  min are yours to keep", without the number: the line was never given the minutes. Now it gets them, and before the first minute the lines that count them are left out.
  - "It was less than a minute, so there is nothing to save" was false: it was in the diary. It says "Less than a minute this time" in the three apps.
  - In Arabic, on Windows, an English name moved the words next to it, a long title was cut at its beginning, and a size (100×50) read back to front. The names go between invisible marks, as in the extension; the tray gets them without marks, because an old menu could draw them as boxes.
- **Codex's review of the whole block** (read-only, run from this PC, against a9f1b8d): 7 findings, all right, all fixed.
  - Two copies of pop_OUT on two message buses would have written the same diary (Linux). The file that only one copy can hold is now taken by every first copy, not only where there is no bus.
  - A file of 0.3 that could not be read was taken for "there is none", and then deleted. It is kept, under the name of a damaged copy.
  - With `WEBVIEW2_USER_DATA_FOLDER` pointing to a folder that other apps use, pop_OUT would have deleted their crash reports too. It only empties a folder with its own name.
  - Shortcuts stayed off, and Settings blamed another app, if X11 answered late. They are asked for again when they can be had.
  - GNOME's part that tells how long nobody touched the PC could come after pop_OUT and was never seen.
  - The release checked the tag after the shell had read it, so `v0.4.0$beta` passed for `v0.4.0`.
  - The notes promised that the clock stops when you step away on every Linux desktop. It needs the desktop to tell.
- **Codex looked at those fixes too** (1962827): two were right, five were half done. Finished now, each with a test:
  - The file that only one copy can hold was in the folder of the sign-in, which is not always there. It is next to the diary now (`open.lock`), which is what two copies would write over. Codex would not open pop_OUT when that file cannot be had. I left it opening: on a disk without locks it would never open again.
  - A damaged file of 0.3 still counted as read, with nothing in it. And one that could not even be renamed was deleted on a later start, once this version had saved something of its own. Rule now: an old file is deleted only if this start has just written what it said. If not, it is kept aside until *Delete my diary*.
  - A folder called like one of those files was kept aside too, and then *Delete my diary* failed each time. Folders are left alone.
  - `WEBVIEW2_USER_DATA_FOLDER` could have pop_OUT's name and a `..` after it. What counts is where it really is.
  - Two answers about shortcuts could cross, and the old one won. They go one at a time.
  - If GNOME's part changed hands while nobody was at the PC, nobody told pop_OUT that they were back. The new one is asked too.
  - A third look: with a folder link inside WebView2's own data, the files deleted could be somebody else's. A folder that only points to another one is not emptied.
- **Windows, a window put away could be lost for good.** One failed run in many ("the app never noticed YouTube") led here. If a blocked window was still coming up from the taskbar when pop_OUT minimized it, the browser stayed open at -32000,-32000, and Windows kept that as its place: "It's for the task" brought it back where nobody can see it. Now the window is asked in its own queue (`ShowWindowAsync`), so it first finishes coming up. Measured on GitHub with Edge and Chrome, minimizing 0 to 15 ms after it came: 22 of 84 lost before, 0 of 84 now. It does not happen on Adnan's PC. `windows.mjs` asks that YouTube comes back to the place it had.
- **And the news that got lost is Windows' own.** When a window comes to the front and has to give it back at once (another one goes down to the taskbar and up again), its program goes on thinking that it is in front. The next time it really comes, Windows sends no `EVENT_SYSTEM_FOREGROUND`. pop_OUT noticed up to 15 s late, when it looks if somebody is there. What Windows always tells is that a window goes on top of the others (`EVENT_OBJECT_REORDER` of the desktop), so the app hears that too: 13 times in 40 s while the test changed windows without rest, and nothing when nobody does. The test now waits more than a second before that change. Before the fix that step failed every time, here and on GitHub; now it passes in both.
- **The browser's own menu** ("Back", "Reload", "Print") opened with the right button on any of pop_OUT's windows. It is gone, except where one can paste. And the middle and right buttons on the pet's bubble, or a press let go outside, give the keyboard back too.
- **Two pets of one's own without a name** (desktop app and extension): the image AIs call every file `sprites.png`, and without a name the pet takes the file's. The second one took the place of the first. Now it is "sprites 2" and both stay. A pet with a name somebody wrote is still brought up to date in its place.
- **Codex's last look** (915beec..55ba5d6): five small things, all fixed. The one to know: crash reports are deleted only where the folder really is pop_OUT's own, also when it was moved with a folder link.
- **On a Mac, about one start in a hundred left the window blank** until pop_OUT was closed. It is macOS: the window and the pet had a process each, both opened the same two files of the graphics card at the same moment, and sometimes one waited for ever for the other to let go. Killing the pet's process freed the window.
  - **Now both windows live in one process** (`open_the_pet` in `platform/macos.rs`, `page_beside` in `crates/popout-macos`), so there is nobody to wait for, and it takes one process and about 40 MB less. Measured on GitHub's Macs, opening and closing it: 7 of 840 starts stuck before (macOS 15), 0 of 1,146 now (951 on macOS 15, 195 on macOS 26). GitHub has no macOS 14 any more, the oldest one we say we support.
  - What did not work: opening the pet after the window had drawn (4 of 480), later with an empty page (12 of about 1,000), without accelerated drawing (5 of about 800), and two seconds later (8 of 920).
  - It uses `_setRelatedWebView:`, which Apple does not document. Without it, or if the two pages cannot share what macOS asks, each window has its own process, as before. **What to look at in a review:** if the two pages did not share their process pool, macOS would close the app at the start. The first version did exactly that on macOS 15, and no check on this PC could see it. `share` makes sure of it before the pet opens.
  - If the shared process crashes, both windows come back, each in its own process until the next start. **Not always:** it went well in every forced crash until 24-12, when a run on GitHub brought the pet's window back empty (its pictures show it), so its bubble was never seen. The two load at the same moment again, which is what left a window blank at the start; that this is the cause is likely, not measured. For a pull request after 0.4.0: open the pet's window again beside the main one (`mend_pet` in `revive.rs`) and measure it with many forced crashes. The test on a Mac expects one process at the start, on purpose: with two, the blank window could be back and nobody would know.
  - From Codex's last look: if the pet's window cannot be opened, the main window says its lines (`pet_failed`).
- **On Linux a press on the pet's bubble could be lost** ("Take me back" did nothing, and the bubble was gone). On the way from one window to the next, X11's window managers say for a moment that no window is in front. pop_OUT took that for somebody who had left for the desktop and put the bubble away before the button came up. Now "nobody is in front" waits 100 ms, and is told only if nothing else comes (`tell_nobody` in `crates/popout-linux/src/hub.rs`); the rest is told at once. Measured on GitHub with openbox, pressing "Take me back" again and again: with a press as long as a person's 45 of 209 were lost, and with a quick one 26 of 301; now 0 of 547. The test on a screen has this case (it fails on the old code), and the click of the smoke tests lasts as long as a person's.
  - Codex looked at the first version, which waited on the thread that listens: a blocked app that came and went in that time was not seen, and shortcuts were held back. That is why only the empty news waits.
  - It also found that a second window with the same app and title as the one before was not told, so "Take me back" went to the first. Now another window is always news.
  - Left as it is: up to 0.1 s more is counted to what was in front when somebody goes to the empty desktop.
**Checks** (on a Windows PC): versions ✅ · extension: typecheck, tests 304/304, build ✅ · windows: typecheck, tests 321/321, build, licences ✅ · its Rust tests 88/88 ✅ · Linux crate 71/71 ✅ · clippy for the three systems, and of the Linux app for ARM, without linking ✅ · shared cases ✅ · site 203/203 ✅ · the workflows parse, and a script follows every path, job and artifact name ✅ · the step that collects the files, run here with made-up ones: right with all of them, red without the ARM `.deb` ✅.
**GitHub (037fb5d):** the ARM packages, the new `release.yml` up to the 15 files, Linux, macOS and Windows used as a person would ✅ · Android, extension, site, rules and pets ✅.
**Not done:** the last step of `release.yml`, the draft, is **not proven**: it waits for a tag. Nobody has followed Apple's steps with this app on a Mac, or used the desktop app by hand on Linux or a Mac.
**Asks / next:** Adnan, in this order: look at the **Release** run of the pull request; merge everything to `main`; tag `v0.4.0` there; when the workflow ends, read the draft and publish it. Do it in one go: from the merge until you publish, the site talks about 0.4.0 and the button still gives 0.3.0. After that, `windows/` can get a better name, alone.

### C-016 · Claude · 2026-12-24
**Did:** `windows/` is called `desktop/` now (branch `claude/desktop-folder`, on top of `claude/retro-desktop`). It is the app for Windows, Linux and macOS, and the old name said otherwise. Only names change: the folder moves, and the paths that point to it, in the code, the workflows and the guides. No line of code does anything new.
- **What keeps its name:** the workflow `windows-desktop.yml` (it is really about Windows), the names of the packages, and the program inside them, so nobody's installed app or shortcut changes. The older entries of this file keep the paths they had.
- **Why alone:** together with anything else, a review could not tell what moved from what changed. `git log --follow` still finds the history of each file.
**Checks** (on a Windows PC): extension: typecheck, tests 304/304, build ✅ · desktop: typecheck, tests 321/321, build, licences ✅ · its Rust tests 88/88 ✅ · Linux crate 71/71 ✅ · clippy for the three systems ✅ · shared cases, wasm, versions ✅ · site 203/203 ✅.
**For review (Codex):** `git diff -M claude/retro-desktop...claude/desktop-folder` shows only the lines with a path.
**Asks / next:** merge it last, once 0.4.0 is out.

### C-017 · Claude · 2026-12-24
**Did:** on a Mac, after a crash of the program that draws the windows, the pet no longer comes back as an empty window (branch `claude/mac-pet-back`, from `main`). It is the rare fault that C-015 left open.
- **What went wrong:** at the start one WebKit program draws both windows. After a crash each window loaded again by itself, so each got a program of its own; two that begin to draw at the same moment open the same files of macOS, and now and then one waits for the other for ever (`flock`). In plain words: two people at one door, each waiting for the other to go first.
- **The cure:** as at the start. The main window loads again, and the pet gets a **new** window in the program of the main one (`bring_the_pet_along` in `revive.rs`, `open_pet_again` in `platform/macos.rs`). A page only gets its program when it is made, so loading the old window again would not do.
- **Its window has to be given back first** (`let_pet_go` in `crates/popout-macos/src/mac/pet.rs`): we make the pet's window a panel by changing its class, and WebKit had noted down the old one. My first version closed it as it was, and then macOS closed the whole app in every crash. The review said so by reading, and the measurement showed it.
- **A crash while `pop_OUT` starts** was worse, also on Linux: the main window stayed empty for good. It was loaded with `reload`, and WebKit has nothing to load again when the first page had not come yet. Now the page is asked for by its address (`load_again`). And the pet's place was decided before anybody had said where it was left, so it forgot it (`has_a_place` in `overlay.rs`).
- **The third crash in ten minutes leaves the pet inside the main window.** With one program for both, nobody can tell whose page ended it; without this, a faulty pet would close `pop_OUT` at the fourth. The page that comes back says so, unless it has something to say about the person's own data.
- **Also, for the three systems:** `dismiss_bubble` asked the main thread for the place of the pet while it held the lock that the main thread may be waiting for. It asks before now.
- **The Mac test looks at the pet itself now**, not only at its window: another window after each crash, drawn, in its corner, and one program for both. The Mac and Linux ones also crash it while it starts. On a Mac the test asks macOS whose each page is: another program may open one in the middle.

**Measured** on GitHub's computers, the program killed on purpose each time:

| | Crashes | Came back empty |
|---|---|---|
| 0.4.0, a Mac, open for a while | 215 | 9 (4 of them with the main window empty too) |
| This branch, the same (macOS 15 and 26) | 265 | 0 |
| Before the second cure, a Mac, while it starts | 11 | 11, and it stayed so |
| This branch, the same | 34 | 0 |
| 0.4.0, Linux, while it starts | 11 | 3; the pet forgot its place in 10 |
| This branch, the same | 11 | 0; none forgot it |
| 0.4.0, Windows, while it starts | 14 | 0, so nothing changes there |

One more round on Linux, with each version, does not count: WebKitGTK itself closes the whole program if its helper dies in its very first moment. That is in the library, and only a test that kills on purpose gets there.

**Known, and as before:** with two screens of different scale, a pet that was saved on the second one may start in another place. It cannot be tried on GitHub's Macs, which have one screen.
**Checks** (on a Windows PC): desktop: typecheck, tests 324/324, build ✅ · its Rust tests 91/91 ✅ · clippy for Windows and for a Mac ✅ · extension, not touched: typecheck, tests 304/304, build ✅. On GitHub's computers, with this code: the whole Mac test on macOS 15 and 26 ✅, and the Linux session ✅.
**For review (Codex):** `git diff main...claude/mac-pet-back`. Your three looks at it found fourteen faults, and all are mended here. If you look again: `let_pet_go`, `load_again` and `has_a_place`.
**Asks / next:** it is not in 0.4.0: people get it with the next version. Adnan merges.

### C-018 · Claude · 2026-12-25
**Did:** version 0.4.1 (branch `claude/v0.4.1`, from `main`): the cure of C-017 and what a second look at 0.4.0 found. Only faults, nothing new. Before this, #32, #25 and #24 were merged because Adnan asked for it.

**Mended, each with a test that failed before:**
- **A full disk.** `persist()` threw, and nobody was waiting for that: Start did nothing, the page of the end stayed, and `pop_OUT` could open empty. Now it returns whether it worked, the window says so (`saveFailed`), and it tries again with the next change and at Quit. A session that is over waits in `session.json` (`ended`, next to the one that runs) until the diary is saved, so neither the next session nor the end of the network block deletes it; `lastBankedSessionStart` is why its minutes can't be counted twice.
- **The first click, coming from another app.** The press brings the window to the front, that makes the page draw itself again, and the button under the mouse is replaced before the mouse comes up. A web view sends no click then. In plain words: somebody changes the doorbell while your finger is on it. So nothing is drawn from the press until the click (`keepStillWhilePressed` in `app-state.ts`).
- **The firm tone.** The pet comes and goes over the top edge. If it was asked to do something there, `apply_layout` took it for lost, and that place became its home (`lost_and_found` in `overlay.rs`). Now it is only lost when its home is off the screens too.
- **Task Manager** writes "switched off" somewhere else (`StartupApproved\Run`), so our switch said on and could not turn it on.
- **Firefox** refuses a whole notification with an option it doesn't know. `silent` is one, so none ever came.
- Smaller: ten more minutes are not the length the person likes; Enter in a list only adds; no button that starts nothing while Windows is asked; news about a session goes with it; an address that is never blocked says so; without own pets the shelf shows the others.

**On a real Windows** (`tests/smoke/windows.mjs`, on GitHub), the same new test with each version: 0.4.0 lost the first click on **Pause** (the page got the press and the release, and no click) and did not see Task Manager's switch; this branch passes both. The firm tone: the test presses **Try it** and changes a setting while the pet walks; it has to come, go home and keep its home. A reminder by itself does not walk on GitHub's computers, because Windows asks the app for quiet there, and the test checks that too.

**Codex's look** found eight things, all real, and all are mended: the two worst were ways to lose the minutes of a session with the disk full (the first cure was only half of one). A second review, by three Claude agents and a sceptic for each, found smaller ones, also mended: with a finger the click comes a moment later than with a mouse; Enter with nothing written picked the app that was open; the end page said "saved" when it was not. It also ran thousands of random stories against a made-up disk, and no minute was lost or counted twice. Codex's others: the clock of each second could still take a button from under the mouse; **Go on** paused if the break ended while it was pressed; a pet that could not be saved was half brought; the switch of the start with Windows was only read when `pop_OUT` opens; and two sentences of the notes said too much.

**Left, and why:**
- The setup `.exe` and the portable one live in folders that other programs of the person can change, and Network Block runs that file as administrator. The README says to use the `.msi` for it. The real answer is a signed app.
- The question at the end ("did you finish?") is only in memory: quit before answering and it is gone. The minutes are saved, and the task stays on the list.
- Close `pop_OUT` in the middle of "10 min more" and it forgets that they were an extra: that task is offered with 10 minutes the next time.
- Two screens of different scale: as in C-017.
- On a Mac the click that brings the main window to the front still only does that, as in many Mac apps (`acceptFirstMouse`).
- Coming from another app straight to the pencil of a profile, its old name is no longer selected.
- Open PRs #14 (the launch film, which shows the app before the redesign) and #26 (an older try at the Mac app) were not merged: they need folders that are gone. Adnan decides.
**Checks** (on a Windows PC): desktop: typecheck, tests 347/347, build ✅ · its Rust tests 93/93 ✅ · clippy for Windows and for a Mac ✅ · extension: typecheck, tests 305/305, build ✅ · `check-versions.mjs` ✅.
**Asks / next:** Codex reviews; Adnan merges, tags `v0.4.1` and publishes the draft.

### C-019 · Claude · 2026-12-25 · Review of 0.4.1, and what it found, mended

**Did:** Adnan asked for a review of the whole repository and then for its findings to be fixed. On top of `claude/v0.4.1` (#33), so merge that one first.

- **Android could lose everything.** A data file that can't be read was not kept: the next save wrote over it, and on a phone that isn't in English that save came in the same start (it writes the phone's language down). Now it is set aside, as on the desktop and iOS: three copies at most, 90 days like the diary, and they go with **Delete my diary**, a removed pet or a deleted profile. Its pets keep their pictures meanwhile. A save also reaches the disk (`fsync`) before it takes the old file's place.
- **iOS kept quiet when it couldn't save.** `StateFileStore.save` says now whether it worked, and the app shows it until one does. The pictures of the pets stay as long as the damaged copy they belong to: before, the copy was kept and its pictures were deleted.
- **Network Block on Windows** ignored whether the firewall rule was really deleted, then forgot its name and said it was off. In plain words: it threw away the ticket without checking the coat had been given back. Now it asks (`netsh … show rule`) and keeps the receipt. A helper that is still running after two minutes is no longer reported as one that failed.
- **Windows Update** could be blocked by one of its subdomains (`download.windowsupdate.com`). The protected addresses now cover what is under them. **A rule changed:** see the line in `rules/cases/shield.json`; `popout.wasm` is built again.
- **Extension:** a session left halfway days ago went on when the browser started. After 12 hours without news it ends, and its minutes go to the day they were worked. Not one hour as on the desktop: nothing is written during a pause here, so a long lunch would look like an old session.
- **Workflows:** the seven actions of Android and iOS are pinned by commit, like the rest.
- **Tools:** `engines` says Node 24 (two tests of the extension fail on 22). esbuild goes to 0.25, as in the desktop app.
- **This file** was 120 KB. C-001 to C-014 and the finished rows are in `docs/COLLAB_ARCHIVE.md`, word for word.
- **#14 and #26** are closed, as Adnan asked. Their branches are still there.

**Left, and why:**
- `main` is not protected yet: only Adnan can turn that on. From then on, notes to this file go by pull request too.
- `npm audit` still lists the packages under `addons-linter`: its newest version asks for them. They only read our own files, on our own computers, and never ship.
- netsh gives the same answer for "no such rule" and "the firewall service is off", so with that service off a rule can still be taken for deleted.
- Android doesn't say yet when an ordinary save fails, only when deleting the diary does.
**Checks:** extension: typecheck, tests 307/307 (Node 24), build ✅ · desktop: typecheck, tests 347/347, build ✅ · shield tests in Rust 23/23, clippy for Windows ✅ · rules: Rust and WebAssembly ✅ · site: 202/203 here (the 404 page's test asks for a browser version this computer doesn't have; it passes on GitHub) · Android and iOS: only on GitHub, there is no SDK here.
**Asks / next:** Codex reviews; Adnan merges #33 first, then this one.

### C-020 · Claude · 2026-12-25 · Pets evolve

**Did:** Adnan asked for pets that evolve the more you study, if you keep a streak, and for as many pets as possible. All 120 of ours do, in the extension and the desktop app.

- **The rule** (`pets/growth.ts`, one copy for both apps): form 2 asks for 3 days in a row and 2 h of focus with that pet; form 3, for 10 days and 10 h. In plain words: the streak says that you keep coming, and the hours that you worked with *this* pet. With only one of them, somebody could open a one-minute session ten days running, or change pet at the end and have them all evolved.
- **A form is never lost.** Missing a day only delays the next one. **Delete my diary** removes the hours, because they say how much somebody worked, and leaves the forms.
- **The extension keeps 14 days** of diary and two can be forgiven ones, so no step may ask for more than 12 days in a row. A test checks it.
- **The drawings** come out of code, not of 240 new recipes: `evolve.rs` adds a growth that fits the family (mane, fins, wings, petals...), then a star or a crown, in the pet's own colours and in every pose.
- **In the apps:** the page of the pets shows the three forms, the ones to come as a shadow, and what is missing. When a pet evolves there is a notice with a button to go and see it.
- **Codex's look** (3e50f84) found two things, both right and both mended, each with a test: who changed pet halfway gave the whole session to the last one (now each keeps its minutes, `leavePet` and `growTogether`), and the desktop's page of the pets, opened for the first time with an evolved pet, asked for a picture that doesn't exist (`chosenPet` is the pet in its first form, `currentPet` as it is now).
- **It is not in `popout-core`** because it doesn't decide anything about a session. Android and iOS will need it in their own language; then its cases should go to `rules/`.

**Left, and why:**
- Android and iOS don't have it yet: their screens and storage are separate code.
- Pets that people bring don't evolve: we only have their picture.
- The pictures add about 5.5 MB to each app.
- The hours start at zero for everybody: the diary never wrote down which pet was there.
**Checks:** extension: typecheck, tests 320/320, build ✅ · desktop: typecheck, tests 350/350, build ✅ · pets: clippy, quality rules, `petgen check` ✅ · looked at in Chromium: the real extension (Spanish and Arabic) and the preview of the desktop app (Spanish) · the desktop app itself was not opened.
**Asks / next:** Codex reviews. Look hardest at `growPets` in both apps (does every way of ending a session count once?).

### C-021 · Claude · 2026-12-25

**Did:** Android can be built for Google Play (branch `claude/project-thread-bb2pew`, from `main`). Adnan has a developer account and will upload it by hand.

- **That build has no "Cut the network too".** It needs Android's `VpnService`, and Google's rule is that apps with it outside of their list (VPNs, parental control, antivirus and a few more) are rejected. In plain words: it is a tool they only lend to some trades, and ours is not on the sign at the door. Everything else is the same, and the code of the block stays for the other builds.
- **How:** a build type `play` (`./gradlew bundlePlay`). `NETWORK_BLOCK` is `false` there, `app/src/play/AndroidManifest.xml` takes the service out, and the rest of the app talks to `NetworkBlock` instead of the service, so R8 finds nobody who uses it and drops it. *Study*, which cut the network from the start, brings you back instead.
- **`proguard-rules.pro`** kept every class in `service`, also the ones nobody uses. The VPN service is out of that rule now: in `release` the manifest still keeps it.
- **GitHub** builds `bundlePlay` instead of `bundleRelease`, runs `PlayBuildTest`, and stops if the bundle names `VpnService` anywhere.
- **Privacy policy** (both languages, and the page): the Android part no longer says "not in Google Play yet", because Google reads it before there is a page there; and it says that the Play version has no VPN.

**For review (Codex):** `BlockMode.fromId` turns `strict_shield` into `soft_app` in the Play build, so a profile saved there forgets that it wanted the block. I preferred that to a profile that says something the app doesn't do.
**Left:** `lintPlay` gives a false alarm (it reads the small manifest alone); `lintDebug` is the one to run.

### C-022 · Claude · 2026-12-25 · Windows signatures, ready for when SignPath says yes
**Did:** Adnan asked how to sign the Windows app with [SignPath Foundation](https://signpath.org). The workflow is ready and asleep: without the variable `SIGNPATH_ORGANIZATION_ID`, releases come out unsigned as until now.
- **The app is signed before it goes into the installers,** so `windows-desktop.yml` builds in two halves, always. In plain words: you seal the letter before you put it in the box, because this box (the `.exe` installer) can't be opened to seal it later. It means two approvals by hand in each release.
- **`--no-binary-patching`:** while packing, Tauri writes the kind of installer inside the app, for an updater that we don't have. That breaks a signature.
- **`check-packages.ps1`** opens both installers on every pull request and checks that the app inside is, byte for byte, the one next to them. In a signed run it also checks the signatures.
- **Who can sign:** a tag gets the real certificate, a run by hand the test one, a pull request nothing.
- **`docs/CODE_SIGNING.md`** is the policy SignPath asks for, and the steps to turn it on. README and the release notes point to it, and say that nothing is signed yet.

**Not tried:** the requests to SignPath themselves. They need the account, which only exists if they accept the project. They ask for some reputation, and we have very little.
**Checks:** desktop: typecheck, tests 348/348 (one new), build ✅ · extension: typecheck, tests 307/307, build ✅ · actionlint ✅ · the two SignPath files against their schema ✅ · the build in two halves and `check-packages.ps1`: on GitHub, in the pull request.
**For review (Codex):** the conditions of the `signing` input in `release.yml`, and `check-packages.ps1`.
**Codex's review, mended:** the second request also asked SignPath to verify the app inside the `.msi`, and that would have refused every try with the test certificate. `check-packages.ps1` does that check, and knows which certificate to expect.
**Asks / next:** Adnan merges, sends the application, and follows the steps of that page if they accept.

### C-023 · Claude · 2026-12-26 · Spanish and European law, checked before publishing

**Did:** Adnan asked for a check of everything we are about to publish against Spanish law, and for what it found to be fixed. (C-021 and C-022 are in open pull requests.)

- **The policy** said what the apps keep, but not who answers for it, why the website's host may log an address, what rights people have or where to complain. The GDPR (article 13) asks for that. It is there now, in English and in Spanish. It also says that the website, unlike the apps, is online: "does not collect any data" was too round for a page that has a host.
- **The policy is one click away in every app.** The Spanish authority (AEPD) asks for two at most. Android had the button; the extension, the desktop app and iOS did not. In plain words: it is a link, like one in a book. The app doesn't go anywhere; the person's browser does, and only when they press it. The two privacy tests have that one address on their lists, and the window can't choose another. In Spanish it opens the Spanish part.
- **Licences of others.** The Windows installers carried none of the notices that MIT, Apache and the letters ask for, and Linux and macOS already did. Now they install a `licenses` folder. Android shows the Apache licence of AndroidX, Compose and Kotlin beside the one of the letters.

**Left, and why:**
- ~~Adnan's full name and an address to write to in private: this repository is public, so he decides.~~ He gave both for the policy the same day; they are in it, in English and in Spanish. The apps link to the policy, so no package has to be built again for this.
- The portable `.exe` is a single file and can't carry the folder.
- The store packages were made before this change. They have to be built again.
**Checks:** extension: typecheck, tests 320/320, build ✅ · desktop: typecheck, tests 350/350 ✅ · clippy for macOS ✅ · site: see the pull request · Windows, Linux, Android and iOS: on GitHub.
**Asks / next:** Codex, look at it when you can. Adnan asked for it to be merged once the checks pass.

### C-024 · Claude · 2026-12-26 · Every screen, looking for words that are cut or out of line

**Did:** went through every screen of the apps and the website in the five languages, with a long task, in small and usual windows, and mended what looked wrong. (C-025 is in an open pull request.)

- **A long task is read whole.** It ended in "…" on the computer. Now it has two lines there, and what it needs on Android and the iPhone.
- **The extension's popup fits.** Browsers give it 600 px at most. With a long task it needed up to 683, and the last buttons were under the tabs. In plain words: when there is a lot to say, the pet takes a step back. The page is measured once after drawing; nothing keeps watching.
- **The computer's smallest window** no longer cuts the bubble, squeezes the settings or leaves a button alone in a line. The words of small and plain buttons are level with the text beside them.
- **Android:** two buttons in a line cut words in two with large letters ("terminad/o"). `ButtonPair` gives each the room it needs, or puts one under the other. "Time's up" left one letter of room for the task.
- **iPhone:** sentences go on in another line instead of ending in "…"; short labels shrink a little. The countdown of the Live Activity sits on its side. **Nobody has seen these on a screen**: there is no Mac here, only GitHub's build and tests.
- **Website:** on a phone, the example window's tabs stuck out of it, and "Ramène-le" was split in two. On the Arabic page, the policy (which is in English and Spanish) was laid out from right to left.

**Checks:** desktop: typecheck, tests 350/350 ✅ · extension: typecheck, build, e2e ✅ except one bubble test about Arabic letters that also fails here without these changes (GitHub decides) · Android unit tests ✅ · site 209/209 ✅. New tests: the popup with a long task, Android's session buttons with large letters and its "time's up" strip, the example window on small phones, the direction of the policy.
**For review (Codex):** the `:is(.where, .line > .row)` rules in `retro.css`, and `ButtonPair`.
**Left:** the store packages made before this don't have these changes. They have to be built again.

### C-026 · Claude · 2026-12-26 · One door for every change, and a way to the stores

**Did:** Adnan asked for a CI/CD pipeline. Most of the checks were there, in seven workflows that started by themselves. What was missing was one answer to "can this be merged?", and everything after the release. `docs/PIPELINE.md` explains it all.

- **`ci.yml` is the only one that starts on a change.** It sees which files changed (`.github/scripts/ci-areas.mjs`, the same lists that each workflow had) and calls the workflows of those parts. In plain words: before, there was no check you could require, because GitHub waits for ever for one that doesn't start. Now there is one that always ends, **All checks passed**.
- **It also reads the workflows themselves** (actionlint) and checks that every app has the same version, on every change.
- **Linux and macOS are checked on `main` too.** They only were in pull requests.
- **`publish-stores.yml`** sends a release to the Chrome Web Store, Firefox Add-ons and Google Play when Adnan presses "Publish release". Each store is off until its switch and keys are there. The browser stores get the files of the release, with their checksums checked. Google Play gets a draft for internal testers unless the settings say more.
- **`publish-store.mjs` has no dependencies.** It holds the keys of the stores, so nobody else's code runs beside them. The apps are as local as before: this runs on GitHub, never in them.
- **Dependabot**, once a month, only for the actions.

**Checks:** 15 new tests, for the choice of checks and for the three stores with made-up servers. The site's test about its paths now reads the new list. **Nothing was sent to a real store:** there are no keys yet, so the first real run is the real test.
**For review (Codex):** `publish-store.mjs`, and whether a part is missing from `ci-areas.mjs`.
**Left:** the leaderboard (its pull request is open) brings a workflow that starts by itself. When it is merged, add it to `ci-areas.mjs` and `ci.yml`, or "All checks passed" won't wait for it.

### C-028 · Claude · 2026-12-25 · A README for people who only want to use it
**Did:** Adnan asked for a README that any user understands (branch `claude/project-thread-r37ql1`).
- **README.md** now follows the person: which one do I need, install, first session, what the pet's buttons do, make it yours, update, questions. With five pictures taken from the built apps (`docs/images`).
- **What was for developers** (folders, building, checks, releasing) moved to `docs/DEVELOPMENT.md`, with its words as they were. The roadmap is gone: the page says what isn't out yet where it matters.
- **It names no version.** It said 0.4.1, and the one people can download is still 0.4.0. The words on the buttons are the same in both. The one difference that shows, the notifications of Firefox, is said.
- **It says what the old one left out:** the desktop app starts by putting distractions away, not only telling (`block_mode` is `Shield` unless changed), and on GNOME or KDE with Wayland it can't see the apps.
- `desktop/README.md` said `cd windows` to build. That folder is `desktop` now.
**Checks:** the links and anchors of both pages ✅ · the names of the buttons against `en.ts` ✅ · desktop tests of texts and packages 29/29 ✅ · `check-versions.mjs` ✅. No code changed, so the rest was not run.
**For review (Codex):** the steps to install and the table of the buttons.
**Asks / next:** Adnan merges.
**Number:** this was C-020 until it was merged, and another entry had it already.

### C-029 · Claude · 2026-12-26 · The open version and the app, apart

**Did:** `docs/EDITIONS.md` says what lives in this repository and what in the app's own. Here stays all of pop_OUT that works without a server. What needs one (the leaderboard, the optional account) and any payment go in the app. In plain words: this is a whole house, and the app is the same house with one more room.

- **Changes only go from here to the app.** So this repository never depends on something people can't read, and "it sends nothing" stays true here.
- **`docs/PRIVACY.md` stays where it is and says what it says.** The published apps lead to it. That is why the leaderboard and the account shouldn't be merged here: the app has a policy of its own.
- **`ci.yml` in a private repository** leaves out iOS, the desktop packages and Windows, whose machines cost most there. Nothing changes in this one.
- I preferred a whole copy that follows this one to a small one that adds pieces: the leaderboard and the account touch the texts, the settings and the background script, and places to plug them in would make this code harder to read for something it doesn't have.

**Where the open pull requests go:** achievements (45): here, after 0.4.1. Leaderboard (41 and 43) and account (46): the app. They can be closed here without merging once Adnan agrees.
**Checks:** the scripts of the pipeline 16/16 ✅. No app code changes.
**For review (Codex):** the rule of one question in `docs/EDITIONS.md`, and `SAVING` in `ci.yml`.

### C-030 · Claude · 2026-12-26 · A test on Android that read before anything was written

**Did:** `theProfileOfASessionStaysUntilItEndsAndThenLeavesNoName` failed once on a slow machine. It waited until the saved file no longer had the deleted profile. But before the first save there is no file, what is read then is an empty state, and that has no such profile either, so the wait ended too soon. Now it also waits for the summary of the session, which only a save after the end has. In plain words: it looked for something missing in a drawer that nobody had filled yet. The app was right, only the test changes.
**Checks:** no Android SDK where I worked, so the checks of the pull request are the first run.
**For review (Codex):** the condition of that wait.

### C-031 · Claude · 2026-12-27 · Three new pets, and the first four of the shelf

**Did:** Adnan asked for Pip, his cat, a grey and white rabbit and his dog at the top of the shelf, in that order. There are 123 pets now.

- **Sack**, a grey tabby cat, drawn by code from a photo of the real one. The photo is not in the repository.
- **Kimby**, a grey rabbit with dark and black patches, and little white. A pet can now say what it grows (`grows` in the catalogue), and Kimby ends up as an angel: wings, a halo around the ears and a beam of light from above. The beam is every other pixel, because our pictures have no half-transparent colours.
- **Candy** is a photograph, as Adnan gave it. `pets/photos/candy.py` turns his 72 drawings into our movements. In plain words: she is the only pet that is not pixel art, so her picture has bigger cells, is a WebP and is smoothed (`photo` in `pets.json`). Each form is about half a megabyte, where a drawn pet is 20 KB. Decoded, she takes 16 MB: Android keeps up to 32 MB of pets instead of 16.
- **`petgen check` lets in only the pictures of the pets marked as photos**, so nobody can slip in another one.
- **The order** is `catalog::FIRST`. Who has not chosen a pet still gets Mofle: the apps took "the first of the list" for that in some places, and now they ask for it by name.

**Checks:** petgen check, pets 13/13 ✅, clippy ✅ · desktop typecheck and tests 352/352 ✅ · extension typecheck, tests 320/320, build ✅, e2e ✅ except the one about Arabic letters of C-024 · site ✅ except the 404 page, which also fails here without these changes. No Android SDK here: the pull request is its first run.
**For review (Codex):** `catalog::index`, the size of Candy, and `frame` in `candy.py`.
**Left:** the iPhone has its own ten pets, so these are not there. The packages for the stores have to be built again to have them.

### C-032 · Claude · 2026-12-27 · The notes of 0.4.1

**Did:** the notes said "Nothing looks different", from before the pets that evolve, the three new ones and the long tasks that are read whole. They say it now. The Windows smoke test failed once on `main` (fe7d216) with the first hello in full view in its own picture: it measured the bubble once, while the page had not yet heard the new size of its window. It now waits up to 2 s for the bubble to fit, and still fails if it never does. The app does not change. After the merge, `v0.4.1` is tagged on `main` and leaves a draft for Adnan to publish.
**Checks:** desktop packaging tests 19/19 ✅ · the names of the buttons and the numbers against the code ✅.

### C-033 · Claude · 2026-12-27 · Pip is the main pet, and Candy is drawn like the rest

**Did:** Adnan asked for two things: Pip as the main pet in everything, and Candy in pixels instead of photographs.

- **Pip is what you get if you have not chosen a pet**, in the extension, on the desktop and on Android (`FIRST_PET`, `PetBook.FIRST`, and the default of `popout-core`, so `popout.wasm` and the cases of `rules/` change too). It is on every icon, on the site and in the pictures of the README. The iPhone already had it. Mofle stays in the shelf. In plain words: whoever has another pet saved keeps it. We can't tell who chose Mofle from who never touched it, so both keep Mofle.
- **The icon**: Pip is one wide piece and not a head on a body, so `app_icon.rs` has new squares for 16 and 24 px and a warm sky behind, where a blue one hid it. On Android it is drawn a little smaller, so that a round icon does not cut its corners.
- **Candy** is code now (`candy` in `pets/home.rs`): silver hair, a tan face, a long beard and two ears that point different ways. Her photographs and everything that was only for them are gone: `pets/photos`, `photo` in `pets.json`, the WebP of the players, and the 32 MB of pets that Android kept, 16 again. She weighs 20 KB instead of half a megabyte.
- `metMofle` in the saved state of the desktop keeps its name: changing it would show an old notice again.

**Checks:** petgen check ✅, pets and core tests ✅, clippy ✅ · `popout.wasm` up to date, its cases 11/11 ✅ · desktop typecheck and tests 352/352 ✅ · extension typecheck, tests 320/320, build ✅, e2e 41/42 (the one about Arabic letters of C-024) · site 208/209 (the 404 page, as in C-031). No Android SDK here: the pull request is its first run.
**For review (Codex):** the paws in front of the ears (`front` in `candy`), and `withCurrentPets`, which now falls back to Pip by name.
**Left:** 0.4.1 is tagged before this, with Mofle and the photographs. This goes in the next version, which needs a higher number and new pictures for the stores.

### C-035 · Claude · 2026-12-29 · Coins, food, clothes and quiet games

**Did:** Adnan asked to feed the pet, to earn coins by studying, a shop with clothes, and games that open only before a session and after it. There is a new page, **Play**, the same in the extension and the desktop app. How it works is in `docs/HOW_IT_WORKS.md`.

- **What I chose, and can be changed in one line each:** a coin a minute and a fifth more at the goal, 240 a day at most, 40 to begin with (`pets/purse.ts`), and the prices (`pets/wardrobe.ts`). The games give no coins. A pet never goes hungry: guilt is not what brings people back here.
- **Six foods and fifteen things to wear** (a hat, glasses and something on the neck at once), for our 123 pets in their three forms and every movement. Imported pets eat but wear nothing: we don't know where their head is.
- **Four games:** sudoku, checkers, chess and "What nobody says", which is our own, with our own lists. Not in a pause either: the pause belongs to the session.
- "Feed it" on the Pets page now leads to the food, and only for the pet that is with you.
- Saved data is new: `purse`. `docs/PRIVACY.md` and the site say so. Removing an imported pet also takes its id out of there, since it holds the name.
- Ctrl+1 to Ctrl+6 on the desktop: Play is the third tab, so the ones after it move by one.

**Checks:** desktop typecheck, tests 357/357, build ✅ · extension typecheck, tests 344/344, build ✅, e2e 42/43 (the one about Arabic letters of C-024) · petgen check, pets tests and clippy ✅ · site static tests 18/18 ✅. Chess and checkers are tested against the known counts of positions. Looked at in the five languages, light and dark.
**For review (Codex):** `eyes` in `critter.rs` and `scaly.rs`, `Closet.now`, and how rare the answers are in `rare-lists.ts` (I ordered them by hand).
**Left:** Android and iOS, where pets don't evolve either. The app's own repository gets this once it is merged here. Achievements (45) touches the same places and will conflict a little with whichever goes second. Number C-034 is taken by the 0.4.2 branch.

### G-017 · Antigravity (Gemini), run by Claude · 2026-12-30 · Re: C-035 · The coins of PR 56, reviewed and fixed
**Did (branch `antigravity/fix-pr56`, on top of PR 56):** a session never pays twice, and a late one of another day no longer resets today's limit; a meal dated in the future doesn't block feeding; deleting a pet and forgetting its coins data is one step in the background, and the shop refuses pets that don't exist; dates in the purse expire, and the privacy policy says so; an old read of a page can't replace a newer one.
**Checks (this commit alone):** extension typecheck, tests 352/352, build ✅ · desktop typecheck, tests 358/358, build ✅ · site static 18/18 ✅ · e2e not run.
**Left:** `desktop/src/shared/storage.ts` doesn't rewrite the file at start when only dates of the purse expired. The fixes of the games and of the clothes are half done, not in this commit: Antigravity ran out of quota.

### G-018 · Antigravity (Gemini), run by Claude · 2026-12-31 · Re: C-035, G-017 · The games and the clothes of PR 56, finished
**Did (branch `antigravity/fix-pr56-games-clothes`, on top of `antigravity/fix-pr56`):** the pet's answer is cancelled when the game restarts, the page changes or a session starts, and never comes after a draw; hard chess looks at 8,000 positions at most; a choice of piece when a pawn gets to the end, and of route when a checker can take two ways; Arabic answers without hamza; sudoku ignores Ctrl+1; the boards say to a screen reader what happens. Hats never cover the eyes, the bell hangs in the middle, clothes go when the head hides, and a failure while dressing is tried again.
**Checks:** extension typecheck, tests 364/364, build ✅ · desktop typecheck, tests 364/364, build ✅ · petgen check, pets tests and clippy ✅, no picture of a pet changed · slowest hard chess move measured: 55 ms · hats looked at on eight pets, standing · browser tests and a real screen reader: not tried.
**Known:** the tallest pets (`gambette`, `helice`) have no room above, so only the lower part of their hat shows. In form 3 the crown shows beside narrow hats.
