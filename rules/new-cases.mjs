// The rules of 0.4, which the Windows app never had in TypeScript. The answers here are written
// by hand from what the rule says, never copied from what the library gives.
//
// `has` lists only what matters of the answer; null means "there is nothing in it".
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-12-23T10:00:00Z');
const MADRID = [[Date.parse('2026-10-25T01:00:00Z'), 60], [Date.parse('2027-03-28T01:00:00Z'), 120]];

const preset = {
  id: 'p', name: 'P', emoji: '', apps: ['code.exe'], browserKeywords: ['github'],
  blockedKeywords: ['youtube', 'discord.exe'], blockedIps: [], allowUnknownBrowsers: false,
};
const win = (processName, windowTitle = '') => ({ processName, windowTitle, exePath: '', isSelf: false, idleSeconds: 0, timestamp: 0 });
const settings = (tone, more = {}) => ({ presets: [preset], graceSeconds: 30, nudgeRepeatSeconds: 120, idleMinutes: 5, blockMode: 'nudge', ...(tone ? { tone } : {}), ...more });

const shared = {
  preset,
  old: settings(null), soft: settings('soft'), normal: settings('normal'), firm: settings('firm'),
  zero: settings('normal', { graceSeconds: 0, nudgeRepeatSeconds: 0, idleMinutes: 0 }),
  huge: settings('normal', { graceSeconds: 600, idleMinutes: 60 }),
  shield: settings('normal', { blockMode: 'shield' }),
  noBrowsers: settings('normal', { blockMode: 'shield', presets: [{ ...preset, blockedKeywords: ['chrome.exe', 'safari.exe', 'steam.exe'] }] }),
  code: win('Code.exe', 'a.ts - Visual Studio Code'),
  github: win('chrome.exe', 'owner/repo - GitHub - Google Chrome'),
  youtube: win('chrome.exe', 'lofi - YouTube - Google Chrome'),
  discord: win('Discord.exe', '#general - Discord'),
  vlc: win('vlc.exe', 'holiday.mp4 - VLC media player'),
  blog: win('chrome.exe', 'Ten ideas for dinner | Tasty blog - Google Chrome'),
  desktop: win('explorer.exe'),
};
const $ = (name, more) => (more ? { $: name, with: more } : { $: name });
const S = $('s');

const call = (fn, args, more = {}) => ({ fn, args, ...more });
const start = (goal = 50, ...more) => call('createSession', ['p', 'a task', goal, NOW, $('preset'), ...more], { keep: { s: '' } });
/** The window in front `after` ms from the start, and what must come out of it. */
const look = (window, after, tone, has) => call('evaluateTick', [S, $(tone), typeof window === 'string' ? $(window) : window, NOW + after], { has, keep: { s: 'session' } });
const away = (window, idleSeconds) => $(window, { idleSeconds });
const deadline = (after, tone, window, want) => call('nextDeadlineMs', [S, $(tone), window && $(window), NOW + after], { want });
const untilNudge = (after, tone, want) => call('secondsUntilNudge', [S, $(tone), NOW + after], { want });
const pause = (after, minutes = null) => call('pauseSession', [S, minutes, NOW + after, 5], { keep: { s: '' }, has: { status: 'paused', pauseReminded: null } });
const nothing = { events: [] };
const nudge = (target, streakNudges, soft) => ({ events: [{ kind: 'distracted', target, streakNudges, soft }] });

const why = (window, more, has) => call('evaluateActiveWindow', [$(window), $('preset', more), more.tempAllowed ?? []], { has });

function verdicts() {
  return [
    why('code', {}, { verdict: 'focus', reason: 'allowed' }),
    why('github', {}, { verdict: 'focus', reason: 'allowed' }),
    why('youtube', {}, { verdict: 'distracted', reason: 'blocked', explicitlyBlocked: true }),
    why('discord', {}, { verdict: 'distracted', reason: 'blocked', explicitlyBlocked: true }),
    why('vlc', {}, { verdict: 'distracted', reason: 'unlisted', explicitlyBlocked: false }),
    why('blog', {}, { verdict: 'distracted', reason: 'unlisted', explicitlyBlocked: false }),
    why('desktop', {}, { verdict: 'neutral', reason: 'neutral' }),
    why('vlc', { tempAllowed: ['Vlc'] }, { verdict: 'focus', reason: 'allowed' }),
    // Each switch only speaks for its own kind of window, and never for what is blocked.
    why('vlc', { allowUnknownApps: true }, { verdict: 'focus', reason: 'unlisted' }),
    why('blog', { allowUnknownApps: true }, { verdict: 'distracted', reason: 'unlisted' }),
    why('blog', { allowUnknownBrowsers: true }, { verdict: 'focus', reason: 'unlisted' }),
    why('vlc', { allowUnknownBrowsers: true }, { verdict: 'distracted', reason: 'unlisted' }),
    why('discord', { allowUnknownApps: true }, { verdict: 'distracted', reason: 'blocked' }),
    why('youtube', { allowUnknownBrowsers: true, allowUnknownApps: true }, { verdict: 'distracted', reason: 'blocked' }),
    why('vlc', { allowUnknownApps: 'yes' }, { verdict: 'distracted', reason: 'unlisted' }),
  ];
}

