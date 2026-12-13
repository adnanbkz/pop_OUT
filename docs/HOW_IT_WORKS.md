# How pop_OUT works (plain language)

This is a tour of the extension for anyone who wants to understand or change it.

## The pieces

```
extension/src/
  background.ts      the brain that's always available (but asleep most of the time)
  overlay.ts         draws the pet on a web page when it needs to pop out
  popup/             the small window when you click the toolbar icon
  options/           the Settings page
  shared/
    engine.ts        the timer's rules: status, focus time, nudges, alarms (plain functions, unit-tested)
    match.ts         "is this URL part of the preset?"
    brain.ts         "what should the pet say, and how does it feel?"
    reason.ts        why the timer is waiting, in a few words for the popup
    stats.ts         daily totals for the popup's last 7 days (numbers only, kept 14 days)
    storage.ts       reading/writing settings and the session (local only)
    pets.ts          sprite format, AI prompt, import checks, CSS animation for the popup and Settings
    incognito.ts     whether to show the incognito/private-window tip
    i18n.ts          the text in five languages (en, zh, es, ar, fr; Arabic right to left)
    langs.ts         the language list without the texts, for the script drawn into pages
    types.ts         the shapes of all the data
```

## Why it uses almost nothing

Most trackers check what you're doing every second. pop_OUT never does. The background script registers
listeners and the browser wakes it only when one fires:

- you switch tabs or a tab's URL changes,
- the browser window gains or loses focus,
- you go idle or come back,
- you save Settings (an edited preset applies right away),
- the "check" alarm, set only while you're focused, for the moment the badge's minutes change, the next 25 % milestone or the goal,
- the "nudge" alarm, set only while you're on a distracting site,
- the "break-end" alarm, set only during a timed break.

While you're paused or away, nothing else is scheduled except the end of a break. On a new tab or a browser page, a nudge that was already counting down stays scheduled.

Each wake does the same small job (`evaluateNow` in `background.ts`):

1. If you were focused since the last wake, add that time to the total. A check is always due within about a minute while you're focused, so if far more time has passed the computer was asleep: only the time until that check counts.
2. Look at the active tab and decide the new status: `focus`, `distracted`, `neutral`, `idle` or `paused`.
3. If you just became distracted, schedule a nudge after the grace period, once per streak: switching to another distracting site or a new tab keeps the same countdown. If you came back, went idle or paused, cancel it.
4. Check milestones (25/50/75 %) and the goal, and schedule the next check (only while focused).
5. If anything changed, save and update the badge. Then the browser puts the script back to sleep.

The rules live in `shared/engine.ts` as plain functions; `background.ts` only reads the browser, calls them and applies the result.

The timer you see ticking in the popup is calculated by the popup itself, only while it's open.

## Statuses

| Status       | When                                                        | Timer |
|--------------|-------------------------------------------------------------|-------|
| `focus`      | Active tab is in the preset (or you're in another app and the preset allows it) | runs |
| `distracted` | Active tab is a website outside the preset                  | stops, pet will pop out |
| `neutral`    | New tab, browser settings, a local file outside the preset, or browser in background | stops, no nagging |
| `idle`       | No keyboard/mouse for N minutes                              | stops |
| `paused`     | You pressed Pause or took a 5-minute break                   | stops |

"Keep counting when the browser is in the background" exists because a browser can't see other apps.
For Project/Work you're probably in your code editor or notes, so time keeps counting there.

## Allowed sites

A site covers its subdomains (`github.com` also matches `gist.github.com`, and `*.google.com` is the same as `google.com`).
Add a path to narrow it (`docs.google.com/document`), a port to match only that port (`localhost:3000`), or a folder
to count local files in it (`file:///Users/me/Notes`). Settings warns about lines that can never match.

During a session, the nudge can allow a site for that session only (forgotten when the session ends),
and the popup can add the site you're on to the preset.

## Incognito and private windows

Extensions can't see incognito (Chrome) or private (Firefox) windows unless you allow it:
Chrome → Extensions → pop_OUT → Details → **Allow in Incognito**; Firefox → Add-ons → pop_OUT → **Run in Private Windows** → Allow.
Until then, time in such a window looks like time outside the browser: it counts for presets that keep counting
in the background (Work, Project) and is neutral for the others. Settings and the popup show this tip while access is off.

## The "smart" part

`shared/brain.ts` is a small set of rules, no AI model, so it runs instantly and offline:

- first nudge in a distraction streak → gentle reminder that mentions your task (`alert`)
- still there after that → firmer (`annoyed`)
- a site you've opened 3+ times this session → called out by name and count
- after 50+ focused minutes, the first slip suggests a real 5-minute break instead of nagging
- coming back after a nudge → happy "welcome back"
- every 25 % → small celebration; goal → big one

Phrases rotate so it doesn't repeat itself.

## Showing the pet on a page

When there's something to say, the background injects `overlay.js` into the current tab and sends it the text,
mood and pet. The overlay draws inside a *closed Shadow DOM*, so the page's styles can't affect it and the
page can't read it. Text is inserted as plain text, never HTML. It removes itself when closed.
If a page can't be drawn on (new tab, browser pages, extension stores), a system notification is used instead.

The pet's picture travels inside the message (the background reads its own files), so the extension exposes
no files to web pages and a website can't detect it. The overlay draws the pet on a canvas, which also works on
pages that forbid images, and its frame timer runs only while the pet is visible. For screen readers a nudge is an
alert dialog and other messages are a polite status; Alt+Shift+G (Control+Shift+G on a Mac; changeable in the browser) moves to the bubble's
buttons and Esc closes it. When the browser is in the background, reaching the goal or a milestone also shows a
system notification.

## Privacy

Permissions and why:

- `tabs` + site access: read the active tab's address to compare it with your preset.
- `scripting`: draw the pet on the page.
- `storage`: keep settings, presets, imported pets, the current session and 14 days of daily totals on this device.
- `alarms`, `idle`: one-shot wake-ups when something is due (the next minute, a nudge, the end of a break), and pausing when you're away.
- `notifications`: when the pet can't be drawn on the page, or the goal or a milestone arrives while the browser is in the background.

Safari has no idle or notifications API, and Firefox for Android has no windows: pop_OUT treats these as optional,
so a missing one only turns off its feature. [PRIVACY.md](PRIVACY.md) lists everything each app keeps.

There is no network code in pop_OUT at all.
