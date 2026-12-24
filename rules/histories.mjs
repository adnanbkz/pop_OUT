// Short whole sessions, as a person would tell them: what was in front, and from which second. The answers
// come from the library (see `play` in run-cases.mjs). README.md explains the format.
//
// `browser` says how far the extension may be from the library in that history, and why. Without it, not at all.
import { clockChanges } from './zones.mjs';

const at = (text) => Date.parse(text);
const NOON = at('2026-12-23T12:00:00Z');

// A browser can't set an alarm for sooner than 30 seconds from now: when less is left, it keeps the one that
// was already set if that is nearer to the right moment, and otherwise takes the soonest it can have.
const near = { browser: { early: 15, late: 30, why: 'No alarm can be set for sooner than 30 seconds from now.' } };

/** `end` is the second somebody stops the session. */
const history = (name, moments, end, more = {}) => ({ name, zone: 'UTC', start: NOON, goalMin: 25, settings: {}, moments, end, ...more });
const soft = { settings: { tone: 'soft' } };
const slow = { settings: { graceSeconds: 120 } };

const histories = [
  history('a new tab stops the clock and nothing more', [[0, 'work'], [100, 'neutral'], [200, 'work']], 300),

  // How many reminders, and whether it tells or asks.
  history('something that distracts: three reminders and then silence', [[0, 'distracts']], 900),
  history('the gentle tone: two, and it always asks', [[0, 'distracts']], 900, soft),
  history('something of neither list: twice the time, and the first time it asks', [[0, 'neither']], 900),
  history('neither list, in the gentle tone', [[0, 'neither']], 900, soft),

  // Hopping between the two kinds.
  history('from neither list to something that distracts: the short time, counted from the start', [[0, 'neither'], [20, 'distracts']], 100, near),
  history('forty seconds on neither list, and then something that distracts: it is already late', [[0, 'neither'], [40, 'distracts']], 100, near),
  history('from something that distracts to neither list: still the short time', [[0, 'distracts'], [10, 'neither']], 100),
  history('to and fro between the two', [[0, 'neither'], [50, 'distracts'], [70, 'neither'], [90, 'distracts'], [110, 'neither']], 200, slow),
  history('a hop after the first reminder does not start again', [[0, 'neither'], [70, 'distracts'], [100, 'neither']], 200),
  history('most of it on a new tab: the pet does not come sooner', [[0, 'distracts'], [5, 'neutral'], [29, 'distracts']], 100, near),
  history('a quick look at a new tab', [[0, 'distracts'], [10, 'neutral'], [15, 'distracts']], 100, near),
  history('the time on a new tab is not time off task', [[0, 'distracts'], [10, 'neutral'], [40, 'distracts']], 200, slow),

  // Going back to work, for real or not.
  history('one second of work after two reminders: one more is left', [[0, 'distracts'], [160, 'work'], [161, 'distracts']], 900),
  history('a second of work now and then wins no more reminders', [0, 100, 200, 300, 400, 500, 600, 700].flatMap((t) => [...(t ? [[t, 'work']] : []), [t ? t + 1 : 0, 'distracts']]), 900),
  history('a second of work every twenty-five does not keep the pet quiet', [25, 50, 75, 100, 125].flatMap((t) => [[t - (t > 25 ? 24 : 25), 'distracts'], [t, 'work']]), 126, near),
  history('twenty-five seconds of work: the next detour starts from nothing', [[0, 'distracts'], [60, 'work'], [85, 'distracts']], 130),
  history('two short looks at the work do not add up', [[0, 'distracts'], [10, 'work'], [20, 'distracts'], [25, 'work'], [40, 'distracts']], 120, near),
  history('work with a new tab in the middle does', [[0, 'distracts'], [10, 'work'], [25, 'neutral'], [30, 'work'], [40, 'distracts']], 90),

  // Breaks.
  history('what is opened in a break only counts when it ends', [[0, 'work'], [300, 'break', 5], [320, 'distracts']], 640),
  history('a break forgives the reminders before it', [[0, 'distracts'], [160, 'break', 5]], 900),

  // Midnight.
  history('midnight in Madrid', [[0, 'work']], 1200, { zone: 'Europe/Madrid', start: at('2026-12-23T22:50:00Z') }),
  history('midnight between two checks', [[0, 'work']], 40, { zone: 'Europe/Madrid', start: at('2026-12-23T22:59:40Z') }),
  history('a detour before midnight and the goal after it', [[0, 'work'], [280, 'distracts'], [330, 'work']], 900, { zone: 'America/New_York', start: at('2026-12-24T04:55:00Z'), goalMin: 10 }),

  // The goal.
  history('the goal, to the second', [[0, 'work']], 700, { goalMin: 10 }),
  history('ten seconds left after a detour', [[0, 'work'], [50, 'distracts'], [60, 'work']], 200, { goalMin: 1, ...near }),

  // Nobody there.
  history('somebody leaves the detour open and goes away', [[0, 'distracts'], [40, 'nobody'], [1000, 'distracts']], 1100),
  history('somebody leaves the work open and goes away', [[0, 'work'], [600, 'nobody'], [1800, 'work']], 2100, {
    goalMin: 60,
    browser: { focus: 300, why: 'A browser says that nobody has been there for five minutes, when those minutes are already counted.' },
  }),
  // Away after half the session, when that is less than the five minutes.
  history('a detour left open in a short session', [[0, 'distracts'], [10, 'nobody'], [400, 'distracts']], 500, { goalMin: 5 }),
  history('a short session does not reach its goal with nobody there', [[0, 'work'], [60, 'nobody'], [600, 'work']], 640, {
    goalMin: 5,
    browser: { focus: 60, why: 'A browser says that nobody has been there for two and a half minutes, when the last of them is already counted.' },
  }),
];

const preset = { id: 'p', name: 'P', emoji: '', apps: ['code.exe'], browserKeywords: [], blockedKeywords: ['discord.exe'], allowUnknownBrowsers: false };
const win = (processName, windowTitle) => ({ processName, windowTitle, exePath: '', isSelf: false, idleSeconds: 0, timestamp: 0 });

export const historyFile = () => ({
  about: 'Short whole sessions: when the pet speaks, the focus of each day and when the goal is reached. See README.md.',
  zones: Object.fromEntries(
    [...new Set(histories.map((h) => h.zone))].map((zone) => [zone, clockChanges(zone, at('2026-10-01T00:00:00Z'), at('2027-02-01T00:00:00Z'))]),
  ),
  shared: {
    settings: { presets: [preset], graceSeconds: 30, nudgeRepeatSeconds: 120, idleMinutes: 5, tone: 'normal', blockMode: 'nudge' },
    // What the library sees for each word. An app with rules of its own uses something of its own.
    work: win('Code.exe', 'a.ts - Visual Studio Code'),
    distracts: win('Discord.exe', '#general - Discord'),
    neither: win('vlc.exe', 'holiday.mp4 - VLC media player'),
    neutral: win('explorer.exe', ''),
  },
  histories: structuredClone(histories),
});
