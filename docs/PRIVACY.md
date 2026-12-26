# Privacy policy

*Last updated: 26 December 2026* · [Español](#política-de-privacidad)

pop_OUT is a free, open-source focus companion. **What you do stays on your device.** There are no analytics, advertising or tracking, and nothing is ever sold. You don't need an account. Only two things in the apps go online, both in the browser extension and only if you ask for them: the [leaderboard with friends](#leaderboard-with-friends-browser-extension-only-optional), which sends a nickname, your pet and your minutes per day, and an [account](#account-that-keeps-your-progress-browser-extension-only-optional), which keeps your e-mail and a copy of your progress. The website is online too: like any other, the company that hosts it sees the address your visit comes from (see [Website and demo](#website-and-demo)). Everything else pop_OUT knows stays on your device, and you can delete it at any time.

This policy covers every pop_OUT app: the browser extension, the Windows, Linux and macOS apps, the Android and iOS apps, and the website with its demo. The source code is public, so you can check every statement here: [github.com/adnanbkz/pop_OUT](https://github.com/adnanbkz/pop_OUT).

## The short version

- pop_OUT reads only what it needs to tell whether you're on your task: the active tab or app, and whether you're away. It reads this on your device and never sends it anywhere.
- If you join a leaderboard with friends in the browser extension, your nickname, your pet and your minutes per day go to a server in the European Union, until you leave.
- If you make an account in the browser extension, your e-mail and your progress (the numbers of your diary, how far your pets have got and your achievements) are kept on that server, until you delete them.
- It doesn't keep a browsing history, window titles or your keystrokes in other apps (on Windows, a crash report that stays on your PC until pop_OUT opens again can hold a window title: see its section). Where an app counts distractions, it keeps only the name of the app or site and how many times, as described below.
- Each app keeps your settings and a few focus numbers on your device. The session in progress is deleted when it ends (the browser extension keeps a finished one, without the sites you visited, until you start a new one or restart the browser).
- Uninstalling deletes everything on your device, except on Windows, Linux and macOS, where the data folder can stay (see [Deleting your data](#deleting-your-data)). To delete what a leaderboard has, leave its group first. An account stays until you delete it.

## What each app reads, keeps and deletes

### Browser extension (Chrome, Edge, Brave, Firefox)

- **Reads, while a session runs:** the address of the active tab, to compare it with the two lists of your profile (what goes with the task and what distracts you); whether the browser window is in front; and whether you're idle. The popup also reads the active tab's address each time you open it, and *Try it* in Settings reads the addresses of the tabs in your window, to show the test on the last web page you used. When a nudge or "Take me back" needs it, the extension also reads the address of the tab you last worked in, to check that it still shows an allowed site. None of these addresses are saved. It can't see incognito or private windows unless you allow that in the browser's extension settings.
- **Keeps,** in the browser's local extension storage on this device (never synced):
  - your settings, profiles and imported pets, the profile and length you used last, and which notices you have already seen (the welcome card, the incognito tip, the news about the pets);
  - your list of the day: each task as you typed it, its day, whether it is done, the focus minutes and sessions it took, and the profile and length last used with it. A finished task is deleted by itself after 7 days; one still to do stays until you finish it or take it off the list;
  - the session in progress: task name, goal and time, how much of it belongs to each day, which profile it uses and a copy of that profile's lists, so it keeps working if you delete the profile. While it runs, it also keeps the names of the distracting sites you open and how many times, so the pet can point out a site you keep going back to; how long you have been off the task and how many reminders you got; the sites you allowed for this session only; and two tabs (their numbers only, never what's in them): the one you last worked in, for "Take me back", and the one where the pet is waiting for an answer, with the site it asks about, to take the question away when it no longer makes sense;
  - daily totals for the diary: focus time, sessions, goals reached, reminders and comebacks. Numbers only, never site names or tasks;
  - for each pet that has worked with you, how much focus time you have spent with it and which of its three forms it has reached. It has no dates and no tasks, and it isn't dropped after 14 days, because a pet needs it to evolve. If you change pet during a session, the part of each one is kept apart until the session ends.
  - When you stop a task, the pet asks why. Your answer only chooses what it replies: it is not kept anywhere.
- **For how long:** the names of the distracting sites, the sites allowed for the session and the two tabs are deleted when you reach the goal or stop. Stopping deletes the whole session; a finished one, with its copy of the profile's lists, is deleted when you answer "Did you finish it?", when you start a new session or the next time the browser starts. One you left halfway more than 12 hours before the browser starts is deleted then too, and its minutes go to the totals of the day you worked. Daily totals are kept for 14 days; older days are dropped when the browser starts or the extension updates, when you open the popup, and when a session is added to the totals.
- **To delete it:** Settings → Diary → **Delete my diary** deletes the daily totals, the finished tasks, the focus time spent with each pet and the minutes the running session had so far. A pet that has evolved keeps its form. Deleting a profile also removes its name from your tasks. Removing the extension deletes everything it saved in the browser.
- **Permissions:**
  - *Tabs* and *site access*: to see the active tab's address and to draw your pet on the page.
  - *Idle*: to pause when you step away.
  - *Alarms*: to wake up only when something is due (the next minute of the timer, a reminder, the end of a break, one question after a pause of 15 minutes) instead of running all the time.
  - *Notifications*: a message when the pet can't be drawn on a page, or when you reach your goal or a milestone while the browser is in the background.
  - *Scripting*: to put the pet's small script into the page you're on when it pops out. That script only draws the pet and its bubble, listens for Esc to close it, and asks the browser whether something on the page is covering it: while it is, its answers don't count, so that a page can't trick you into giving one. Chrome and Edge can tell. In a browser that can't, like Firefox, the bubble leaves out the buttons that end the session or change a profile: those are in the window that opens from the pop_OUT icon. The script doesn't read what's on the page.
  - *Storage*: to keep the data above on your device.

### Leaderboard with friends (browser extension only, optional)

This part of pop_OUT goes online. It is off until you go to **Friends** in the extension, say that you agree and start or join a group. Until then, nothing in this section happens.

- **Sends and keeps, on our server:**
  - the nickname you write, and which of our pets you have (if you brought your own, the first of ours goes instead: neither its name nor its picture);
  - your minutes of focus for each day, from the Monday of the week you joined;
  - which group you are in, the moment you joined it and the last day your extension connected;
  - a fingerprint (SHA-256) of a random secret that your browser makes, to know that you are you. It asks for no e-mail, password or account.

  It never sends your tasks, your profiles, the websites you visit, your reminders or what distracted you.
- **When:** as a session ends, when you delete your diary, and when you open or update the leaderboard or change your nickname there. Nothing is sent while a session runs.
- **Who sees it:** the people of your group (20 at most) see your nickname, your pet and your minutes of this week and the last one. Whoever has the code of the group can join it, so give it only to your friends. Adnan can see it as the one who runs the server. Nobody else: it is not sold, used for advertising or given to anyone.
- **Where:** in a database of [Supabase](https://supabase.com/privacy), which works for pop_OUT as a *processor*, in a data centre of the European Union. Like any server, it also sees the address (IP) you connect from, and keeps it in its technical records. We can see them for about a day; Supabase may keep its own copy for longer, and at most a year after the project is closed. Supabase has companies in Singapore and the United States; if one of them has to reach the data, to give support for example, it does so under the European Commission's standard contractual clauses.
- **What for, and legal basis:** to show the leaderboard you ask for, with your consent (article 6.1.a of the GDPR). You can take it back at any time by leaving the group; what was done before stays lawful. The technical records are for keeping the server safe (legitimate interest, article 6.1.f).
- **For how long:** the minutes of each day, about two weeks. Everything of somebody whose extension has not connected for 180 days is deleted too. This cleaning runs when anybody uses the leaderboard.
- **To delete it:** Friends → **Leave the group** deletes all of yours from the server right away. **Delete my diary** also deletes your minutes there. If there is no connection at that moment, they go the next time the extension connects. **Leave the group before you uninstall the extension**: once uninstalled it can't ask for anything, and yours stays until the 180 days are over, unless you write to us with your nickname and the code of the group.
- **Kept in your browser:** the nickname, the code of the group, the week you joined and the secret. Leaving the group deletes them.
- **Age:** you have to be 14 or older, the age at which the Spanish law lets you agree by yourself. Where your country asks for more, you need your parents' permission.

### Account that keeps your progress (browser extension only, optional)

An account keeps a copy of your progress online, so that you don't lose it if you change browser or uninstall pop_OUT. It is off until you go to **Settings → Your account**, write your e-mail and say that you agree. Without an account everything works the same, and nothing in this section happens.

- **Sends and keeps, on our server:**
  - your e-mail address, to send you the code that signs you in. There is no password;
  - the numbers of your diary for each day: focus time, sessions, goals reached, reminders and comebacks;
  - for each pet that has worked with you, its id, how much focus time you have spent with it and which form it has reached. Of a pet you brought, nothing;
  - your achievements: which ones you have, and the numbers they count (focus time, sessions, days, longest session and sessions without reminders);
  - a random number for each browser where you have signed in, to add them up without counting anything twice, and when it last connected;
  - when you made the account and when you signed in, with the address (IP) and the kind of browser you did it from.

  It never sends your tasks, your profiles, the websites you visit, what distracted you or the pictures you brought.
- **When:** when you ask for the code and sign in, as a session ends, when the browser starts, when you delete your diary, and when you open your account, save, download or delete it. Nothing is sent while a session runs.
- **Who sees it:** you. Adnan can see it as the one who runs the server. Nobody else: it is not sold, used for advertising or given to anyone. Your e-mail is only for the codes: we send no news. The account and the leaderboard are not linked: your friends don't see your e-mail.
- **Where:** in the same database as the leaderboard, at [Supabase](https://supabase.com/privacy), in a data centre of the European Union. What that section says about Supabase, its technical records and its companies outside the Union is true here too. The e-mails with the code are sent by [Brevo](https://www.brevo.com/legal/privacypolicy/), a French company. Both work for pop_OUT as *processors*.
- **What for, and legal basis:** to keep the progress you ask us to keep, with your consent (article 6.1.a of the GDPR). You can take it back at any time by deleting the account; what was done before stays lawful. The records of who signed in and from where are for keeping the accounts safe (legitimate interest, article 6.1.f).
- **For how long:** while you have the account, except this:
  - the numbers of each day, about two weeks;
  - the address and the browser of each sign-in, until you sign out of that browser;
  - the notes of who signed in that our database has, 30 days, and Brevo's note of each e-mail it sent (your address and the time), one month;
  - an e-mail that asked for a code and never used it, about a day;
  - an account that hasn't connected for two years is deleted.

  This cleaning runs when anybody uses an account.
- **To delete it:** Settings → Your account → **Delete** deletes your e-mail and everything else from the server right away. **Delete my diary** also deletes its numbers there, in every browser; if there is no connection at that moment, they go the next time the extension connects. **Uninstalling the extension doesn't delete the account**, because keeping your progress then is what it is for. To delete it afterwards, install it again and sign in, or write to us from the same e-mail.
- **To take it with you:** Settings → Your account → **Download** gives you a file with everything the server has about you.
- **Kept in your browser:** your e-mail, the keys that keep you signed in, and what came from your other browsers. Signing out deletes the first two. The third stays, with the random number of the account, so that nothing is counted twice if you come back; deleting the account or removing the extension deletes it.
- **Age:** you have to be 14 or older, the age at which the Spanish law lets you agree by yourself. Where your country asks for more, you need your parents' permission.

### Windows

- **Reads:**
  - the app in front (its program name and file path) and its window title, kept only in memory (a crash report of WebView2 can hold a copy, see below). The title tells it which site is open in a browser tab;
  - whether you're idle; when your PC sleeps, wakes or is unlocked; and, only while a session is idle, whether the mouse has moved (yes or no: no position, no keystrokes);
  - whether the PC is locked, a presentation is on, or a full-screen app or game is in front (Windows' own "busy" signal), so good news can wait;
  - when you open Profiles, the apps that are open right now (program names, file paths and window titles), to show them in the app picker. That list isn't saved (a crash report of WebView2 can hold a part of it, see below).
- **Keeps,** in your user folder (`%APPDATA%\io.github.adnanbkz.popout`):
  - settings, profiles, pets (imported pictures included) and your last five tasks (the name you typed, the profile and the length), so the task box can suggest them and the tray can start the last three again;
  - your list of the day: each task as you typed it, its day, whether it is done, the focus minutes and sessions it took, and the profile and length last used with it. A finished task is deleted by itself after 7 days; one still to do stays until you finish it or take it off the list;
  - daily focus statistics: minutes, finished sessions, nudges, and how many times something pulled you away. A detour is counted under the app's program name (for example Discord), a well-known site (for example YouTube) or an entry from your own lists. Any other web page counts as "Other websites", and other Store apps as "Other apps". pop_OUT never saves window and tab titles (a crash report of WebView2 can hold one, see below);
  - for each pet that has worked with you, how much focus time you have spent with it and which of its three forms it has reached, with no dates and no tasks. It isn't dropped after 60 days, because a pet needs it to evolve. If you change pet during a session, the part of each one is kept apart until the session ends;
  - the session in progress, in its own file (`session.json`): task, profile, goal, time, the detour counts above, the apps and well-known sites you allowed for that session, and a timeline of statuses and their lengths. This lets a crash, a restart or an update resume it;
  - a copy of the main file (`state.json`, everything above except the session) as it was before the last save (`state.json.bak`; right after one of the deletions below, a copy of the new file instead) and, if the main file is ever damaged, that file kept aside (`state.corrupt-….json`) instead of overwritten;
  - only while Network Block is on, a note of what is blocked (`shield_receipt.json`); and, while Windows shows the administrator prompt to turn it on, the list being applied (`shield_pending_plan.json`), deleted right after (if pop_OUT is closed during that prompt, it is deleted the next time pop_OUT opens).

  Microsoft Edge WebView2, which draws the app's window, keeps its own working files in `%LOCALAPPDATA%\io.github.adnanbkz.popout`. If a part of it crashes, it writes a crash report there with a copy of some of its memory. That copy can hold your task, and things that pop_OUT itself never saves, like a window title or why you stopped a session. The report is not sent to anybody. pop_OUT deletes these reports each time it opens, and **Delete my diary** deletes them too. One that Windows doesn't let it delete, because another program is using it, goes the next time.
- **For how long:** statistics cover the last 60 days on which you focused; older days are dropped. `session.json` is deleted when the session ends or, if your statistics could not be saved then (a full disk, say), as soon as they can be. If pop_OUT next opens more than an hour after the session was last saved, the session is added to your statistics and the file is deleted. A leftover `session.json` with nothing to resume (a session already added, or a finished one) is deleted when pop_OUT opens. The note of the block is deleted when the block is removed. `state.json.bak` is replaced at every save that finds a readable `state.json`. A damaged file kept aside stays until you use **Delete my diary** or delete it yourself. If saving `state.json`, `session.json` or the note of the block (`shield_receipt.json`) fails or is cut short, its temporary file (`….tmp`) is deleted right away, or the next time pop_OUT opens.
- **Never saved:** the reason you pick when you stop a session early. It only decides what the pet answers.
- **To delete it:** Diary → **Delete my diary** deletes the statistics, the recent task names, the finished tasks and the focus time spent with each pet right away, from both `state.json` and `state.json.bak`, and deletes any damaged file kept aside. A pet that has evolved keeps its form. Tasks still to do stay on your list, without their minutes. A session in progress keeps its task and its progress toward the goal, but its detour counts and timeline are deleted too, and it adds to your statistics only what comes after the reset. Removing an imported pet (Pets → **Remove**) or deleting a profile (Profiles → **Delete profile**) also removes it, its name included, from both `state.json` and `state.json.bak` right away. A damaged file kept aside stays then, because it may be your only copy of your data. If Windows can't save the change (for example when the disk is full or another program has the files open), pop_OUT tells you, tries again at its next save and once more when you quit; if none of them works, the deleted data can still be there when pop_OUT opens again. Uninstalling can leave the data behind: see [Deleting your data](#deleting-your-data).
- **Permissions and changes to your PC, all optional:**
  - *Put it away* (on by default; choose *Just tell me* in Settings to turn it off): during a session, when you open an app or site that your profile says distracts you, pop_OUT minimizes that window, or asks the app to close if you turned on *Close the app instead of minimizing it* (a browser is only minimized), and brings your work window back to the front.
  - *Block it on the network too* (in Settings): with your administrator consent, it adds temporary lines to the Windows *hosts* file and firewall rules to block the sites and addresses you chose. While they're on, a copy of your previous hosts file is kept next to it (`hosts.pop_out.bak`) and deleted with them; if writing the hosts file fails, that copy is deleted when the hosts file is unchanged, and kept, so you can restore it, when it isn't. pop_OUT removes them when the session ends or when you quit, and **Remove the block** (in the window) or **Remove the network block** (in the tray menu) removes them at any time. If pop_OUT closes unexpectedly or the PC restarts, it removes them the next time it opens, unless it resumes that same session, which keeps the block until the session ends. Uninstalling, or running pop_OUT's `.exe` with `--clear-shield` (`pop-out-windows.exe --clear-shield` once installed), removes them too.
  - *Start with Windows*: adds a `pop_OUT` value under `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`; pop_OUT then starts in the tray. If you had switched it off in Task Manager, turning it on here also deletes the note that Windows keeps about it, a `pop_OUT` value under `…\Explorer\StartupApproved\Run`.
  - *Keyboard shortcuts* (off by default): registered with Windows' `RegisterHotKey`, so pop_OUT only learns that one of its own key combinations was pressed, never any other key.
  - *Windows notifications*: with the desktop pet hidden, nudges and good news come as Windows notifications, and a nudge can name the page you're on. pop_OUT removes a nudge when you answer it, go back to work, pause, stop, quit, reach your goal or show the desktop pet again. The notice that a distraction was put away stays when you go back to work: it goes when you answer it, pause, stop or quit, reach your goal or show the pet again, when a new nudge replaces it, or when Windows drops it. Quitting pop_OUT removes all of its notifications. Windows drops nudges from its notification center after 10 minutes, other messages after an hour, and all of them when the PC restarts.

### Linux

This is about version 0.4.0 and later. Version 0.3.0 was another app, which read and kept less: see [the policy of version 0.3.0](https://github.com/adnanbkz/pop_OUT/blob/v0.3.0/docs/PRIVACY.md#linux).

- **Reads:**
  - the app in front (the name it gives itself or, if that says nothing, its program's) and its window title, kept only in memory. The title tells it which site is open in a browser tab. Your desktop has to allow it: X11 does, and so do some Wayland desktops, such as Sway or labwc. GNOME and KDE on Wayland don't; there pop_OUT knows nothing about your apps, says so, and is a timer that you pause and resume yourself;
  - whether you're idle; whether the screen is locked; and when the computer sleeps or wakes, or you sign out. Your desktop tells it how long ago you last used the keyboard or the mouse, never which key;
  - whether a window fills the screen or your desktop is in *do not disturb*, so good news can wait;
  - when you open Profiles, the apps that are open right now (names and window titles), to show them in the app picker. That list isn't saved.
- **Keeps,** in `~/.local/share/io.github.adnanbkz.popout` (or under `$XDG_DATA_HOME`, if you set it), the same as on Windows, except for the network block, which it doesn't have. Only your user account can open these files:
  - `state.json`: settings, profiles, pets (imported pictures included), your last five tasks, your list of the day and the daily focus statistics, with what each one holds on Windows. Window and tab titles are never saved;
  - `state.json.bak`, a copy of it as it was before the last save, and, if `state.json` is ever damaged, that file kept aside (`state.corrupt-….json`);
  - `session.json`: the session in progress.

  WebKitGTK, which draws the app's window, keeps its own working files in the same folder. An empty file there, `open.lock`, is how pop_OUT notices that it is already open.

  If you had version 0.3.0, the first time the new one opens it moves your settings, your profiles, today's minutes and the session in progress into these files, and deletes the old ones (`settings.json` and `today.json`). An old one that is damaged, or that turns up when this version has already saved something, is kept aside like a damaged `state.json`.
- **For how long:** the same as on Windows. Statistics cover the last 60 days on which you focused, and a finished task goes after 7 days. `session.json` is deleted when the session ends (or as soon as your statistics can be saved, if they could not be then) or, if pop_OUT next opens more than an hour after it was last saved, once it has been added to your statistics. `state.json.bak` is replaced at every save, and a damaged file kept aside stays until you use **Delete my diary** or delete it yourself.
- **Never saved:** the reason you pick when you stop a session early.
- **To delete it:** Diary → **Delete my diary**, Pets → **Remove** and Profiles → **Delete profile** delete the same as on Windows, right away, from both `state.json` and `state.json.bak`. Uninstalling leaves the folder: see [Deleting your data](#deleting-your-data).
- **Permissions and changes to your computer:** it never asks for administrator rights. It asks what it needs of your own desktop, through connections that stay on your computer (X11 or Wayland, and the D-Bus message buses). These are optional, and each one is only there if your desktop allows it:
  - *Put it away* (on by default; choose *Just tell me* in Settings to turn it off): during a session, when you open something that your profile says distracts you, pop_OUT minimizes that window, or asks the app to close if you turned on *Close the app instead of minimizing it* (a browser is only minimized), and brings your work window back to the front.
  - *Start with the computer*: makes the file `~/.config/autostart/io.github.adnanbkz.popout.desktop` (or under `$XDG_CONFIG_HOME`), and deletes it when you turn it off.
  - *Shortcuts* (off by default, only on X11): pop_OUT only learns that one of its own key combinations was pressed, never any other key.
  - *Notifications*: when the pet is hidden or your desktop doesn't let it float, nudges and good news come as notifications, and a nudge can name the page you're on. pop_OUT takes them away at the same moments as on Windows: a nudge after 10 minutes at most, the others after an hour at most, and all of them when it closes. If it closes unexpectedly, they stay until you or your desktop clear them.

### macOS

- **Reads:**
  - the app in front (its name and its identifier, such as `com.apple.Safari`), kept only in memory. It never reads window titles, so a browser is one app to it, whatever page it shows;
  - whether you're idle; whether the screen is locked or the screen saver is on; and when the Mac sleeps or wakes, or you sign out. macOS tells it how long ago you last used the keyboard or the mouse, never which key. While a session is idle it is also told when the mouse is used (yes or no: no position), and asks every half a minute how long ago the last key was pressed;
  - whether the app in front fills the screen and keeps it on, as a film or a presentation does, so good news can wait;
  - when you open Profiles, the names of the apps that are open right now, to show them in the app picker. That list isn't saved.
- **Keeps,** in `~/Library/Application Support/io.github.adnanbkz.popout`, the same files as on Linux, with the same in them: `state.json`, `state.json.bak`, `session.json` and, if the main file is ever damaged, `state.corrupt-….json`. Only your user account can open them.

  macOS, whose WebKit draws the app's window, keeps its own working files under the same name in `~/Library/WebKit`, `~/Library/Caches` and `~/Library/Preferences`. While pop_OUT is open there is also an empty file in `/tmp`, so that a second copy notices.
- **For how long:** the same as on Linux.
- **Never saved:** the reason you pick when you stop a session early.
- **To delete it:** Diary → **Delete my diary**, Pets → **Remove** and Profiles → **Delete profile** delete the same as on Windows and Linux, right away, from both `state.json` and `state.json.bak`. Moving the app to the Trash leaves the folder: see [Deleting your data](#deleting-your-data).
- **Permissions and changes to your Mac:** it never asks for administrator rights, for *Accessibility* or for *Screen Recording*, and it doesn't have the network block. All of these are optional:
  - *Put it away* (on by default; choose *Just tell me* in Settings to turn it off): during a session, when you open an app that your profile says distracts you, pop_OUT hides it, or asks it to quit if you turned on *Close the app instead of hiding it* (a browser is only hidden), and brings your work app back to the front.
  - *Start with the computer*: makes the file `~/Library/LaunchAgents/io.github.adnanbkz.popout.plist`, and deletes it when you turn it off.
  - *Shortcuts* (off by default): pop_OUT only learns that one of its own key combinations was pressed, never any other key.
  - *Notifications*: with the pet hidden, macOS asks for your permission the first time there is something to say; if you say no, the pet comes out instead. A nudge can name the app you're in. pop_OUT takes them away as on Linux and, if it closed unexpectedly, the next time it opens.

### Android

- **Reads:**
  - which app is in front (Usage access), so the timer knows when you're in your work apps and the pet can nudge you. Without Usage access, sessions run as a clearly labelled timer only;
  - the apps on your phone that have a launcher icon (their names and icons), so you can pick them for a profile;
  - whether the screen is on, so the timer pauses while it's off.
- **Keeps,** in the app's private storage:
  - settings, profiles and imported pets (a picture is saved only when you tap **Bring it**; if pop_OUT closes while it saves, the unused picture is deleted the next time pop_OUT starts);
  - your tasks of the day: what you wrote, the day, when you finished it, and the time and sessions you gave it;
  - your diary: for each day, focus minutes, finished sessions, how many times a shield stepped in, and the names of the apps the pet asked you about, with how many times. Those can be apps on your Distractions or blocked lists and also apps on none of your lists. And a summary of your last session (task name, time, counts, your answer to "Did you finish it?", and which stretches were on task, off task or away, without app names);
  - while a session runs, that session (task, profile, progress, the minutes of each day, the name of the app in front, the app you allowed once and the apps you said are for the task), so it survives Android closing the app or a restart.
  - The reason you tap when you stop early only picks the pet's reply: it is not kept.

  If the data file can't be read at all, it is kept aside instead of overwritten, up to the three newest copies, and the pictures of imported pets stay with it. If only part of it is damaged, pop_OUT keeps the readable parts, and the next save drops the damaged part without keeping a copy.
- **For how long:** the diary, with the last session summary, is kept for 90 days, and a finished task for 7; older ones are deleted the next time you open pop_OUT or come back to it. A task still to do stays until you finish or delete it. A damaged file kept aside goes after 90 days too. There is no background job, so if you stop opening the app, they stay on the phone until you open it again or uninstall it. The running session is cleared when it ends.
- **To delete it:** Diary → **Delete my diary** deletes all its days, the finished tasks, the time on the ones still to do, the last session summary and what the running session had so far (its minutes, counts and stretches) from the phone's storage right away. That session goes on, so how far its clock has got stays until it ends. The tasks still to do stay on the list; you delete those there. It also removes the end-of-session notice if it is still in the notification list. **Delete my diary**, removing an imported pet and deleting a profile also delete the copies kept aside from a damaged data file. If the phone can't save the change (for example when its storage is full), pop_OUT tells you the diary wasn't deleted, so you can try again. Uninstalling deletes everything. Android's cloud backup and the copy to a new phone (device-to-device transfer) are both turned off for pop_OUT, so nothing it keeps leaves the phone.
- **Permissions:**
  - *Usage access*: to see which app is open.
  - *Display over other apps*: to show the floating pet and, with App Shield, to bring pop_OUT back when you open a blocked app.
  - *Notifications*: for the session notice, with buttons to take a break, resume or end; for the notices when a break or a session ends; for nudges when the pet can't be shown; and for App Shield, when pop_OUT can't come to the front.
  - *Foreground service*: keeps the session timer running while you use other apps; it shows as the session notice.
  - *VPN*, only for Full Shield, which the Google Play version does not have: a VPN that stays on your phone. The app has no internet permission and sends no traffic anywhere; it only takes the apps you chose offline or, in a profile without blocked apps, blocks the addresses you chose.
  - *Vibration*: for short taps you can feel.

### iOS *(not in the App Store yet)*

- **Reads:** nothing about which apps you use. With Screen Time, Apple gives pop_OUT anonymous tokens for the apps you choose, so it never learns which apps they are.
- **Keeps,** in the app's private storage:
  - settings, profiles (each with its own Screen Time picks, kept as Apple's anonymous tokens) and imported pets;
  - daily focus statistics (focus time and sessions) and a summary of your last session (task name and time);
  - the session in progress (task name, goal and time), so it survives iOS closing the app.

  If the data file can't be read at all, it is kept aside instead of overwritten, up to the three newest copies. If only part of it is damaged, pop_OUT keeps the readable parts, and the next save drops the damaged part without keeping a copy.
- **For how long:** statistics stay until you reset them or uninstall. Stopping or finishing a session removes it. If it reaches its goal while pop_OUT is closed, it is removed the next time pop_OUT runs: when you open it, or tap a button on its alert or Lock Screen. A picture of an imported pet that pop_OUT no longer lists is deleted the next time pop_OUT starts, or together with the copy kept aside from a damaged data file, if there is one.
- **To delete it:** Settings → **Reset statistics** erases the statistics and the last session summary. If no session is running, it also removes the finished session's card, pop_OUT's alerts in Notification Center and its Live Activity. If one is running, it keeps going, and only its focus after the reset is counted. The trash button in Profiles deletes a profile you made, with its Screen Time picks. Pressing and holding an imported pet in Pets deletes it, with its picture. Each of these also deletes, right away, the copies kept aside from a damaged data file, with the pictures only they used. If the iPhone can't save a change (for example when it is full), pop_OUT says so until a save works. Uninstalling deletes everything, damaged copies included.
- **Permissions:**
  - *Screen Time*: to shield the apps you chose. A small Screen Time monitor that iOS runs puts the shields back when a break ends and lifts them when the session ends, even if pop_OUT is closed.
  - *Notifications* and *Live Activities*: to show the timer, with buttons on the Lock Screen to take a break, resume or end the session, and to offer "5-min break" and "Another round" when a session ends.

### Website and demo

- The website is hosted on Vercel, and the downloads on GitHub. Both may log technical data such as IP addresses ([Vercel's privacy notice](https://vercel.com/legal/privacy-policy), [GitHub's privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement)). The website itself loads no fonts, scripts or images from anywhere else.
  - *What for:* to send you the page and to protect it from attacks. pop_OUT adds no analytics to it and doesn't use those records to find out who you are.
  - *Legal basis:* the legitimate interest in having a website that works and is safe (article 6.1.f of the GDPR).
  - *For how long, and where:* what each company says in its notice. Both are in the United States; Vercel says there that it follows the EU-U.S. Data Privacy Framework.
- If you pick a language on the website or in the demo, your browser remembers that one choice (`popout.lang`, in its local storage) so your next visit opens in it; clearing the site's data in your browser removes it. They save nothing else and set no cookies.
- To point you to the right download, the page checks which system your browser reports (Windows, Mac, Linux, ChromeOS, Android or iOS); that is never saved or sent.
- On a phone, **Share this page** opens your phone's own share menu. The page itself sends nothing.

## Things outside pop_OUT

- **Stores.** The Chrome Web Store, Firefox Add-ons, Google Play and the App Store have their own privacy policies.
- **Windows installer.** If your PC doesn't have Microsoft Edge WebView2, the installer downloads it from Microsoft. The app itself never goes online, and it starts WebView2 with its network closed and its crash reports kept on your PC: left alone, WebView2 asks Microsoft for its settings and its updates, and sends it a report when it crashes.
- **Your system.** Notifications are shown by your operating system, which may keep them in its notification list. Backups you make of your device (for example an iCloud backup of your iPhone, or a backup tool on your computer) can include pop_OUT's files, like any app's data. If pop_OUT itself crashes or stops responding, Windows can send Microsoft its own error report, as it does for any app: the program's name and version and, if Windows is set to send optional diagnostic data, also some of the program's memory, where your task or a window title can be. macOS can send Apple the details of the crash, only with your permission (*Share Mac Analytics*, in System Settings). On Linux it depends on yours: many keep on your computer a copy of the memory of a program that crashes, where your task or a window title can be too. Where systemd does it, it deletes the copy after a few days, or two weeks in its newer versions; Ubuntu asks you before it sends its report, unless you chose something else in its settings.

## Deleting your data

In the browser, on Android and on iOS, uninstalling pop_OUT deletes everything it saved on the device. What a [leaderboard with friends](#leaderboard-with-friends-browser-extension-only-optional) has is deleted by leaving its group, before uninstalling. An [account](#account-that-keeps-your-progress-browser-extension-only-optional) is deleted in Settings → Your account. On Windows, Linux and macOS the data folder can stay after uninstalling. On Windows, the setup `.exe`'s uninstaller deletes it if you tick *Delete the application data*; the `.msi` has no such option. To remove it yourself, delete the `io.github.adnanbkz.popout` folders: on Windows, in `%APPDATA%` and `%LOCALAPPDATA%`; on Linux, in `~/.local/share` (or `$XDG_DATA_HOME`, if you set it); on macOS, in `Application Support`, `WebKit` and `Caches` inside `~/Library`, and the file `io.github.adnanbkz.popout.plist` in `~/Library/Preferences`. If you used the `.msi` or the portable `.exe` and turned on *Start with Windows*, turn it off before you uninstall or delete the app, or delete the `pop_OUT` value under `HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run` afterwards. On Linux and macOS, if you turned on *Start with the computer*, turn it off before you uninstall, or delete afterwards the file that its section above names. Each app's section above also says what you can delete from inside the app.

## Children

pop_OUT is made for teenagers and adults, not for children under 13. It has no ads, purchases or chat. Without the leaderboard or an account it collects no personal data from anyone, so it doesn't ask for your age. Those two are only for people of 14 or older, and ask you to say so. In the leaderboard, the only thing made by other people is the nickname of the friends in your group.

## Who is behind pop_OUT, and your rights

pop_OUT is a personal project by **Adnan Boukhzar El Farouri** ([adnanbkz](https://github.com/adnanbkz) on GitHub, [adnaneeuu@gmail.com](mailto:adnaneeuu@gmail.com)), who is responsible for this policy and, where the law asks for one, is the *controller* of the data. It is free, and it sells nothing.

- **What the apps keep** is only on your device. Nobody else has it, Adnan included, so nobody can look it up, correct it or delete it for you: you do that in the app, as each section above explains.
- **What a leaderboard has** is on our server, and Adnan is the *controller* of it. You see it, correct it and delete it yourself in **Friends**. If you can't, write with your nickname and the code of your group.
- **What an account has** is on our server too, and Adnan is the *controller* of it. You see it, download it and delete it yourself in **Settings → Your account**. If you can't, write from the e-mail of the account.
- **If you write**, by an issue on GitHub or by e-mail, what you write is used only to answer you and to fix what you tell. The legal basis is the legitimate interest in answering (article 6.1.f of the GDPR). Issues are public: don't put personal data in them. You can delete what you wrote, or ask for it to be deleted.
- **Your rights.** The European data protection law (GDPR) and the Spanish one (*Ley Orgánica 3/2018*) let you ask to see your data, correct it, delete it, limit its use, take it with you or object to its use. It costs nothing: write by any of the ways in [Changes and contact](#changes-and-contact).
- **Complaints.** If you think that your data has not been handled well, you can complain to the authority of your country. In Spain it is the [Agencia Española de Protección de Datos](https://www.aepd.es).
- **No decisions about you.** Nothing here decides anything about you by itself, beyond when your pet calls you.
- **License.** pop_OUT is open source, under the [MIT license](https://github.com/adnanbkz/pop_OUT/blob/main/LICENSE), and comes without a warranty. That doesn't take away any right that the law gives you and that a license can't remove.

## Changes and contact

Any change to this policy is published in this file with a new date, and the full history is in the repository. Questions: [open an issue on GitHub](https://github.com/adnanbkz/pop_OUT/issues), where everybody can read it. For something private, or to use your rights, write to [adnaneeuu@gmail.com](mailto:adnaneeuu@gmail.com).

---

# Política de privacidad

*Última actualización: 26 de diciembre de 2026* · [English](#privacy-policy)

pop_OUT es un compañero de concentración gratuito y de código abierto. **Lo que haces se queda en tu dispositivo.** No hay analíticas, publicidad ni seguimiento, y nunca se vende nada. No necesitas una cuenta. Solo dos cosas de las apps se conectan a internet, las dos en la extensión del navegador y solo si tú las pides: la [clasificación con amigos](#clasificación-con-amigos-solo-en-la-extensión-del-navegador-opcional), que envía un apodo, tu mascota y tus minutos por día, y una [cuenta](#cuenta-que-guarda-tu-progreso-solo-en-la-extensión-del-navegador-opcional), que guarda tu correo y una copia de tu progreso. La web también está en internet: como en cualquier otra, la empresa que la aloja ve la dirección desde la que la visitas (mira [Web y demo](#web-y-demo)). Todo lo demás que pop_OUT sabe se queda en tu dispositivo, y puedes borrarlo cuando quieras.

Esta política cubre todas las apps de pop_OUT: la extensión del navegador, las apps de Windows, Linux y macOS, las de Android e iOS, y la web con su demo. El código es público, así que puedes comprobar cada afirmación: [github.com/adnanbkz/pop_OUT](https://github.com/adnanbkz/pop_OUT).

## En resumen

- pop_OUT solo lee lo que necesita para saber si estás en tu tarea: la pestaña o la app activa, y si estás ausente. Lo lee en tu dispositivo y nunca lo envía a ningún sitio.
- Si entras en una clasificación con amigos en la extensión del navegador, tu apodo, tu mascota y tus minutos por día van a un servidor en la Unión Europea, hasta que salgas.
- Si creas una cuenta en la extensión del navegador, tu correo y tu progreso (los números de tu diario, hasta dónde han llegado tus mascotas y tus logros) se guardan en ese servidor, hasta que los borres.
- No guarda historial de navegación, títulos de ventana ni las teclas que pulsas en otras apps (en Windows, un informe de fallos que se queda en tu PC hasta que pop_OUT se vuelve a abrir puede contener el título de una ventana: ver su sección). Cuando una app cuenta distracciones, solo guarda el nombre de la app o la web y cuántas veces, como se explica abajo.
- Cada app guarda tus ajustes y algunas cifras de foco en tu dispositivo. La sesión en curso se borra al terminar (la extensión del navegador guarda una terminada, sin las webs que visitaste, hasta que empiezas otra o reinicias el navegador).
- Al desinstalar se borra todo lo que hay en tu dispositivo, salvo en Windows, Linux y macOS, donde la carpeta de datos puede quedarse (ver [Borrar tus datos](#borrar-tus-datos)). Para borrar lo que tenga una clasificación, sal antes de su grupo. Una cuenta se queda hasta que la borras.

## Qué lee, guarda y borra cada app

### Extensión del navegador (Chrome, Edge, Brave, Firefox)

- **Lee, mientras hay una sesión:** la dirección de la pestaña activa, para compararla con las dos listas de tu perfil (lo que va con la tarea y lo que te distrae); si la ventana del navegador está delante; y si estás inactivo. El popup también lee la dirección de la pestaña activa cada vez que lo abres, y *Probar* en Ajustes lee las direcciones de las pestañas de tu ventana, para mostrar la prueba en la última página web que usaste. Cuando un aviso o «Llévame de vuelta» lo necesita, la extensión también lee la dirección de la última pestaña en la que trabajaste, para comprobar que sigue en una web permitida. Ninguna de estas direcciones se guarda. No puede ver las ventanas de incógnito o privadas salvo que lo permitas en los ajustes de extensiones del navegador.
- **Guarda,** en el almacenamiento local de la extensión en este dispositivo (nunca se sincroniza):
  - tus ajustes, perfiles y mascotas importadas, el perfil y la duración que usaste la última vez, y qué avisos has visto ya (la tarjeta de bienvenida, el de incógnito, la novedad de las mascotas);
  - tu lista del día: cada tarea como la escribiste, su día, si está hecha, los minutos de foco y las sesiones que llevó, y el perfil y la duración que usaste con ella la última vez. Una tarea hecha se borra sola a los 7 días; una pendiente se queda hasta que la acabas o la quitas de la lista;
  - la sesión en curso: tarea, objetivo y tiempo, cuánto de ese tiempo es de cada día, qué perfil usa y una copia de las listas de ese perfil, para que siga funcionando si borras el perfil. Mientras dura, también guarda los nombres de las webs que te distraen y cuántas veces las abres, para que la mascota te avise de una a la que vuelves una y otra vez; cuánto llevas fuera de la tarea y cuántos avisos ha habido; las webs que permitiste solo para esta sesión; y dos pestañas (solo sus números, nunca lo que contienen): la última en la que trabajaste, para «Llévame de vuelta», y aquella en la que la mascota espera una respuesta, con la web por la que pregunta, para quitar la pregunta cuando ya no tiene sentido;
  - totales diarios para el diario: tiempo de foco, sesiones, objetivos cumplidos, avisos y regresos. Solo números, nunca nombres de webs ni tareas;
  - de cada mascota que ha trabajado contigo, cuánto tiempo de foco llevas a su lado y a cuál de sus tres formas ha llegado. No lleva fechas ni tareas, y no se borra a los 14 días, porque la mascota lo necesita para evolucionar. Si cambias de mascota durante una sesión, la parte de cada una se guarda aparte hasta que la sesión acaba.
  - Cuando dejas una tarea, la mascota pregunta por qué. Tu respuesta solo elige lo que ella contesta: no se guarda en ningún sitio.
- **Durante cuánto tiempo:** los nombres de las webs que te distraen, las webs permitidas en la sesión y las dos pestañas se borran al cumplir el objetivo o al parar. Al parar se borra toda la sesión; una terminada, con su copia de las listas del perfil, se borra cuando respondes a «¿Has acabado?», cuando empiezas otra sesión o la próxima vez que se abre el navegador. Una que dejaste a medias más de 12 horas antes de abrirse el navegador también se borra entonces, y sus minutos pasan a los totales del día en que trabajaste. Los totales diarios se guardan 14 días; los días más antiguos se borran al abrir el navegador o actualizarse la extensión, al abrir el popup y cuando una sesión se suma a los totales.
- **Para borrarlo:** Ajustes → Diario → **Borrar mi diario** borra los totales diarios, las tareas hechas, el tiempo de foco con cada mascota y los minutos que llevaba la sesión en curso. Una mascota que ya ha evolucionado conserva su forma. Al borrar un perfil, su nombre desaparece también de tus tareas. Al quitar la extensión se borra todo lo que guardó.
- **Permisos:**
  - *Pestañas* y *acceso a sitios*: para ver la dirección de la pestaña activa y dibujar tu mascota en la página.
  - *Inactividad*: para pausar cuando te alejas.
  - *Alarmas*: para despertar solo cuando toca algo (el siguiente minuto del temporizador, un aviso, el final de un descanso, una pregunta a los 15 minutos de pausa) en vez de estar siempre en marcha.
  - *Notificaciones*: un mensaje cuando la mascota no se puede dibujar en una página, o cuando cumples el objetivo o un hito con el navegador en segundo plano.
  - *Scripting*: para poner el pequeño script de la mascota en la página en la que estás cuando aparece. Ese script solo dibuja la mascota y su bocadillo, escucha la tecla Esc para cerrarlo y pregunta al navegador si algo de la página lo está tapando: mientras lo tape, sus respuestas no cuentan, para que una página no pueda engañarte y hacerte dar una. Chrome y Edge pueden saberlo. En un navegador que no puede, como Firefox, el bocadillo no lleva los botones que terminan la sesión o cambian un perfil: esos están en la ventana que se abre con el icono de pop_OUT. El script no lee lo que hay en la página.
  - *Almacenamiento*: para guardar en tu dispositivo los datos de arriba.

### Clasificación con amigos (solo en la extensión del navegador, opcional)

Esta parte de pop_OUT se conecta a internet. Está apagada hasta que entras en **Amigos**, en la extensión, dices que aceptas y creas un grupo o entras en uno. Hasta entonces, nada de lo que dice esta sección ocurre.

- **Envía y guarda, en nuestro servidor:**
  - el apodo que escribes y cuál de nuestras mascotas tienes (si trajiste una tuya, va la primera de las nuestras en su lugar: ni su nombre ni su imagen);
  - tus minutos de concentración de cada día, desde el lunes de la semana en que entraste;
  - en qué grupo estás, el momento en que entraste y el último día que se conectó tu extensión;
  - una huella (SHA-256) de un secreto al azar que crea tu navegador, para saber que eres tú. No pide correo, contraseña ni cuenta.

  Nunca envía tus tareas, tus perfiles, las webs que visitas, tus avisos ni lo que te distrajo.
- **Cuándo:** al terminar una sesión, al borrar tu diario y cuando abres o actualizas la clasificación o cambias allí tu apodo. Mientras corre una sesión no se envía nada.
- **Quién lo ve:** la gente de tu grupo (20 como mucho) ve tu apodo, tu mascota y tus minutos de esta semana y de la pasada. Quien tenga el código del grupo puede entrar, así que dáselo solo a tus amigos. Adnan puede verlo porque lleva el servidor. Nadie más: no se vende, no se usa para publicidad y no se da a nadie.
- **Dónde:** en una base de datos de [Supabase](https://supabase.com/privacy), que trabaja para pop_OUT como *encargado del tratamiento*, en un centro de datos de la Unión Europea. Como cualquier servidor, ve también la dirección (IP) desde la que te conectas y la guarda en sus registros técnicos. Nosotros podemos verlos alrededor de un día; Supabase puede guardar su propia copia más tiempo, y como mucho un año después de cerrar el proyecto. Supabase tiene empresas en Singapur y en Estados Unidos; si alguna tiene que acceder a los datos, por ejemplo para dar soporte, lo hace con las cláusulas contractuales tipo de la Comisión Europea.
- **Para qué y con qué base legal:** para enseñarte la clasificación que pides, con tu consentimiento (artículo 6.1.a del RGPD). Puedes retirarlo cuando quieras saliendo del grupo; lo hecho antes sigue siendo lícito. Los registros técnicos son para la seguridad del servidor (interés legítimo, artículo 6.1.f).
- **Durante cuánto tiempo:** los minutos de cada día, unas dos semanas. También se borra todo lo de quien lleve 180 días sin que su extensión se conecte. Esta limpieza se hace cuando alguien usa la clasificación.
- **Para borrarlo:** Amigos → **Salir del grupo** borra todo lo tuyo del servidor al momento. **Borrar mi diario** también borra allí tus minutos. Si en ese momento no hay conexión, se borran la próxima vez que la extensión se conecte. **Sal del grupo antes de desinstalar la extensión**: una vez desinstalada ya no puede pedir nada, y lo tuyo se queda hasta que pasen los 180 días, salvo que nos escribas con tu apodo y el código del grupo.
- **Se guarda en tu navegador:** el apodo, el código del grupo, la semana en que entraste y el secreto. Al salir del grupo se borran.
- **Edad:** tienes que tener 14 años o más, la edad a la que la ley española te deja aceptar por tu cuenta. Si en tu país se pide más, necesitas el permiso de tus padres.

### Cuenta que guarda tu progreso (solo en la extensión del navegador, opcional)

Una cuenta guarda en internet una copia de tu progreso, para que no lo pierdas si cambias de navegador o desinstalas pop_OUT. Está apagada hasta que entras en **Ajustes → Tu cuenta**, escribes tu correo y dices que aceptas. Sin cuenta todo funciona igual, y nada de lo que dice esta sección ocurre.

- **Envía y guarda, en nuestro servidor:**
  - tu correo electrónico, para enviarte el código con el que entras. No hay contraseña;
  - los números de tu diario de cada día: tiempo de foco, sesiones, objetivos cumplidos, avisos y regresos;
  - de cada mascota que ha trabajado contigo, su identificador, cuánto tiempo de foco llevas a su lado y a qué forma ha llegado. De una mascota que trajiste tú, nada;
  - tus logros: cuáles tienes y los números que cuentan (tiempo de foco, sesiones, días, la sesión más larga y las sesiones sin avisos);
  - un número al azar por cada navegador en el que has entrado, para sumarlos sin contar nada dos veces, y cuándo se conectó por última vez;
  - cuándo creaste la cuenta y cuándo has entrado, con la dirección (IP) y el tipo de navegador desde los que lo hiciste.

  Nunca envía tus tareas, tus perfiles, las webs que visitas, lo que te distrajo ni las imágenes que trajiste.
- **Cuándo:** al pedir el código y entrar, al terminar una sesión, al abrir el navegador, al borrar tu diario y cuando abres tu cuenta, la guardas, la descargas o la borras. Mientras corre una sesión no se envía nada.
- **Quién lo ve:** tú. Adnan puede verlo porque lleva el servidor. Nadie más: no se vende, no se usa para publicidad y no se da a nadie. Tu correo es solo para los códigos: no enviamos novedades. La cuenta y la clasificación no están unidas: tus amigos no ven tu correo.
- **Dónde:** en la misma base de datos que la clasificación, en [Supabase](https://supabase.com/privacy), en un centro de datos de la Unión Europea. Lo que dice esa sección sobre Supabase, sus registros técnicos y sus empresas de fuera de la Unión vale también aquí. Los correos con el código los envía [Brevo](https://www.brevo.com/legal/privacypolicy/), una empresa francesa. Las dos trabajan para pop_OUT como *encargadas del tratamiento*.
- **Para qué y con qué base legal:** para guardar el progreso que nos pides que guardemos, con tu consentimiento (artículo 6.1.a del RGPD). Puedes retirarlo cuando quieras borrando la cuenta; lo hecho antes sigue siendo lícito. Los registros de quién ha entrado y desde dónde son para la seguridad de las cuentas (interés legítimo, artículo 6.1.f).
- **Durante cuánto tiempo:** mientras tengas la cuenta, salvo esto:
  - los números de cada día, unas dos semanas;
  - la dirección y el navegador de cada entrada, hasta que cierras la sesión en ese navegador;
  - las notas sobre quién ha entrado que tiene nuestra base de datos, 30 días, y la nota de Brevo de cada correo que envió (tu dirección y la hora), un mes;
  - un correo que pidió un código y nunca lo usó, alrededor de un día;
  - una cuenta que lleva dos años sin conectarse se borra.

  Esta limpieza se hace cuando alguien usa una cuenta.
- **Para borrarlo:** Ajustes → Tu cuenta → **Borrar** borra del servidor tu correo y todo lo demás al momento. **Borrar mi diario** también borra allí sus números, en todos los navegadores; si en ese momento no hay conexión, se borran la próxima vez que la extensión se conecte. **Desinstalar la extensión no borra la cuenta**, porque guardar tu progreso en ese caso es para lo que sirve. Para borrarla después, vuelve a instalarla y entra, o escríbenos desde ese mismo correo.
- **Para llevártelo:** Ajustes → Tu cuenta → **Descargar** te da un archivo con todo lo que el servidor tiene de ti.
- **Se guarda en tu navegador:** tu correo, las claves que mantienen la sesión abierta y lo que vino de tus otros navegadores. Al cerrar la sesión se borran los dos primeros. Lo tercero se queda, con el número al azar de la cuenta, para no contar nada dos veces si vuelves; se borra al borrar la cuenta o al quitar la extensión.
- **Edad:** tienes que tener 14 años o más, la edad a la que la ley española te deja aceptar por tu cuenta. Si en tu país se pide más, necesitas el permiso de tus padres.

### Windows

- **Lee:**
  - la app que está delante (el nombre y la ruta de su programa) y el título de su ventana, solo en memoria (un informe de fallos de WebView2 puede contener una copia, ver abajo). El título le dice qué web está abierta en una pestaña;
  - si estás inactivo; cuándo tu PC entra en suspensión, se reactiva o se desbloquea; y, solo mientras una sesión está inactiva, si el ratón se ha movido (sí o no: sin posición ni teclas);
  - si el PC está bloqueado, si hay una presentación o si tienes delante una app o un juego a pantalla completa (la señal de «ocupado» de Windows), para que las buenas noticias esperen;
  - cuando abres Perfiles, las apps que están abiertas en ese momento (nombre y ruta del programa, y título de la ventana), para mostrarlas en el selector de apps. Esa lista no se guarda (un informe de fallos de WebView2 puede contener una parte, ver abajo).
- **Guarda,** en tu carpeta de usuario (`%APPDATA%\io.github.adnanbkz.popout`):
  - ajustes, perfiles, mascotas (con las imágenes importadas) y tus últimas cinco tareas (el nombre que escribiste, el perfil y la duración), para que el cuadro de tarea te las sugiera y la bandeja pueda volver a empezar las tres últimas;
  - tu lista del día: cada tarea como la escribiste, su día, si está hecha, los minutos de foco y las sesiones que llevó, y el perfil y la duración que usaste con ella la última vez. Una tarea hecha se borra sola a los 7 días; una pendiente se queda hasta que la acabas o la quitas de la lista;
  - estadísticas diarias de foco: minutos, sesiones terminadas, avisos y cuántas veces algo te distrajo. Cada distracción se cuenta con el nombre del programa (por ejemplo Discord), una web conocida (por ejemplo YouTube) o una entrada de tus propias listas. Cualquier otra página cuenta como «Otros sitios web», y las demás apps de la Store como «Otras apps». pop_OUT nunca guarda los títulos de ventanas y pestañas (un informe de fallos de WebView2 puede contener uno, ver abajo);
  - de cada mascota que ha trabajado contigo, cuánto tiempo de foco llevas a su lado y a cuál de sus tres formas ha llegado, sin fechas ni tareas. No se borra a los 60 días, porque la mascota lo necesita para evolucionar. Si cambias de mascota durante una sesión, la parte de cada una se guarda aparte hasta que la sesión acaba;
  - la sesión en curso, en su propio archivo (`session.json`): tarea, perfil, objetivo, tiempo, los recuentos de distracciones de arriba, las apps y webs conocidas que permitiste en esa sesión, y una línea de tiempo de estados y su duración. Así se puede retomar tras un cierre inesperado, un reinicio o una actualización;
  - una copia del archivo principal (`state.json`, todo lo de arriba salvo la sesión) tal como estaba antes del último guardado (`state.json.bak`; justo después de uno de los borrados de abajo, una copia del archivo nuevo) y, si el archivo principal se daña, ese archivo apartado (`state.corrupt-….json`) en lugar de sobrescrito;
  - solo mientras el Bloqueo de red está activo, una nota de lo que está bloqueado (`shield_receipt.json`); y, mientras Windows muestra la petición de administrador para activarlo, la lista que se aplica (`shield_pending_plan.json`), que se borra justo después (si pop_OUT se cierra durante esa petición, se borra la próxima vez que se abre pop_OUT).

  Microsoft Edge WebView2, que dibuja la ventana de la app, guarda sus propios archivos de trabajo en `%LOCALAPPDATA%\io.github.adnanbkz.popout`. Si una parte falla y se cierra, escribe ahí un informe de fallos con una copia de parte de su memoria. En esa copia pueden estar tu tarea y cosas que pop_OUT nunca guarda, como el título de una ventana o por qué dejaste una sesión. Ese informe no se envía a nadie. pop_OUT borra estos informes cada vez que se abre, y **Borrar mi diario** también los borra. Si Windows no le deja borrar alguno, porque otro programa lo está usando, se borra la próxima vez.
- **Durante cuánto tiempo:** las estadísticas cubren los últimos 60 días en los que te concentraste; los días más antiguos se borran. `session.json` se borra al terminar la sesión o, si entonces no se pudieron guardar tus estadísticas (con el disco lleno, por ejemplo), en cuanto se pueda. Si pop_OUT se vuelve a abrir más de una hora después de guardar la sesión por última vez, la sesión se suma a tus estadísticas y el archivo se borra. Un `session.json` sobrante sin nada que retomar (una sesión ya sumada o una terminada) se borra al abrir pop_OUT. La nota del bloqueo se borra al quitar el bloqueo. `state.json.bak` se reemplaza en cada guardado que encuentra un `state.json` legible. Un archivo dañado apartado se queda hasta que uses **Borrar mi diario** o lo borres tú. Si guardar `state.json`, `session.json` o la nota del bloqueo (`shield_receipt.json`) falla o se interrumpe, su archivo temporal (`….tmp`) se borra al momento, o la próxima vez que se abre pop_OUT.
- **Nunca se guarda:** el motivo que eliges al dejar una sesión antes de tiempo. Solo decide qué te contesta la mascota.
- **Para borrarlo:** Diario → **Borrar mi diario** borra al momento las estadísticas, los nombres de tareas recientes, las tareas hechas y el tiempo de foco con cada mascota, tanto de `state.json` como de `state.json.bak`, y borra cualquier archivo dañado apartado. Una mascota que ya ha evolucionado conserva su forma. Las tareas pendientes se quedan en tu lista, sin sus minutos. Una sesión en curso conserva su tarea y su avance hacia el objetivo, pero sus recuentos de distracciones y su línea de tiempo también se borran, y solo suma a tus estadísticas lo que venga después del reinicio. Quitar una mascota importada (Mascotas → **Quitar**) o un perfil (Perfiles → **Borrar perfil**) también lo borra al momento, nombre incluido, de `state.json` y de `state.json.bak`. Un archivo dañado apartado se queda entonces, porque puede ser tu única copia de tus datos. Si Windows no puede guardar el cambio (por ejemplo, con el disco lleno o si otro programa tiene los archivos abiertos), pop_OUT te avisa, lo vuelve a intentar en el siguiente guardado y una vez más al salir; si ninguno funciona, los datos borrados pueden seguir ahí cuando vuelvas a abrir pop_OUT. Al desinstalar pueden quedar datos: ver [Borrar tus datos](#borrar-tus-datos).
- **Permisos y cambios en tu PC, todos opcionales:**
  - *Apartarla* (activado por defecto; elige *Solo avisar* en Ajustes para quitarlo): durante una sesión, si abres una app o una web que tu perfil tiene como distracción, pop_OUT minimiza esa ventana, o le pide a la app que se cierre si activaste *Cerrar la app en vez de minimizarla* (un navegador solo se minimiza), y vuelve a poner delante tu ventana de trabajo.
  - *Cortarle también la red* (en Ajustes): con tu permiso de administrador añade líneas temporales al archivo *hosts* de Windows y reglas al cortafuegos para bloquear las webs y direcciones que elegiste. Mientras están activas, se guarda una copia de tu archivo hosts anterior junto a él (`hosts.pop_out.bak`), que se borra con ellas; si falla la escritura del archivo hosts, esa copia se borra si el archivo hosts no cambió, y se guarda para que puedas restaurarlo si cambió. pop_OUT las quita al terminar la sesión o al salir, y **Quitar el bloqueo** (en la ventana) o **Quitar el bloqueo de red** (en el menú de la bandeja) las quita en cualquier momento. Si pop_OUT se cierra de forma inesperada o el PC se reinicia, las quita la próxima vez que se abre, salvo que retome esa misma sesión, que mantiene el bloqueo hasta que termina. Desinstalar, o ejecutar el `.exe` de pop_OUT con `--clear-shield` (`pop-out-windows.exe --clear-shield` si está instalado), también las quita.
  - *Arrancar con Windows*: añade un valor `pop_OUT` en `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`; pop_OUT arranca entonces en la bandeja. Si lo habías apagado en el Administrador de tareas, al encenderlo aquí se borra también la nota que guarda Windows, un valor `pop_OUT` en `…\Explorer\StartupApproved\Run`.
  - *Atajos de teclado* (desactivados por defecto): se registran con `RegisterHotKey` de Windows, así que pop_OUT solo sabe que se pulsó una de sus propias combinaciones, nunca otras teclas.
  - *Notificaciones de Windows*: con la mascota de escritorio oculta, los avisos y las buenas noticias llegan como notificaciones de Windows, y un aviso puede nombrar la página en la que estás. pop_OUT quita un aviso cuando lo respondes, vuelves al trabajo, pausas, paras, sales, cumples el objetivo o vuelves a mostrar la mascota de escritorio. El aviso de que se ha apartado una distracción se queda aunque vuelvas al trabajo: se va cuando lo respondes, pausas, paras o sales, cumples el objetivo o vuelves a mostrar la mascota, cuando un aviso nuevo lo sustituye o cuando Windows lo quita. Al salir de pop_OUT se quitan todas sus notificaciones. Windows quita los avisos de su centro de notificaciones a los 10 minutos, los demás mensajes a la hora, y todos al reiniciar el PC.

### Linux

Aquí se habla de la versión 0.4.0 y las siguientes. La 0.3.0 era otra app, que leía y guardaba menos: ver [la política de la versión 0.3.0](https://github.com/adnanbkz/pop_OUT/blob/v0.3.0/docs/PRIVACY.md#linux-1).

- **Lee:**
  - la app que está delante (el nombre que se da ella misma o, si no dice nada, el de su programa) y el título de su ventana, solo en memoria. El título le dice qué web está abierta en una pestaña. Tu escritorio tiene que permitirlo: X11 lo hace, y también algunos escritorios Wayland, como Sway o labwc. GNOME y KDE en Wayland no; ahí pop_OUT no sabe nada de tus apps, te lo dice y es un temporizador que pausas y reanudas tú;
  - si estás inactivo; si la pantalla está bloqueada; y cuándo el ordenador entra en suspensión o se reactiva, o cierras la sesión del ordenador. Tu escritorio le dice cuánto hace que usaste el teclado o el ratón, nunca qué tecla;
  - si una ventana ocupa toda la pantalla o tu escritorio está en *no molestar*, para que las buenas noticias esperen;
  - cuando abres Perfiles, las apps que están abiertas en ese momento (nombres y títulos de ventana), para mostrarlas en el selector de apps. Esa lista no se guarda.
- **Guarda,** en `~/.local/share/io.github.adnanbkz.popout` (o dentro de `$XDG_DATA_HOME`, si lo has definido), lo mismo que en Windows, salvo lo del bloqueo de red, que no tiene. Solo tu cuenta de usuario puede abrir estos archivos:
  - `state.json`: ajustes, perfiles, mascotas (con las imágenes importadas), tus últimas cinco tareas, tu lista del día y las estadísticas diarias de foco, con lo mismo que lleva cada cosa en Windows. Los títulos de ventanas y pestañas nunca se guardan;
  - `state.json.bak`, una copia de ese archivo tal como estaba antes del último guardado, y, si `state.json` se daña, ese archivo apartado (`state.corrupt-….json`);
  - `session.json`: la sesión en curso.

  WebKitGTK, que dibuja la ventana de la app, guarda sus propios archivos de trabajo en la misma carpeta. Un archivo vacío de esa carpeta, `open.lock`, le sirve a pop_OUT para saber que ya está abierto.

  Si tenías la versión 0.3.0, la primera vez que se abre la nueva pasa a estos archivos tus ajustes, tus perfiles, los minutos de hoy y la sesión en curso, y borra los antiguos (`settings.json` y `today.json`). Si uno está dañado, o aparece cuando esta versión ya ha guardado algo, se aparta igual que un `state.json` dañado.
- **Durante cuánto tiempo:** lo mismo que en Windows. Las estadísticas cubren los últimos 60 días en los que te concentraste, y una tarea hecha se va a los 7 días. `session.json` se borra al terminar la sesión (o en cuanto se puedan guardar tus estadísticas, si entonces no se pudo) o, si pop_OUT se vuelve a abrir más de una hora después de guardarla por última vez, en cuanto se suma a tus estadísticas. `state.json.bak` se reemplaza en cada guardado, y un archivo dañado apartado se queda hasta que uses **Borrar mi diario** o lo borres tú.
- **Nunca se guarda:** el motivo que eliges al dejar una sesión antes de tiempo.
- **Para borrarlo:** Diario → **Borrar mi diario**, Mascotas → **Quitar** y Perfiles → **Borrar perfil** borran lo mismo que en Windows, al momento, tanto de `state.json` como de `state.json.bak`. Al desinstalar, la carpeta se queda: ver [Borrar tus datos](#borrar-tus-datos).
- **Permisos y cambios en tu ordenador:** nunca pide permisos de administrador. Lo que necesita se lo pregunta a tu propio escritorio, por conexiones que no salen de tu ordenador (X11 o Wayland, y los buses de mensajes D-Bus). Todo esto es opcional, y cada cosa solo está si tu escritorio la permite:
  - *Apartarla* (activado por defecto; elige *Solo avisar* en Ajustes para quitarlo): durante una sesión, si abres algo que tu perfil tiene como distracción, pop_OUT minimiza esa ventana, o le pide a la app que se cierre si activaste *Cerrar la app en vez de minimizarla* (un navegador solo se minimiza), y vuelve a poner delante tu ventana de trabajo.
  - *Arrancar con el ordenador*: crea el archivo `~/.config/autostart/io.github.adnanbkz.popout.desktop` (o dentro de `$XDG_CONFIG_HOME`), y lo borra cuando lo desactivas.
  - *Atajos de teclado* (desactivados por defecto, solo en X11): pop_OUT solo sabe que se pulsó una de sus propias combinaciones, nunca otras teclas.
  - *Notificaciones*: cuando la mascota está escondida o tu escritorio no la deja flotar, los avisos y las buenas noticias llegan como notificaciones, y un aviso puede nombrar la página en la que estás. pop_OUT las quita en los mismos momentos que en Windows: un aviso, como mucho a los 10 minutos; las demás, como mucho a la hora; y todas al cerrarse. Si se cierra de forma inesperada, se quedan hasta que las quitéis tú o tu escritorio.

### macOS

- **Lee:**
  - la app que está delante (su nombre y su identificador, como `com.apple.Safari`), solo en memoria. Nunca lee los títulos de las ventanas, así que para ella un navegador es una sola app, muestre la página que muestre;
  - si estás inactivo; si la pantalla está bloqueada o con el salvapantallas; y cuándo el Mac entra en reposo o se reactiva, o cierras la sesión del ordenador. macOS le dice cuánto hace que usaste el teclado o el ratón, nunca qué tecla. Mientras una sesión está inactiva también se entera de que se usa el ratón (sí o no: sin posición), y pregunta cada medio minuto cuánto hace que se pulsó la última tecla;
  - si la app que está delante ocupa toda la pantalla y no deja que se apague, como una película o una presentación, para que las buenas noticias esperen;
  - cuando abres Perfiles, los nombres de las apps que están abiertas en ese momento, para mostrarlas en el selector de apps. Esa lista no se guarda.
- **Guarda,** en `~/Library/Application Support/io.github.adnanbkz.popout`, los mismos archivos que en Linux, con lo mismo dentro: `state.json`, `state.json.bak`, `session.json` y, si el archivo principal se daña, `state.corrupt-….json`. Solo tu cuenta de usuario puede abrirlos.

  macOS, cuyo WebKit dibuja la ventana de la app, guarda sus propios archivos de trabajo con el mismo nombre en `~/Library/WebKit`, `~/Library/Caches` y `~/Library/Preferences`. Mientras pop_OUT está abierto hay además un archivo vacío en `/tmp`, para que una segunda copia se dé cuenta.
- **Durante cuánto tiempo:** lo mismo que en Linux.
- **Nunca se guarda:** el motivo que eliges al dejar una sesión antes de tiempo.
- **Para borrarlo:** Diario → **Borrar mi diario**, Mascotas → **Quitar** y Perfiles → **Borrar perfil** borran lo mismo que en Windows y Linux, al momento, tanto de `state.json` como de `state.json.bak`. Al mover la app a la Papelera, la carpeta se queda: ver [Borrar tus datos](#borrar-tus-datos).
- **Permisos y cambios en tu Mac:** nunca pide permisos de administrador, ni el de *Accesibilidad*, ni el de *Grabación de pantalla*, y no tiene el bloqueo de red. Todo esto es opcional:
  - *Apartarla* (activado por defecto; elige *Solo avisar* en Ajustes para quitarlo): durante una sesión, si abres una app que tu perfil tiene como distracción, pop_OUT la oculta, o le pide que se cierre si activaste *Cerrar la app en vez de ocultarla* (un navegador solo se oculta), y vuelve a poner delante tu app de trabajo.
  - *Arrancar con el ordenador*: crea el archivo `~/Library/LaunchAgents/io.github.adnanbkz.popout.plist`, y lo borra cuando lo desactivas.
  - *Atajos de teclado* (desactivados por defecto): pop_OUT solo sabe que se pulsó una de sus propias combinaciones, nunca otras teclas.
  - *Notificaciones*: con la mascota escondida, macOS te pide permiso la primera vez que hay algo que decir; si dices que no, sale la mascota en su lugar. Un aviso puede nombrar la app en la que estás. pop_OUT las quita igual que en Linux y, si se cerró de forma inesperada, la próxima vez que se abre.

### Android

- **Lee:**
  - qué app está delante (acceso de uso), para que el temporizador sepa cuándo estás en tus apps de trabajo y la mascota pueda avisarte. Sin acceso de uso, las sesiones funcionan como un simple temporizador, indicado claramente;
  - las apps de tu teléfono que tienen icono en el menú de apps (su nombre e icono), para que puedas elegirlas en un perfil;
  - si la pantalla está encendida, para que el temporizador se pause mientras está apagada.
- **Guarda,** en el almacenamiento privado de la app:
  - ajustes, perfiles y mascotas importadas (una imagen solo se guarda cuando tocas **Traerla**; si pop_OUT se cierra mientras la guarda, la imagen sin usar se borra la próxima vez que se abre pop_OUT);
  - tus tareas del día: lo que escribiste, el día, cuándo la terminaste, y el tiempo y las sesiones que le dedicaste;
  - tu diario: de cada día, los minutos de foco, las sesiones terminadas, cuántas veces actuó un escudo y el nombre de las apps por las que te preguntó la mascota, con cuántas veces. Pueden ser apps de tus listas de distracciones o bloqueadas y también apps que no están en ninguna lista. Y un resumen de tu última sesión (tarea, tiempo, recuentos, tu respuesta a si la terminaste, y qué ratos estuviste en la tarea, fuera de ella o sin el móvil, sin nombres de apps);
  - mientras hay una sesión en curso, esa sesión (tarea, perfil, progreso, los minutos de cada día, el nombre de la app que está delante, la app que permitiste una vez y las que dijiste que son para la tarea), para que sobreviva a que Android cierre la app o a un reinicio.
  - El motivo que tocas al dejarlo antes de tiempo solo elige la respuesta de la mascota: no se guarda.

  Si el archivo de datos no se puede leer en absoluto, se aparta en lugar de sobrescribirse, hasta las tres copias más recientes, y las imágenes de las mascotas importadas se quedan con él. Si solo se daña una parte, pop_OUT conserva lo que se puede leer, y al guardar de nuevo descarta la parte dañada sin guardar ninguna copia.
- **Durante cuánto tiempo:** el diario, con el resumen de la última sesión, se guarda 90 días, y una tarea terminada, 7; lo más antiguo se borra la próxima vez que abres pop_OUT o vuelves a él. Una tarea pendiente se queda hasta que la terminas o la borras. Un archivo dañado apartado también se borra a los 90 días. No hay ninguna tarea en segundo plano, así que si dejas de abrir la app, se quedan en el teléfono hasta que la vuelvas a abrir o la desinstales. La sesión en curso se borra al terminar.
- **Para borrarlo:** Diario → **Borrar mi diario** borra al momento del almacenamiento del teléfono todos sus días, las tareas terminadas, el tiempo de las pendientes, el resumen de la última sesión y lo que llevaba la sesión en curso (sus minutos, recuentos y ratos). Esa sesión sigue, así que por dónde va su reloj se queda hasta que termina. Las tareas pendientes siguen en la lista; esas se borran allí. También quita el aviso de fin de sesión si sigue en la lista de notificaciones. **Borrar mi diario**, quitar una mascota importada y borrar un perfil borran también las copias apartadas de un archivo de datos dañado. Si el teléfono no puede guardar el cambio (por ejemplo, con el almacenamiento lleno), pop_OUT te dice que el diario no se borró, para que lo vuelvas a intentar. Al desinstalar se borra todo. La copia de seguridad en la nube de Android y la copia a un teléfono nuevo (transferencia entre dispositivos) están desactivadas para pop_OUT, así que nada de lo que guarda sale del teléfono.
- **Permisos:**
  - *Acceso de uso*: para ver qué app está abierta.
  - *Mostrar sobre otras apps*: para la mascota flotante y, con el Escudo Apps, para volver a pop_OUT cuando abres una app bloqueada.
  - *Notificaciones*: para el aviso de sesión, con botones para descansar, seguir o terminar; para los avisos de que termina una pausa o la sesión; para los avisos cuando la mascota no se puede mostrar; y para el Escudo Apps, cuando pop_OUT no puede ponerse delante.
  - *Servicio en primer plano*: mantiene el temporizador de la sesión mientras usas otras apps; se ve como el aviso de sesión.
  - *VPN*, solo para el Escudo Total, que la versión de Google Play no tiene: una VPN que se queda en tu teléfono. La app no tiene permiso de internet y no envía tráfico a ningún sitio; solo deja sin conexión las apps que elegiste o, en un perfil sin apps bloqueadas, bloquea las direcciones que elegiste.
  - *Vibración*: para pequeños toques que notas en la mano.

### iOS *(aún no está en la App Store)*

- **Lee:** nada sobre qué apps usas. Con Tiempo de uso, Apple da a pop_OUT identificadores anónimos de las apps que eliges, así que nunca sabe cuáles son.
- **Guarda,** en el almacenamiento privado de la app:
  - ajustes, perfiles (cada uno con sus apps elegidas en Tiempo de uso, guardadas como identificadores anónimos de Apple) y mascotas importadas;
  - estadísticas diarias de foco (tiempo de foco y sesiones) y un resumen de tu última sesión (tarea y tiempo);
  - la sesión en curso (tarea, objetivo y tiempo), para que sobreviva a que iOS cierre la app.

  Si el archivo de datos no se puede leer en absoluto, se aparta en lugar de sobrescribirse, hasta las tres copias más recientes. Si solo se daña una parte, pop_OUT conserva lo que se puede leer, y al guardar de nuevo descarta la parte dañada sin guardar ninguna copia.
- **Durante cuánto tiempo:** las estadísticas se quedan hasta que las restableces o desinstalas. Al parar o terminar una sesión, se borra. Si llega a su objetivo con pop_OUT cerrado, se borra la próxima vez que pop_OUT se ejecute: cuando lo abras o toques un botón de su notificación o de la pantalla de bloqueo. La imagen de una mascota importada que pop_OUT ya no muestra se borra la próxima vez que se inicia pop_OUT, o junto con la copia apartada de un archivo de datos dañado, si la hay.
- **Para borrarlo:** Ajustes → **Restablecer estadísticas** borra las estadísticas y el resumen de la última sesión. Si no hay ninguna sesión en marcha, quita también la tarjeta de la sesión terminada, los avisos de pop_OUT del Centro de notificaciones y su Actividad en directo. Si hay una en marcha, sigue, y solo cuenta su foco después del reinicio. El botón de papelera en Perfiles elimina un perfil que creaste, con sus apps elegidas en Tiempo de uso. Mantener pulsada una mascota importada en Mascotas la elimina, con su imagen. Cada una de estas acciones borra también, al momento, las copias apartadas de un archivo de datos dañado, con las imágenes que solo usaban ellas. Si el iPhone no puede guardar un cambio (por ejemplo, porque está lleno), pop_OUT lo dice hasta que un guardado funciona. Al desinstalar se borra todo, también las copias dañadas.
- **Permisos:**
  - *Tiempo de uso*: para bloquear las apps que elegiste. Un pequeño monitor de Tiempo de uso que ejecuta iOS vuelve a poner los bloqueos cuando acaba un descanso y los quita al terminar la sesión, aunque pop_OUT esté cerrado.
  - *Notificaciones* y *Actividades en directo*: para mostrar el temporizador, con botones en la pantalla de bloqueo para descansar, seguir o terminar la sesión, y para ofrecer «Pausa de 5 min» y «Otra ronda» al terminar una sesión.

### Web y demo

- La web está alojada en Vercel, y las descargas en GitHub. Ambos pueden registrar datos técnicos como direcciones IP ([aviso de privacidad de Vercel](https://vercel.com/legal/privacy-policy), [declaración de privacidad de GitHub](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement)). La web no carga fuentes, scripts ni imágenes de ningún otro sitio.
  - *Para qué:* para enviarte la página y protegerla de ataques. pop_OUT no le añade analíticas ni usa esos registros para saber quién eres.
  - *Base legal:* el interés legítimo en tener una web que funcione y sea segura (artículo 6.1.f del RGPD).
  - *Cuánto tiempo y dónde:* lo que dice cada empresa en su aviso. Las dos están en Estados Unidos; Vercel dice en el suyo que sigue el Marco de Privacidad de Datos UE-EE. UU.
- Si eliges un idioma en la web o en la demo, tu navegador recuerda esa única elección (`popout.lang`, en su almacenamiento local) para abrir tu próxima visita en ese idioma; al borrar los datos del sitio en tu navegador, desaparece. No guardan nada más ni usan cookies.
- Para señalarte la descarga adecuada, la página mira qué sistema indica tu navegador (Windows, Mac, Linux, ChromeOS, Android o iOS); eso nunca se guarda ni se envía.
- En un teléfono, **Compartir esta página** abre el menú de compartir de tu teléfono. La página no envía nada por sí misma.

## Cosas fuera de pop_OUT

- **Tiendas.** Chrome Web Store, Firefox Add-ons, Google Play y App Store tienen sus propias políticas de privacidad.
- **Instalador de Windows.** Si tu PC no tiene Microsoft Edge WebView2, el instalador lo descarga de Microsoft. La app nunca se conecta a internet, y arranca WebView2 con la red cerrada y sin enviar informes de fallos, que se quedan en tu PC: por su cuenta, WebView2 pide a Microsoft su configuración y sus actualizaciones, y le envía un informe cuando falla.
- **Tu sistema.** Las notificaciones las muestra tu sistema operativo, que puede guardarlas en su lista de notificaciones. Las copias de seguridad que hagas de tu dispositivo (por ejemplo, la copia de tu iPhone en iCloud o una herramienta de copias en tu ordenador) pueden incluir los archivos de pop_OUT, como los de cualquier app. Si el propio pop_OUT falla o deja de responder, Windows puede enviar a Microsoft su propio informe de errores, como con cualquier app: el nombre y la versión del programa y, si Windows está configurado para enviar datos de diagnóstico opcionales, también parte de la memoria del programa, donde pueden estar tu tarea o el título de una ventana. macOS puede enviar a Apple los detalles del fallo, solo con tu permiso (*Compartir análisis del Mac*, en Ajustes del Sistema). En Linux depende del tuyo: muchos guardan en tu ordenador una copia de la memoria de un programa que falla, donde también pueden estar tu tarea o el título de una ventana. Donde lo hace systemd, la copia se borra a los pocos días, o a las dos semanas en sus versiones más nuevas; Ubuntu te pregunta antes de enviar su informe, salvo que hayas elegido otra cosa en sus ajustes.

## Borrar tus datos

En el navegador, en Android y en iOS, al desinstalar pop_OUT se borra todo lo que guardó en el dispositivo. Lo que tiene una [clasificación con amigos](#clasificación-con-amigos-solo-en-la-extensión-del-navegador-opcional) se borra saliendo de su grupo, antes de desinstalar. Una [cuenta](#cuenta-que-guarda-tu-progreso-solo-en-la-extensión-del-navegador-opcional) se borra en Ajustes → Tu cuenta. En Windows, Linux y macOS la carpeta de datos puede quedarse tras desinstalar. En Windows, el desinstalador del `.exe` de instalación la borra si marcas *Eliminar los datos de aplicación*; el `.msi` no tiene esa opción. Para quitarla tú, borra las carpetas `io.github.adnanbkz.popout`: en Windows, de `%APPDATA%` y `%LOCALAPPDATA%`; en Linux, de `~/.local/share` (o de `$XDG_DATA_HOME`, si lo has definido); en macOS, de `Application Support`, `WebKit` y `Caches` dentro de `~/Library`, y el archivo `io.github.adnanbkz.popout.plist` de `~/Library/Preferences`. Si usaste el `.msi` o el `.exe` portable y activaste *Arrancar con Windows*, desactívalo antes de desinstalar o borrar la app, o borra después el valor `pop_OUT` en `HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run`. En Linux y macOS, si activaste *Arrancar con el ordenador*, desactívalo antes de desinstalar, o borra después el archivo que nombra su sección de arriba. La sección de cada app explica además qué puedes borrar desde dentro de la app.

## Menores

pop_OUT está pensado para adolescentes y adultos, no para menores de 13 años. No tiene anuncios, compras ni chat. Sin la clasificación ni una cuenta no recoge datos personales de nadie, así que no pregunta la edad. Esas dos cosas son solo para personas de 14 años o más, y te piden que lo digas. En la clasificación, lo único hecho por otras personas es el apodo de los amigos de tu grupo.

## Quién está detrás de pop_OUT y tus derechos

pop_OUT es un proyecto personal de **Adnan Boukhzar El Farouri** ([adnanbkz](https://github.com/adnanbkz) en GitHub, [adnaneeuu@gmail.com](mailto:adnaneeuu@gmail.com)), que responde de esta política y, donde la ley pide que haya uno, es el *responsable del tratamiento* de los datos. Es gratis y no vende nada.

- **Lo que guardan las apps** está solo en tu dispositivo. Nadie más lo tiene, tampoco Adnan, así que nadie puede consultarlo, corregirlo ni borrarlo por ti: eso lo haces tú en la app, como explica cada sección de arriba.
- **Lo que tiene una clasificación** está en nuestro servidor, y Adnan es el *responsable del tratamiento*. Lo ves, lo corriges y lo borras tú en **Amigos**. Si no puedes, escribe con tu apodo y el código de tu grupo.
- **Lo que tiene una cuenta** también está en nuestro servidor, y Adnan es el *responsable del tratamiento*. Lo ves, lo descargas y lo borras tú en **Ajustes → Tu cuenta**. Si no puedes, escribe desde el correo de la cuenta.
- **Si escribes**, en una issue de GitHub o por correo, lo que cuentes se usa solo para responderte y para arreglar lo que digas. La base legal es el interés legítimo en contestarte (artículo 6.1.f del RGPD). Las issues son públicas: no pongas en ellas datos personales. Puedes borrar lo que escribiste, o pedir que se borre.
- **Tus derechos.** El Reglamento europeo de protección de datos (RGPD) y la ley española (Ley Orgánica 3/2018) te dejan pedir acceso a tus datos, corregirlos, borrarlos, limitar su uso, llevártelos u oponerte a que se usen. Es gratis: escribe por cualquiera de las vías de [Cambios y contacto](#cambios-y-contacto).
- **Reclamaciones.** Si crees que tus datos no se han tratado bien, puedes reclamar ante la autoridad de tu país. En España es la [Agencia Española de Protección de Datos](https://www.aepd.es).
- **Nada decide sobre ti.** Aquí nada toma decisiones sobre ti por su cuenta, aparte de cuándo te llama tu mascota.
- **Licencia.** pop_OUT es de código abierto, con la [licencia MIT](https://github.com/adnanbkz/pop_OUT/blob/main/LICENSE), y se ofrece sin garantía. Eso no te quita ningún derecho que la ley te dé y que una licencia no pueda quitar.

## Cambios y contacto

Cualquier cambio en esta política se publica en este archivo con una fecha nueva, y el historial completo está en el repositorio. Preguntas: [abre una issue en GitHub](https://github.com/adnanbkz/pop_OUT/issues), que puede leer cualquiera. Si es algo privado, o para ejercer tus derechos, escribe a [adnaneeuu@gmail.com](mailto:adnaneeuu@gmail.com).