const unlisted = [
  ['on no list: twice the grace time, then it asks', [
    start(), look('vlc', 0, 'normal', nothing), untilNudge(0, 'normal', 60),
    deadline(0, 'normal', 'vlc', { delayMs: MINUTE, checkIdle: true }),
    look('vlc', 30 * SECOND, 'normal', nothing), look('vlc', MINUTE - 1, 'normal', nothing), untilNudge(MINUTE - 1, 'normal', 1),
    look('vlc', MINUTE, 'normal', nudge('Vlc', 0, true)),
    // Nobody answered: from now on it speaks as always.
    look('vlc', 3 * MINUTE - 1, 'normal', nothing), look('vlc', 3 * MINUTE, 'normal', nudge('Vlc', 1, null)),
    look('vlc', 5 * MINUTE, 'normal', nudge('Vlc', 2, null)), untilNudge(5 * MINUTE, 'normal', null),
    look('vlc', 9 * MINUTE, 'normal', nothing),
  ]],
  ['without a tone nothing changes', [
    start(), look('vlc', 0, 'old', nothing), untilNudge(0, 'old', 30), look('vlc', 30 * SECOND, 'old', nudge('Vlc', 0, null)),
  ]],
  ['blocked: the normal grace time, and it tells', [
    start(), look('youtube', 0, 'normal', { events: [], session: { detourBlocked: true } }), untilNudge(0, 'normal', 30),
    look('youtube', 30 * SECOND, 'normal', nudge('YouTube', 0, null)),
  ]],
  ['from no list to something blocked: the normal time from then on', [
    start(), look('vlc', 0, 'normal', nothing), look('vlc', 20 * SECOND, 'normal', nothing), untilNudge(20 * SECOND, 'normal', 40),
    look('youtube', 20 * SECOND, 'normal', nothing), untilNudge(20 * SECOND, 'normal', 10),
    look('youtube', 30 * SECOND, 'normal', nudge('YouTube', 0, null)),
  ]],
  ['forty seconds on no list and then something blocked: it is already late', [
    start(), look('vlc', 0, 'normal', nothing), look('youtube', 40 * SECOND, 'normal', nudge('YouTube', 0, null)),
  ]],
  ['from something blocked to no list: still the normal time', [
    start(), look('discord', 0, 'normal', nothing), look('vlc', 10 * SECOND, 'normal', { events: [], session: { detourBlocked: true } }),
    look('vlc', 30 * SECOND, 'normal', nudge('Vlc', 0, null)),
  ]],
  ['two hops in the same second', [
    start(), look('vlc', 0, 'normal', nothing), look('youtube', 0, 'normal', nothing), look('blog', 0, 'normal', nothing), look('vlc', 0, 'normal', nothing),
    untilNudge(0, 'normal', 30),
  ]],
  ['twenty seconds of work end the detour, and what was blocked in it is forgotten', [
    start(), look('youtube', 0, 'normal', nothing), look('code', 10 * SECOND, 'normal', nothing), look('code', 30 * SECOND, 'normal', nothing),
    look('vlc', 31 * SECOND, 'normal', { events: [], session: { detourBlocked: null } }), untilNudge(31 * SECOND, 'normal', 60),
  ]],
  ['a peek at the work window does not', [
    start(), look('youtube', 0, 'normal', nothing), look('code', 10 * SECOND, 'normal', nothing), look('vlc', 15 * SECOND, 'normal', nothing),
    untilNudge(15 * SECOND, 'normal', 20),
  ]],
  ['time away ends it too', [
    start(), look('youtube', 0, 'normal', nothing), look(away('youtube', 300), 5 * MINUTE, 'normal', { session: { status: 'idle', detourBlocked: null } }),
    look('vlc', 6 * MINUTE, 'normal', nothing), untilNudge(6 * MINUTE, 'normal', 60),
  ]],
  ['apps on no list allowed', [
    call('createSession', ['p', 'a', 25, NOW, $('preset', { allowUnknownApps: true })], { keep: { s: '' }, has: { presetSnapshot: { allowUnknownApps: true } } }),
    call('evaluateTick', [S, $('normal', { presets: [] }), $('vlc'), NOW], { has: { session: { status: 'focus' }, recordAllowed: true } }),
  ]],
  ['grace time out of range', [
    start(), look('vlc', 0, 'zero', nothing), untilNudge(0, 'zero', 10), look('vlc', 10 * SECOND, 'zero', nudge('Vlc', 0, true)),
    start(600), look('vlc', 0, 'huge', nothing), untilNudge(0, 'huge', 1200),
  ]],
  ['asleep on something of no list: that time does not count', [
    start(), look('vlc', 0, 'normal', nothing), look('vlc', 3 * HOUR, 'normal', { events: [], session: { driftMs: 0 } }), untilNudge(3 * HOUR, 'normal', 60),
  ]],
  ['the clock goes back during the wait', [
    start(), look('vlc', 0, 'normal', nothing), look('vlc', 40 * SECOND, 'normal', nothing), look('vlc', -HOUR, 'normal', nothing), untilNudge(-HOUR, 'normal', 20),
  ]],
];

const reminder = { events: [{ kind: 'pauseReminder', task: 'a task', minutes: 15 }], session: { status: 'paused', pauseReminded: true } };
const forgotten = [
  ['a pause without an end: one question at 15 minutes', [
    start(), look('code', 0, 'normal', nothing), pause(MINUTE), deadline(MINUTE, 'normal', 'code', { delayMs: 15 * MINUTE, checkIdle: true }),
    look('youtube', 16 * MINUTE - 1, 'normal', nothing), deadline(16 * MINUTE - 1, 'normal', 'code', { delayMs: 250, checkIdle: true }),
    look('youtube', 16 * MINUTE, 'normal', reminder), deadline(16 * MINUTE, 'normal', 'youtube', null),
    look('youtube', 16 * MINUTE + 1, 'normal', nothing), look('youtube', 9 * HOUR, 'normal', nothing),
    // The next pause asks again.
    call('resumeSession', [S, NOW + 10 * HOUR], { keep: { s: '' }, has: { status: 'neutral' } }), pause(10 * HOUR + MINUTE),
    look('code', 10 * HOUR + 16 * MINUTE, 'normal', reminder),
  ]],
  ['pausing again starts to count again', [
    start(), pause(0), look('code', 14 * MINUTE, 'normal', nothing), pause(14 * MINUTE), look('code', 20 * MINUTE, 'normal', nothing), look('code', 29 * MINUTE, 'normal', reminder),
  ]],
  ['nobody there: it waits until they are back, without looking again meanwhile', [
    start(), pause(0), look(away('code', 300), 15 * MINUTE, 'normal', nothing), deadline(15 * MINUTE, 'normal', null, null),
    call('nextDeadlineMs', [S, $('normal'), away('code', 300), NOW + 15 * MINUTE], { want: null }),
    call('nextDeadlineMs', [S, $('normal'), away('code', 299), NOW + 15 * MINUTE], { want: { delayMs: 250, checkIdle: true } }),
    look(null, 20 * MINUTE, 'normal', nothing), look(away('code', 1), 40 * MINUTE, 'normal', reminder),
  ]],
  ['the PC slept during the pause', [
    start(), pause(0), call('skipUnobservedTime', [S, NOW + 8 * HOUR], { keep: { s: '' }, has: { status: 'paused' } }), look('code', 8 * HOUR, 'normal', reminder),
  ]],
  ['a pause with an end needs no question', [
    start(), pause(0, 30), deadline(0, 'normal', 'code', { delayMs: 30 * MINUTE, checkIdle: false }), look('code', 20 * MINUTE, 'normal', nothing),
  ]],
  ['without a tone there is no question', [
    start(), pause(0), deadline(0, 'old', 'code', null), look('code', 20 * MINUTE, 'old', { events: [], session: { pauseReminded: null } }), deadline(20 * MINUTE, 'old', 'code', null),
  ]],
  ['closed and opened during the pause', [
    start(), pause(0), call('sessionForDisk', [S, false], { keep: { saved: '' } }),
    call('restoreSession', [$('saved'), NOW + 30 * MINUTE, null], { keep: { s: 'session' }, has: { session: { status: 'paused' } } }),
    look('code', 31 * MINUTE, 'normal', nothing), look('code', 45 * MINUTE, 'normal', reminder),
    call('sessionForDisk', [S, false], { keep: { saved: '' }, has: { pauseReminded: true } }),
    call('restoreSession', [$('saved'), NOW + 46 * MINUTE, null], { keep: { s: 'session' } }), look('code', 90 * MINUTE, 'normal', nothing),
  ]],
  ['in a short session people count as away sooner', [
    start(1), pause(0), look(away('code', 60), 15 * MINUTE, 'normal', nothing), look(away('code', 59), 15 * MINUTE, 'normal', reminder),
  ]],
  // The length of the session, the minutes chosen, and after how many somebody is away.
  ['away after the minutes chosen, or half the session if that is less, and never before one minute',
    [[25, 5, 5], [10, 5, 5], [9, 5, 4.5], [5, 5, 2.5], [5, 2, 2], [2, 5, 1], [1, 5, 1], [60, 60, 30], [600, 60, 60], [25, 0, 1]].map(
      ([goalMin, idleMinutes, minutes]) => call('idleThresholdMs', [{ goalMin }, { idleMinutes }], { want: minutes * MINUTE }),
    ),
  ],
];

const tones = [
  ['soft: twice at most, and it always asks', [
    start(), look('youtube', 0, 'soft', nothing), look('youtube', 30 * SECOND, 'soft', nudge('YouTube', 0, true)),
    look('youtube', 150 * SECOND, 'soft', nudge('YouTube', 1, true)), untilNudge(150 * SECOND, 'soft', null),
    deadline(150 * SECOND, 'soft', 'youtube', { delayMs: 5 * MINUTE, checkIdle: true }), look('youtube', 6 * MINUTE, 'soft', nothing),
    // The tone changes in the middle: the third one is still to come.
    look('youtube', 6 * MINUTE, 'firm', nudge('YouTube', 2, null)), look('youtube', 9 * MINUTE, 'firm', nothing),
  ]],
  ['soft, on no list', [
    start(), look('vlc', 0, 'soft', nothing), look('vlc', 30 * SECOND, 'soft', nothing), look('vlc', MINUTE, 'soft', nudge('Vlc', 0, true)),
    look('vlc', 3 * MINUTE, 'soft', nudge('Vlc', 1, true)), look('vlc', 6 * MINUTE, 'soft', nothing),
  ]],
  ['firm: three times, as always', [
    start(), look('youtube', 0, 'firm', nothing), look('youtube', 30 * SECOND, 'firm', nudge('YouTube', 0, null)),
    look('youtube', 150 * SECOND, 'firm', nudge('YouTube', 1, null)), look('youtube', 270 * SECOND, 'firm', nudge('YouTube', 2, null)), look('youtube', 500 * SECOND, 'firm', nothing),
  ]],
  ['coming back is said once', [
    start(), look('vlc', 0, 'soft', nothing), look('vlc', MINUTE, 'soft', nudge('Vlc', 0, true)), look('code', 70 * SECOND, 'soft', { events: [{ kind: 'back', task: 'a task', leftMin: 50 }] }),
    look('code', 80 * SECOND, 'soft', nothing),
  ]],
  ['the tone of older settings', [
    [null, 'normal'], [{}, 'normal'], [5, 'normal'], [{ walkOnDistraction: true }, 'firm'], [{ walkOnDistraction: false }, 'normal'], [{ walkOnDistraction: 'x' }, 'firm'],
    [{ walkOnDistraction: null }, 'firm'], [{ tone: 'soft', walkOnDistraction: true }, 'soft'], [{ tone: 'loud', walkOnDistraction: true }, 'firm'], [{ tone: 'loud' }, 'normal'], [{ tone: 3 }, 'normal'],
  ].map(([saved, want]) => call('toneOfSaved', [saved], { want }))],
];

const task = (id, text, more = {}) => ({ id, text, day: '2026-12-23', status: 'open', focusedMs: 0, sessions: 0, ...more });
const two = [task('a', 'Write'), task('b', 'Read')];
const tasks = [
  ['did you finish it?', [
    call('answerFinish', [two, 'a', 'yes', NOW], { want: { tasks: [{ ...two[0], status: 'done', doneAt: NOW }, two[1]] } }),
    call('answerFinish', [two, 'a', 'almost', NOW], { want: { tasks: two, again: 10 } }),
    call('answerFinish', [two, 'a', 'later', NOW], { want: { tasks: two } }),
    call('answerFinish', [two, 'gone', 'yes', NOW], { want: { tasks: two } }),
    call('answerFinish', [null, 'gone', 'almost', NOW], { want: { tasks: [], again: 10 } }),
  ]],
  ['how long a task has waited', [
    ['2026-12-23', '2026-12-23', 0], ['2026-12-20', '2026-12-23', 3], ['2026-12-24', '2026-12-23', 0], ['2026-10-24', '2026-10-26', 2],
    ['2027-12-31', '2028-01-01', 1], ['2028-02-28', '2028-03-01', 2], ['soon', '2026-12-23', 0], ['2026-02-31', '2026-12-23', 0], ['2026-12-20', '', 0],
  ].map(([day, today, want]) => call('carriedDays', [task('a', 'x', { day }), today], { want }))],
  ['a session of a task', [
    start(25, 'a'), look('code', 0, 'normal', { session: { taskId: 'a' } }), look('code', 4 * MINUTE, 'normal', nothing),
    call('sessionForDisk', [S, false], { has: { taskId: 'a' }, keep: { saved: '' } }),
    call('restoreSession', [$('saved'), NOW + 5 * MINUTE, null], { has: { session: { taskId: 'a' } } }),
    // Stopped: the minute since the last look counts too.
    call('stopSession', [S, $('normal'), NOW + 5 * MINUTE], { has: { focusedMs: 5 * MINUTE, taskId: 'a', session: { focusedMs: 5 * MINUTE, done: false } }, keep: { focused: 'focusedMs', s: 'session' } }),
    call('creditTask', [two, 'a', $('focused'), 'p', 25, '2026-12-23'], { want: [{ ...two[0], focusedMs: 5 * MINUTE, sessions: 1, workedOn: '2026-12-23', workedMs: 5 * MINUTE, presetId: 'p', goalMin: 25 }, two[1]] }),
    call('mergeSessionIntoHistory', [[], S, false, NOW + 5 * MINUTE], { want: [{ date: '2026-12-23', focusedMs: 5 * MINUTE, sessionsCompleted: 0, nudges: 0, distractions: {} }] }),
  ]],
  ['stopped at once: nothing to add', [
    start(25), look('code', 0, 'normal', nothing),
    call('stopSession', [S, $('normal'), NOW + 14 * SECOND], { has: { focusedMs: 0, taskId: null, session: { focusedMs: 14 * SECOND } } }),
    call('stopSession', [S, $('normal'), NOW + 15 * SECOND], { has: { focusedMs: 15 * SECOND } }),
    // The PC slept, or the clock went back.
    call('stopSession', [S, $('normal'), NOW + 5 * HOUR], { has: { focusedMs: 0 } }),
    call('stopSession', [S, $('normal'), NOW - HOUR], { has: { focusedMs: 0 } }),
  ]],
  ['stopped while on something else', [
    start(25), look('youtube', 0, 'normal', nothing), call('stopSession', [S, $('normal'), NOW + 20 * SECOND], { has: { focusedMs: 0, session: { distractedMs: 20 * SECOND } } }),
  ]],
];

// ---------- the diary ----------

const dayKey = (ago) => new Date(NOW - ago * DAY).toISOString().slice(0, 10);
const good = (ago, more = {}) => ({ date: dayKey(ago), focusedMs: 10 * MINUTE, sessionsCompleted: 0, nudges: 0, distractions: {}, ...more });
/** "x" a good day, "." a missed one, today last. */
const diary = (pattern) => [...pattern].flatMap((c, i) => (c === 'x' ? [good(pattern.length - 1 - i)] : []));
const lastDays = (pattern) => [...pattern].map((c, i) => ({ date: dayKey(pattern.length - 1 - i), good: c === 'x', repaired: c === 'r' ? true : null }));

function chains() {
  const calls = [];
  const row = (pattern, chain, shown = pattern) => {
    calls.push(call('daysInARow', [diary(pattern), NOW], { want: chain }));
    const days = [...Array.from({ length: 60 - shown.length }, () => ({})), ...lastDays(shown)];
    calls.push(call('computeDiary', [diary(pattern), NOW], { has: { chain, days } }));
  };
  row('', 0);
  row('x', 1);
  row('.', 0);
  row('xxx', 3);
  row('xx.', 2); // today is not over
  row('xx.x', 3, 'xxrx');
  row('x.', 1);
  row('xx..', 2, 'xxr.'); // yesterday can still be forgiven
  row('xx..x', 1);
  row('xx...', 0);
  row('xx.xx.xx', 4, 'xx.xxrxx'); // twice in one week: only the last one
  row('xx.xxxxxx.x', 9, 'xxrxxxxxxrx'); // seven days apart: both
  row('xx.xxxxx.x', 6, 'xx.xxxxxrx');
  calls.push(
    // What makes a day good.
    call('daysInARow', [[good(0, { focusedMs: 10 * MINUTE - 1 })], NOW], { want: 0 }),
    call('daysInARow', [[good(0, { focusedMs: 0, sessionsCompleted: 1 })], NOW], { want: 1 }),
    call('daysInARow', [Array.from({ length: 60 }, (_, i) => good(59 - i)), NOW], { want: 60 }),
    call('computeDiary', [null, NOW], { has: { chain: 0 } }),
    call('computeDiary', [[5, null, { date: 5 }, { date: dayKey(0) }, { date: 'x', focusedMs: 1e9 }], NOW], { has: { chain: 0 } }),
  );
  return calls;
}

// ---------- one check, as the app does it ----------

const check = (window, after, has) => call('checkWindow', [S, $('shield'), $(window), NOW + after], { has, keep: { check: '' } });
const checks = [
  ['the same window is put away once', [
    start(), check('youtube', 0, { enforce: true, out: { shieldIntercept: { processName: 'chrome.exe', target: 'YouTube', isBrowser: true } } }),
    check('youtube', 2500, { enforce: false }), check('youtube', 2501, { enforce: true }), check('discord', 2600, { enforce: true }), check('youtube', 2700, { enforce: true }),
    // Work in between: it is a new visit.
    check('code', 2800, { enforce: false, out: { recordAllowed: true, shieldIntercept: null } }), check('youtube', 2900, { enforce: true }),
    call('resetForNewSession', [], {}), check('youtube', 2950, { enforce: true }), check('vlc', 3000, { enforce: false }),
    call('countShieldBlock', [S, { processName: 'chrome.exe', target: 'YouTube', isBrowser: true }], { has: [{ shieldBlocks: 1 }, { kind: 'blocked', target: 'YouTube', task: 'a task' }] }),
  ]],
  ['after a sleep the time asleep does not count', [
    start(), look('code', 0, 'shield', nothing), call('markAsleep', [], {}),
    check('code', 5 * MINUTE, { before: { focusedMs: 0, lastTick: NOW + 5 * MINUTE }, out: { session: { focusedMs: 0 } } }),
    // Only the first check after waking up.
    check('code', 5 * MINUTE, { out: { session: { focusedMs: 5 * MINUTE } } }),
    call('markAsleep', [], {}), call('resetForNewSession', [], {}), check('code', MINUTE, { out: { session: { focusedMs: MINUTE } } }),
  ]],
  ['once the goal is reached, the window is left alone', [
    start(2), look('code', 0, 'shield', nothing), look('code', MINUTE, 'shield', { justCompleted: false }),
    check('discord', 2 * MINUTE, { enforce: false, out: { justCompleted: true, shieldIntercept: null } }),
  ]],
  ['what is saved never has a title, even one that ends in .exe', [
    start(), call('allowTargetInSession', [S, 'Private Payroll.exe'], { keep: { s: '' } }), call('allowTargetInSession', [S, 'YouTube'], { keep: { s: '' } }),
    call('sessionForDisk', [S, false], { has: { tempAllowed: ['YouTube'] } }),
  ]],
  ['a finished session is not checked', [
    call('createSession', ['p', 'a', 1, NOW, null], { keep: { s: '' } }), call('checkWindow', [$('s', { done: true }), $('shield'), $('code'), NOW], { want: null }),
  ]],
];

// ---------- a system with its own way to tell ----------

const verdict = (name, more = {}) => ({ verdict: name, target: 'com.video', statsKey: 'Video', explicitlyBlocked: false, reason: 'unlisted', ...more });
const phone = (after, v, tone, has) => call('evaluateTickWithVerdict', [S, $(tone), win('com.video', 'Video'), v, NOW + after], { has, keep: { s: 'session' } });
const phones = [
  ['the phone says what it is, the rest is the same', [
    start(), phone(0, verdict('distracted'), 'normal', { events: [], session: { status: 'distracted', distractions: { Video: 1 }, currentTarget: 'com.video' } }),
    phone(30 * SECOND, verdict('distracted'), 'normal', nothing), phone(MINUTE, verdict('distracted'), 'normal', nudge('com.video', 0, true)),
    phone(70 * SECOND, verdict('focus'), 'normal', { events: [{ kind: 'back' }], session: { status: 'focus' } }),
  ]],
  ['blocked on the phone', [
    start(), phone(0, verdict('distracted', { explicitlyBlocked: true }), 'shield', { shieldIntercept: { processName: 'com.video', target: 'com.video', isBrowser: false } }),
    phone(30 * SECOND, verdict('distracted', { explicitlyBlocked: true }), 'normal', nudge('com.video', 0, null)),
  ]],
];

// ---------- systems that see less than Windows ----------

// `sees` comes with the window: "apps" (no titles, as on a Mac) or "nothing" (GNOME and KDE on Wayland).
const noTitles = (processName, more) => ({ ...win(processName), sees: 'apps', ...more });
const blind = (idleSeconds = 0) => ({ ...win(''), sees: 'nothing', idleSeconds });
const app = (window, more, has) => call('evaluateActiveWindow', [window, $('preset', more), more.tempAllowed ?? []], { has });
const lessSeen = [
  ['no titles: a browser is one app', [
    app(noTitles('chrome.exe'), {}, { verdict: 'distracted', reason: 'unlisted', target: 'Chrome', statsKey: 'Chrome' }),
    app(noTitles('chrome.exe'), { apps: ['chrome.exe'] }, { verdict: 'focus', reason: 'allowed', target: 'Chrome' }),
    app(noTitles('Safari.exe'), { apps: ['safari.exe'] }, { verdict: 'focus', reason: 'allowed', target: 'Safari' }),
    app(noTitles('chrome.exe'), { tempAllowed: ['Chrome'] }, { verdict: 'focus', reason: 'allowed' }),
    app(noTitles('chrome.exe'), { blockedKeywords: ['chrome.exe'] }, { verdict: 'distracted', reason: 'blocked', explicitlyBlocked: true, statsKey: 'Chrome' }),
    // Its switch is the one for apps: nobody can tell what page it is on.
    app(noTitles('chrome.exe'), { allowUnknownApps: true }, { verdict: 'focus', reason: 'unlisted' }),
    app(noTitles('chrome.exe'), { allowUnknownBrowsers: true }, { verdict: 'distracted', reason: 'unlisted' }),
    app(noTitles('code.exe'), {}, { verdict: 'focus', reason: 'allowed', target: 'VS Code' }),
    app(noTitles(''), {}, { verdict: 'neutral' }),
    // The terminals of Linux and macOS all come as one app, which the profiles we make already allow.
    app(noTitles('system-terminal.exe'), { apps: ['windowsterminal.exe'] }, { verdict: 'focus', reason: 'allowed', target: 'Terminal' }),
    app(win('system-terminal.exe', 'vim'), { apps: [], blockedKeywords: ['windowsterminal.exe'] }, { verdict: 'distracted', reason: 'blocked', statsKey: 'Terminal' }),
    app(win('windowsterminal.exe'), { apps: ['system-terminal.exe'] }, { verdict: 'distracted', reason: 'unlisted', target: 'Windows Terminal' }),
    // Told that the terminal distracts, it has to leave the allowed side under either name.
    call('teachPreset', [$('preset', { apps: ['code.exe', 'windowsterminal.exe'] }), { apps: ['system-terminal.exe'], sites: [] }, 'block'], { has: { apps: ['code.exe'] } }),
    app(noTitles('pop-out-windows.exe', { isSelf: true }), {}, { verdict: 'neutral' }),
    // With titles nothing changes: a browser that has not said its page yet is neither.
    app(win('chrome.exe'), { apps: ['chrome.exe'] }, { verdict: 'neutral' }),
    app({ ...win('chrome.exe'), sees: 'titles' }, { apps: ['chrome.exe'] }, { verdict: 'neutral' }),
    app({ ...win('chrome.exe'), sees: 'everything' }, { apps: ['chrome.exe'] }, { verdict: 'neutral' }),
    call('isNeutralWindow', [noTitles('chrome.exe'), $('preset')], { want: false }),
    call('friendlyTarget', [noTitles('chrome.exe'), $('preset')], { want: 'Chrome' }),
    call('entriesForWindow', ['chrome.exe', '', $('preset'), 'apps'], { want: { apps: ['chrome.exe'], sites: [] } }),
    call('entriesForWindow', ['chrome.exe', '', $('preset')], { want: null }),
    call('entriesForWindow', ['', '', $('preset'), 'apps'], { want: null }),
  ]],
  // The app closes what is blocked if the user wants, but never a browser: it has other pages in it.
  ['no titles: a blocked browser is still known as one', [
    start(), look(noTitles('chrome.exe'), 0, 'noBrowsers', { shieldIntercept: { processName: 'chrome.exe', target: 'Chrome', isBrowser: true } }),
    look(noTitles('safari.exe'), SECOND, 'noBrowsers', { shieldIntercept: { processName: 'safari.exe', target: 'Safari', isBrowser: true } }),
    look(noTitles('steam.exe'), 2 * SECOND, 'noBrowsers', { shieldIntercept: { processName: 'steam.exe', target: 'Steam', isBrowser: false } }),
  ]],
  ['no apps: a timer the user runs, and only being away stops it', [
    start(2), look(blind(), 0, 'normal', { events: [], recordAllowed: false, session: { status: 'focus', currentTarget: '', distractions: {} } }),
    look(blind(), MINUTE, 'normal', { events: [{ kind: 'milestone', percent: 50 }], session: { status: 'focus', focusedMs: MINUTE } }),
    look(blind(61), 90 * SECOND, 'normal', { events: [], session: { status: 'idle' } }),
    look(blind(1), 100 * SECOND, 'normal', { events: [], session: { status: 'focus', distractions: {} } }),
    look(blind(), 3 * MINUTE, 'normal', { justCompleted: true }),
  ]],
  ['no apps: a break still stops the clock', [
    start(), look(blind(), 0, 'normal', nothing), pause(MINUTE, 5), look(blind(), 2 * MINUTE, 'normal', { session: { status: 'paused' } }),
    look(blind(), 6 * MINUTE, 'normal', { events: [{ kind: 'breakOver' }], session: { status: 'focus', focusedMs: MINUTE } }),
  ]],
  ['no apps: nothing to put away either', [
    call('evaluateActiveWindow', [blind(), $('preset')], { want: { verdict: 'focus', target: '', statsKey: '', explicitlyBlocked: false, reason: 'allowed' } }),
    call('entriesForWindow', ['', '', $('preset'), 'nothing'], { want: null }),
    // The connection to the screen is lost in the middle: from seeing apps to a timer, without a nudge.
    start(), look('vlc', 0, 'normal', nothing), look(blind(), MINUTE, 'normal', { events: [], session: { status: 'focus' } }),
  ]],
];

// ---------- damaged data and very long texts ----------

const long = 'very long '.repeat(1000);
const damaged = [
  ['very long texts', [
    call('createSession', ['p', { $: 'long' }, 25, NOW, null], { has: { goalMin: 25 } }),
    call('evaluateActiveWindow', [{ processName: 'chrome.exe', windowTitle: { $: 'long' } }, $('preset')], { has: { reason: 'unlisted', target: 'very long very long very long v…', statsKey: '@other-site' } }),
    call('evaluateActiveWindow', [{ processName: 'msedge.exe', windowTitle: { $: 'dashes' } }, $('preset')], { has: { reason: 'unlisted' } }),
    call('shortTask', [{ $: 'long' }], { want: 'very long very long very long v…' }),
    call('addTask', [[], { id: 'a', text: { $: 'long' } }, '2026-12-23'], { has: { task: { text: 'very long '.repeat(9).trim() } } }),
  ]],
  ['a session with nonsense in it', [
    call('evaluateTick', [{}, {}, {}, 0], { has: { session: { status: 'neutral', task: '' }, justCompleted: true } }),
    call('evaluateTick', [{ goalMin: 25, status: 'dancing', focusedMs: 'many', distractions: [1, 2], timeline: [['focus', null]], tempAllowed: [5, null], lastTick: NOW }, { presets: 'none', tone: 5, blockMode: [] }, { processName: 5, windowTitle: null, idleSeconds: 'x' }, NOW + SECOND], { has: { events: [], session: { status: 'neutral', focusedMs: 0 } } }),
    call('evaluateTick', [{ presetId: 'p', goalMin: 25, status: 'distracted', streakNudges: 1e300, focusedMs: -1e300, lastTick: -1e300 }, $('normal'), $('vlc'), 1e300], { has: { session: { status: 'distracted' } } }),
    call('nextDeadlineMs', [{ goalMin: 25, status: 'idle', idleChecks: -7 }, {}, null, 5], { want: { delayMs: 30_000, checkIdle: true } }),
    call('nextDeadlineMs', [{ goalMin: 25, status: 'idle', idleChecks: 1e99 }, {}, null, 5], { want: { delayMs: 120_000, checkIdle: true } }),
    call('nextDeadlineMs', [{ goalMin: 25, status: 'paused' }, {}, null, 5], { want: null }),
    call('mergeSessionIntoHistory', [[null, 5, { date: 7 }], { goalMin: 25, focusedMs: 60_000, startedAt: NOW }, false, NOW], { want: [{ date: '2026-12-23', focusedMs: 60_000, sessionsCompleted: 0, nudges: 0, distractions: {} }] }),
  ]],
  ['goals out of range', [0, -5, 601, 1e9].map((goal) => call('createSession', ['p', 'a', goal, NOW, null], { has: { goalMin: goal > 1 ? 600 : 1 } }))],
];

// ---------- one address, several sites ----------

// Google's editors are all at docs.google.com, and only the path says which one it is.
const editors = { browserKeywords: ['google docs', 'google sheets', 'google slides', 'google forms'], blockedKeywords: [] };
const editor = (title) => win('chrome.exe', `${title} - Google Chrome`);
const teach = (lists, entry, as, has) => call('teachPreset', [$('preset', lists), { apps: [], sites: [entry] }, as], { has });
const googleEditors = [
  ['an address with its path is that editor and no other', [
    ...[['spreadsheets', 'google sheets'], ['presentation/d/1', 'google slides'], ['forms/u/0', 'google forms'], ['document?usp=1', 'google docs']].flatMap(([path, name]) =>
      editors.browserKeywords.flatMap((other) => [
        call('sameEntry', [`https://docs.google.com/${path}`, other], { want: other === name }),
        call('sameEntry', [other, `docs.google.com/${path}`], { want: other === name }),
      ])),
    // Without one of those paths it is what it always was.
    ...['docs.google.com', 'docs.google', 'docs.google.com/drawings', 'docs.google.com/formsite'].map((entry) => call('sameEntry', [entry, 'google docs'], { want: true })),
    call('sameEntry', ['docs.google.com/forms', 'docs.google.com'], { want: false }),
  ]],
  ['one of them on a list leaves the others where they are', [
    teach(editors, 'docs.google.com/spreadsheets', 'block', { browserKeywords: ['google docs', 'google slides', 'google forms'], blockedKeywords: ['docs.google.com/spreadsheets'] }),
    teach(editors, 'docs.google.com/document', 'block', { browserKeywords: ['google sheets', 'google slides', 'google forms'] }),
    teach({ browserKeywords: ['docs.google.com/document', 'docs.google.com/forms'] }, 'google forms', 'block', { browserKeywords: ['docs.google.com/document'] }),
    teach({ blockedKeywords: ['docs.google.com/spreadsheets', 'docs.google.com/document'] }, 'docs.google.com/document', 'allow', { blockedKeywords: ['docs.google.com/spreadsheets'] }),
    teach({ blockedKeywords: ['docs.google.com/spreadsheets', 'google docs'] }, 'docs.google.com', 'allow', { blockedKeywords: ['docs.google.com/spreadsheets'] }),
  ]],
  ['and the windows are told apart', [
    ...[['Budget - Google Sheets', 'blocked'], ['docs.google.com/spreadsheets/d/1', 'blocked'], ['Notes - Google Docs', 'allowed'], ['docs.google.com/document/d/1', 'allowed'], ['Poll - Google Forms', 'unlisted']].map(([title, reason]) =>
      call('evaluateActiveWindow', [editor(title), $('preset', { browserKeywords: ['google docs'], blockedKeywords: ['docs.google.com/spreadsheets'] }), []], { has: { reason } })),
    call('evaluateActiveWindow', [editor('Budget - Google Sheets'), $('preset', { browserKeywords: ['docs.google.com/spreadsheets'] }), []], { has: { reason: 'allowed' } }),
  ]],
  ['the network block knows no paths, so it leaves an address that others share', [
    call('extractBlockDomains', [['docs.google.com/spreadsheets', 'https://docs.google.com/forms/u/0/', 'google slides']], { want: [] }),
    call('extractBlockDomains', [['docs.google.com', 'example.com/games']], { want: ['docs.google.com', 'example.com', 'www.example.com'] }),
  ]],
];

export function newRules() {
  const zone = 'Europe/Madrid';
  const groups = [
    ['why a window got its verdict', verdicts()], ...unlisted, ...forgotten, ...tones, ...tasks, ['days in a row', chains()], ...checks, ...phones, ...lessSeen, ...damaged, ...googleEditors,
  ];
  return {
    about: 'The rules of 0.4, written by hand.',
    zones: { [zone]: MADRID },
    shared: { ...shared, long, dashes: 'a - '.repeat(1000) },
    groups: groups.map(([name, calls]) => ({ name, zone, calls })),
  };
}
