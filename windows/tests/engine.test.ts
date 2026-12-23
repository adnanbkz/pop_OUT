import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  allowTargetInSession,
  checkpointSession,
  computeInsights,
  createSession,
  defaultSettings,
  evaluateTick,
  focusForHistoryMs,
  focusScorePercent,
  forgetSessionHistory,
  liveFocusedMs,
  maxObservedGapMs,
  mergeSessionIntoHistory,
  nextDeadlineMs,
  pauseSession,
  restoreSession,
  resumeSession,
  scrubLegacyDistractions,
  secondsUntilNudge,
  focusOnDayMs,
  sessionForDisk,
  skipUnobservedTime,
} from '../src/shared/engine.ts';
import type { ActiveWindow } from '../src/shared/types.ts';

function win(proc: string, title: string, idleSeconds = 0, timestamp = 0): ActiveWindow {
  return { processName: proc, windowTitle: title, exePath: '', isSelf: false, idleSeconds, timestamp };
}

test('banks focus time, fires distraction nudge after grace period, and welcomes user back', () => {
  const settings = { ...defaultSettings('en'), graceSeconds: 20, nudgeRepeatSeconds: 60 };
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Ship Windows version', 10, t0);

  // Focus in VS Code for 60s
  let out = evaluateTick(s, settings, win('Code.exe', 'main.rs - Visual Studio Code'), t0 + 1_000);
  s = out.session;
  assert.equal(s.status, 'focus');

  out = evaluateTick(s, settings, win('Code.exe', 'main.rs - Visual Studio Code'), t0 + 61_000);
  s = out.session;
  assert.equal(s.focusedMs, 60_000);

  // Drift to Discord: timer stops, grace period starts
  out = evaluateTick(s, settings, win('Discord.exe', '#general - Discord'), t0 + 62_000);
  s = out.session;
  assert.equal(s.status, 'distracted');
  assert.equal(out.events.length, 0);
  assert.equal(secondsUntilNudge(s, settings, t0 + 70_000), 12);

  // After 20s grace -> distraction nudge fires!
  out = evaluateTick(s, settings, win('Discord.exe', '#general - Discord'), t0 + 82_000);
  s = out.session;
  assert.equal(out.events.length, 1);
  assert.equal(out.events[0].kind, 'distracted');
  assert.equal(s.totalNudges, 1);
  assert.equal(s.streakNudges, 1);

  // Return to VS Code -> welcome back event!
  out = evaluateTick(s, settings, win('Code.exe', 'main.rs - Visual Studio Code'), t0 + 85_000);
  s = out.session;
  assert.equal(s.status, 'focus');
  assert.equal(out.events.length, 1);
  assert.equal(out.events[0].kind, 'back');
});

test('pauses on idle, supports timed 5-minute breaks, and reaches goal cleanly', () => {
  const settings = { ...defaultSettings('en'), idleMinutes: 5 };
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Write tests', 1, t0);

  // Idle after 5 min without input
  let out = evaluateTick(s, settings, win('Code.exe', 'VS Code', 310), t0 + 5_000);
  s = out.session;
  assert.equal(s.status, 'idle');

  // 5-min break auto-resumes after 5 min
  s = pauseSession(s, 5, t0 + 10_000);
  out = evaluateTick(s, settings, win('Code.exe', 'VS Code', 0), t0 + 60_000);
  assert.equal(out.session.status, 'paused');

  out = evaluateTick(out.session, settings, win('Code.exe', 'VS Code', 0), t0 + 10_000 + 5 * 60_000);
  s = out.session;
  assert.equal(s.status, 'focus');

  // Complete the 1-minute goal
  out = evaluateTick(s, settings, win('Code.exe', 'VS Code', 0), t0 + 10_000 + 6 * 60_000);
  assert.equal(out.justCompleted, true);
  assert.equal(out.session.done, true);
  assert.equal(out.events.some((e) => e.kind === 'done'), true);
});

test('allowTargetInSession and resumeSession work properly', () => {
  const settings = defaultSettings('en');
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Design UI', 25, t0);
  s = pauseSession(s, null, t0 + 1000);
  s = resumeSession(s, t0 + 5000);
  s = allowTargetInSession(s, 'Spotify');
  const out = evaluateTick(s, settings, win('Spotify.exe', 'Lofi - Spotify'), t0 + 6000);
  assert.equal(out.session.status, 'focus');
});

test('aggregates local daily history, 7-day chart, streak, and top distractions', () => {
  const day = 86_400_000;
  const now = new Date('2026-12-10T14:00:00').getTime();

  let s1 = createSession('project', 'Day 1', 30, now - day);
  s1 = { ...s1, focusedMs: 30 * 60_000, distractedMs: 3 * 60_000, distractions: { YouTube: 2 }, totalNudges: 1, done: true };
  assert.equal(focusScorePercent(s1), 91);

  let s2 = createSession('project', 'Today', 45, now);
  s2 = { ...s2, focusedMs: 45 * 60_000, distractions: { YouTube: 3, Discord: 1 }, totalNudges: 2, done: true };

  let history = mergeSessionIntoHistory([], s1, true, now - day);
  history = mergeSessionIntoHistory(history, s2, true, now);

  const insights = computeInsights(history, now);
  assert.equal(insights.todayMin, 45);
  assert.equal(insights.weekMin, 75);
  assert.equal(insights.streakDays, 2);
  assert.equal(insights.sessionsDone, 2);
  assert.equal(insights.last7Days.length, 7);
  assert.equal(insights.topDistractions[0].name, 'YouTube');
  assert.equal(insights.topDistractions[0].count, 5);
});

test('excludes suspended or idle gap before banking focus time (prevents sleep completion bug)', () => {
  const settings = { ...defaultSettings('en'), idleMinutes: 5 };
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Deep work', 25, t0);

  // Establish focus on VS Code at t0 + 1s
  let out = evaluateTick(s, settings, win('Code.exe', 'main.rs - Visual Studio Code', 0), t0 + 1_000);
  s = out.session;
  assert.equal(s.status, 'focus');

  // Simulate Windows sleeping for 30 minutes (idleSeconds = 1800)
  out = evaluateTick(s, settings, win('Code.exe', 'main.rs - Visual Studio Code', 1800), t0 + 1_000 + 30 * 60_000);
  assert.equal(out.justCompleted, false);
  assert.equal(out.session.done, false);
  assert.equal(out.session.status, 'idle');
  assert.equal(out.session.focusedMs, 0);

  // Partial work (5 min active) followed by 10 min idle -> credits only the 5 active minutes
  let s2 = createSession('project', 'Partial work', 25, t0);
  s2 = evaluateTick(s2, settings, win('Code.exe', 'VS Code', 0), t0 + 1_000).session;
  const out2 = evaluateTick(s2, settings, win('Code.exe', 'VS Code', 600), t0 + 1_000 + 15 * 60_000);
  assert.equal(out2.session.status, 'idle');
  assert.equal(out2.session.focusedMs, 5 * 60_000);
});

test('schedules exact event-driven deadlines without background polling', () => {
  const settings = { ...defaultSettings('en'), graceSeconds: 30, idleMinutes: 5 };
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Event driven', 25, t0);

  // Indefinite pause -> no timer scheduled at all
  const paused = pauseSession(s, null, t0 + 1000);
  assert.equal(nextDeadlineMs(paused, settings, null, t0 + 2000), null);

  // Timed 5-min break -> wakes exactly at break end
  const brk = pauseSession(s, 5, t0 + 1000);
  const brkDl = nextDeadlineMs(brk, settings, null, t0 + 61_000);
  assert.ok(brkDl);
  assert.equal(brkDl.delayMs, 4 * 60_000);
  assert.equal(brkDl.checkIdle, false);

  // Distracted -> wakes exactly at grace period deadline
  const distOut = evaluateTick(s, settings, win('Discord.exe', 'Discord', 0), t0 + 2000);
  const distDl = nextDeadlineMs(distOut.session, settings, null, t0 + 12_000);
  assert.ok(distDl);
  assert.equal(distDl.delayMs, 20_000);
  // Every deadline asks how long the PC has been untouched: no nudge for an empty chair.
  assert.equal(distDl.checkIdle, true);
});

test('wake from sleep does not bank sleeping time, even when a window event runs first', () => {
  // Woken by a key press: Windows reports almost no idle time, so only the gap length shows the sleep.
  const settings = { ...defaultSettings('en'), idleMinutes: 5 };
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Night shift', 50, t0);
  s = evaluateTick(s, settings, win('Code.exe', 'main.rs - Visual Studio Code', 0), t0).session;
  assert.equal(s.status, 'focus');

  const out = evaluateTick(s, settings, win('LockApp.exe', '', 2), t0 + 8 * 3_600_000);
  assert.equal(out.justCompleted, false);
  assert.equal(out.session.done, false);
  assert.ok(out.session.focusedMs <= settings.idleMinutes * 60_000 + 60_000);
  assert.equal(out.session.focusedMs, 0);
  // The live clock doesn't flash the sleep as focus before the next evaluation either.
  assert.equal(liveFocusedMs(s, t0 + 8 * 3_600_000, settings.idleMinutes), 0);
  // Pausing straight after waking doesn't bank the night.
  assert.equal(pauseSession(s, null, t0 + 8 * 3_600_000, settings.idleMinutes).focusedMs, 0);
});

test('normal deadlines and late timers stay inside the watched-gap bound', () => {
  const settings = { ...defaultSettings('en'), idleMinutes: 5 };
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Steady', 50, t0);
  s = evaluateTick(s, settings, win('Code.exe', 'VS Code', 0), t0).session;
  const dl = nextDeadlineMs(s, settings, win('Code.exe', 'VS Code', 0), t0);
  assert.ok(dl && dl.delayMs <= 5 * 60_000);
  // A background timer that fires a minute late still counts in full.
  const late = t0 + dl.delayMs + 60_000;
  assert.ok(late - t0 <= maxObservedGapMs(settings.idleMinutes));
  s = evaluateTick(s, settings, win('Code.exe', 'VS Code', 1), late).session;
  assert.equal(s.focusedMs, dl.delayMs + 60_000);
});

test('distracted sessions keep an idle check so nudges stop for an empty chair', () => {
  const settings = { ...defaultSettings('en'), graceSeconds: 30, nudgeRepeatSeconds: 600, idleMinutes: 2 };
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Read', 25, t0);
  s = evaluateTick(s, settings, win('Discord.exe', 'Discord', 0), t0).session;
  s = evaluateTick(s, settings, win('Discord.exe', 'Discord', 0), t0 + 31_000).session;
  assert.equal(s.totalNudges, 1);
  // Next nudge is 10 min away, but the idle check (2 min) comes first.
  const dl = nextDeadlineMs(s, settings, win('Discord.exe', 'Discord', 0), t0 + 31_000);
  assert.ok(dl);
  assert.equal(dl.checkIdle, true);
  assert.equal(dl.delayMs, 2 * 60_000);
});

test('checkpoint before sleep keeps the minutes up to that moment, resume skips the sleep', () => {
  const settings = { ...defaultSettings('en'), idleMinutes: 5 };
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Lid closes', 50, t0);
  s = evaluateTick(s, settings, win('Code.exe', 'VS Code', 0), t0).session;
  s = checkpointSession(s, settings, t0 + 3 * 60_000);
  assert.equal(s.focusedMs, 3 * 60_000);
  s = skipUnobservedTime(s, t0 + 3 * 3_600_000);
  s = evaluateTick(s, settings, win('Code.exe', 'VS Code', 0), t0 + 3 * 3_600_000 + 10_000).session;
  assert.equal(s.focusedMs, 3 * 60_000 + 10_000);
});

test("'back' survives a neutral hop (Alt-Tab switcher, taskbar), a break and idle", () => {
  const settings = { ...defaultSettings('en'), graceSeconds: 20 };
  const t0 = 1_700_000_000_000;
  const nudged = () => {
    let s = createSession('project', 'Ship it', 50, t0);
    s = evaluateTick(s, settings, win('Code.exe', 'main.rs - Visual Studio Code'), t0).session;
    s = evaluateTick(s, settings, win('Discord.exe', '#general - Discord'), t0 + 1_000).session;
    const out = evaluateTick(s, settings, win('Discord.exe', '#general - Discord'), t0 + 30_000);
    assert.equal(out.events[0]?.kind, 'distracted');
    return out.session;
  };

  // Alt-Tab: Discord -> task switcher (neutral) -> VS Code
  let out = evaluateTick(nudged(), settings, win('explorer.exe', 'Task Switching'), t0 + 31_000);
  assert.equal(out.session.status, 'neutral');
  assert.deepEqual(out.events, []);
  out = evaluateTick(out.session, settings, win('Code.exe', 'main.rs - Visual Studio Code'), t0 + 32_000);
  assert.equal(out.session.status, 'focus');
  assert.deepEqual(
    out.events.map((e) => e.kind),
    ['back'],
  );
  assert.equal(out.session.pendingBack, false);

  // Taskbar click (explorer with an empty title) then VS Code
  out = evaluateTick(nudged(), settings, win('explorer.exe', ''), t0 + 31_000);
  out = evaluateTick(out.session, settings, win('Code.exe', 'main.rs - Visual Studio Code'), t0 + 32_000);
  assert.deepEqual(
    out.events.map((e) => e.kind),
    ['back'],
  );

  // A break taken from the nudge, then back to work
  let s = pauseSession(nudged(), 5, t0 + 31_000);
  s = resumeSession(s, t0 + 60_000);
  out = evaluateTick(s, settings, win('Code.exe', 'main.rs - Visual Studio Code'), t0 + 61_000);
  assert.deepEqual(
    out.events.map((e) => e.kind),
    ['back'],
  );

  // Walked away (idle), then came back to work
  out = evaluateTick(nudged(), settings, win('Discord.exe', '#general - Discord', 400), t0 + 400_000);
  assert.equal(out.session.status, 'idle');
  out = evaluateTick(out.session, settings, win('Code.exe', 'main.rs - Visual Studio Code', 0), t0 + 401_000);
  assert.deepEqual(
    out.events.map((e) => e.kind),
    ['back'],
  );
});

test('no welcome back when the user left a distraction before any nudge', () => {
  const settings = { ...defaultSettings('en'), graceSeconds: 20 };
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Ship it', 50, t0);
  s = evaluateTick(s, settings, win('Discord.exe', '#general - Discord'), t0).session;
  s = evaluateTick(s, settings, win('explorer.exe', 'Task Switching'), t0 + 5_000).session;
  const out = evaluateTick(s, settings, win('Code.exe', 'main.rs - Visual Studio Code'), t0 + 6_000);
  assert.deepEqual(out.events, []);
});

test('deleting the running preset keeps the session working from its start-time copy', () => {
  const settings = defaultSettings('en');
  const preset = settings.presets[0];
  const t0 = 1_700_000_000_000;
  let s = createSession(preset.id, 'Keep going', 25, t0, preset);
  s = evaluateTick(s, settings, win('Code.exe', 'main.rs - Visual Studio Code'), t0).session;
  assert.equal(s.status, 'focus');

  const without = { ...settings, presets: settings.presets.filter((p) => p.id !== preset.id) };
  let out = evaluateTick(s, without, win('Discord.exe', '#general - Discord'), t0 + 10_000);
  assert.equal(out.session.status, 'distracted');
  out = evaluateTick(out.session, without, win('Code.exe', 'main.rs - Visual Studio Code'), t0 + 20_000);
  assert.equal(out.session.status, 'focus');
  // ...and it still has deadlines, so it can't freeze on "Waiting".
  assert.ok(nextDeadlineMs(out.session, without, win('Code.exe', 'x'), t0 + 20_000));

  // The copy is independent: editing the live preset later doesn't mutate the snapshot.
  preset.apps.push('notepad.exe');
  assert.ok(!s.presetSnapshot?.apps.includes('notepad.exe'));
});

test('a saved session resumes after a restart without counting the downtime', () => {
  const settings = defaultSettings('en');
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Survive a crash', 25, t0);
  s = evaluateTick(s, settings, win('Code.exe', 'VS Code'), t0).session;
  s = evaluateTick(s, settings, win('Code.exe', 'VS Code'), t0 + 20_000).session;
  const saved = JSON.parse(JSON.stringify(s)); // as read back from session.json

  const restartAt = t0 + 20_000 + 3 * 60_000; // three minutes later
  const r = restoreSession(saved, restartAt);
  assert.equal(r.bank, null);
  assert.ok(r.session);
  assert.equal(r.session.focusedMs, 20_000);
  assert.equal(r.session.lastTick, restartAt);
  assert.equal(r.session.status, 'neutral');
  assert.equal(liveFocusedMs(r.session, restartAt + 5_000), 20_000, 'nothing counts until re-checked');
  const next = evaluateTick(r.session, settings, win('Code.exe', 'VS Code'), restartAt + 1_000).session;
  assert.equal(next.status, 'focus');
  assert.equal(next.focusedMs, 20_000);
});

test('restore keeps a pause paused, banks an old session, and ignores junk or already-banked ones', () => {
  const t0 = 1_700_000_000_000;
  const paused = pauseSession(createSession('project', 'Break', 25, t0), 5, t0 + 1_000);
  assert.equal(restoreSession(paused, t0 + 60_000).session?.status, 'paused');

  const old = { ...createSession('project', 'Yesterday', 25, t0), focusedMs: 10 * 60_000 };
  const r = restoreSession(old, t0 + 10 * 3_600_000);
  assert.equal(r.session, null);
  assert.equal(r.bank?.task, 'Yesterday');

  // Nothing to resume or bank: the file goes (final review round 1: it stayed on disk with the
  // task name and detours until the next session overwrote it).
  const discard = { session: null, bank: null, discard: true };
  assert.deepEqual(restoreSession(old, t0 + 60_000, old.startedAt), discard, 'already banked');
  assert.deepEqual(restoreSession({ ...old, done: true }, t0 + 60_000), discard, 'finished');
  assert.deepEqual(restoreSession({ task: 'x' }, t0), discard, 'not a session');
  assert.deepEqual(restoreSession('garbage', t0), discard, 'not JSON');
  // No file at all: nothing to delete.
  assert.deepEqual(restoreSession(null, t0), { session: null, bank: null, discard: false });
  // Resumed or banked: those paths deal with the file themselves.
  assert.equal(restoreSession(old, t0 + 60_000).discard, false);
  assert.equal(restoreSession(old, t0 + 10 * 3_600_000).discard, false);
});

// "Reset local history" while a session runs (final review round 1): the session's minutes and
// detours from before the reset were added to the new, empty history when it ended.
test('a session running during "Reset local history" adds only what came after the reset', () => {
  const settings = defaultSettings('en');
  const t0 = 1_700_000_000_000;
  const resetAt = t0 + 32 * 60_000;
  const before = {
    ...createSession('project', 'Secret project X', 60, t0),
    status: 'focus' as const,
    focusedMs: 30 * 60_000,
    distractions: { YouTube: 3 },
    targetVisits: { YouTube: 3 },
    totalNudges: 2,
    focusByDay: { '2023-11-14': 30 * 60_000 },
    timeline: [['focus', 30 * 60_000]] as Array<['focus', number]>,
    // Last checked two minutes ago, still focused: those two minutes are from before the reset too.
    lastTick: resetAt - 2 * 60_000,
    since: resetAt - 2 * 60_000,
  };

  let s = forgetSessionHistory(before, settings, resetAt);
  // The goal keeps its progress...
  assert.equal(s.focusedMs, 32 * 60_000);
  assert.equal(liveFocusedMs(s, resetAt), 32 * 60_000);
  assert.equal(s.totalNudges, 2);
  // ...but nothing gathered before the reset is left, in memory or in session.json.
  assert.deepEqual(s.distractions, {});
  assert.deepEqual(s.focusByDay, {});
  assert.deepEqual(s.timeline, []);
  assert.equal(s.targetVisits, undefined);
  const onDisk = JSON.stringify(sessionForDisk(s));
  assert.doesNotMatch(onDisk, /YouTube/);
  // Stopped right away: nothing is added.
  assert.deepEqual(mergeSessionIntoHistory([], s, false, resetAt + 1_000), []);

  // Survives a restart, then 10 more minutes of work and one YouTube detour.
  s = restoreSession(JSON.parse(onDisk), resetAt + 1_000).session!;
  let at = resetAt + 1_000;
  for (let i = 0; i < 5; i++) {
    at += 2 * 60_000;
    s = evaluateTick(s, settings, win('Code.exe', 'main.rs - Visual Studio Code'), at).session;
  }
  s = evaluateTick(s, settings, win('chrome.exe', 'lofi - YouTube - Google Chrome'), at + 1_000).session;
  s = evaluateTick(s, settings, win('Code.exe', 'main.rs - Visual Studio Code'), at + 2_000).session;
  const history = mergeSessionIntoHistory([], s, false, at + 3_000);
  assert.equal(history.length, 1);
  assert.equal(history[0].focusedMs, s.focusedMs - 32 * 60_000);
  assert.ok(history[0].focusedMs >= 8 * 60_000 && history[0].focusedMs <= 10 * 60_000, String(history[0].focusedMs));
  assert.deepEqual(history[0].distractions, { YouTube: 1 });
  assert.equal(history[0].nudges, 0);
});

// A reset session banked when pop_OUT next opens, more than an hour later (round 2, L1-4): the
// start-up notice said "Its 30 min of focus were saved to your stats" while the stats got nothing,
// because the notice counted the minutes from before the reset too.
test('a session banked at start-up reports only the focus it added to the stats', () => {
  const settings = defaultSettings('en');
  const t0 = 1_700_000_000_000;
  const resetAt = t0 + 30 * 60_000;
  const before = {
    ...createSession('project', 'Secret project X', 60, t0),
    status: 'focus' as const,
    focusedMs: 30 * 60_000,
    distractions: { YouTube: 3 },
    totalNudges: 2,
    lastTick: resetAt,
    since: resetAt,
  };
  // Reset, then pop_OUT quits a second later and opens again two hours after that.
  const reset = forgetSessionHistory(before, settings, resetAt + 1_000);
  const onDisk = JSON.parse(JSON.stringify(sessionForDisk(reset)));
  const banked = restoreSession(onDisk, resetAt + 2 * 3_600_000).bank!;
  assert.ok(banked);
  assert.equal(focusForHistoryMs(banked), 0);
  assert.deepEqual(mergeSessionIntoHistory([], banked, false, banked.lastTick), []);

  // Ten more minutes after the reset: the notice and the stats agree on them.
  const later = { ...onDisk, focusedMs: onDisk.focusedMs + 10 * 60_000, lastTick: onDisk.lastTick + 10 * 60_000 };
  const bankedLater = restoreSession(later, later.lastTick + 2 * 3_600_000).bank!;
  const history = mergeSessionIntoHistory([], bankedLater, false, bankedLater.lastTick);
  assert.equal(focusForHistoryMs(bankedLater), 10 * 60_000);
  assert.equal(history[0].focusedMs, focusForHistoryMs(bankedLater));

  // No reset: everything counts, and under 15 seconds nothing does (it isn't saved either).
  const plain = { ...createSession('project', 'Ship it', 25, t0), focusedMs: 20 * 60_000 };
  assert.equal(focusForHistoryMs(plain), 20 * 60_000);
  const short = { ...plain, focusedMs: 10_000 };
  assert.equal(focusForHistoryMs(short), 0);
  assert.deepEqual(mergeSessionIntoHistory([], short, false, t0), []);
  // A finished session is always saved, however short.
  assert.equal(focusForHistoryMs(short, true), 10_000);
});

test('the start-up notice counts the minutes the stats got, not the whole session', () => {
  const app = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');
  const boot = app.slice(app.indexOf('if (left.bank) {'), app.indexOf("'sessionBanked'"));
  assert.match(boot, /focusForHistoryMs\(left\.bank\)/);
  assert.doesNotMatch(boot, /left\.bank\.focusedMs/);
});

test('idle re-check backs off while nobody is there, and resets once they are back', () => {
  const settings = defaultSettings('en'); // idle after 5 min
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Away', 50, t0);
  s = evaluateTick(s, settings, win('Code.exe', 'VS Code'), t0).session;
  let at = t0 + 5 * 60_000;
  s = evaluateTick(s, settings, win('Code.exe', 'VS Code', 300), at).session;
  assert.equal(s.status, 'idle');
  const delays: number[] = [];
  for (let i = 0; i < 5; i++) {
    const next = nextDeadlineMs(s, settings, win('Code.exe', 'VS Code', 300), at);
    assert.ok(next?.checkIdle);
    delays.push(next.delayMs);
    at += next.delayMs;
    s = evaluateTick(s, settings, win('Code.exe', 'VS Code', (at - t0) / 1000), at).session;
    assert.equal(s.status, 'idle');
  }
  assert.deepEqual(delays, [30_000, 60_000, 120_000, 120_000, 120_000]);

  s = evaluateTick(s, settings, win('Code.exe', 'VS Code', 0), at + 1_000).session;
  assert.equal(s.status, 'focus');
  assert.equal(s.idleChecks, 0);
});

test('coming back from idle counts the time since the last input as focus', () => {
  const settings = defaultSettings('en');
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Back at it', 50, t0);
  s = evaluateTick(s, settings, win('Code.exe', 'VS Code'), t0).session;
  s = evaluateTick(s, settings, win('Code.exe', 'VS Code', 300), t0 + 5 * 60_000).session;
  assert.equal(s.status, 'idle');
  const idleBanked = s.focusedMs;

  // Next fallback check 30 s later: typing again, last key 3 s ago.
  const back = t0 + 5 * 60_000 + 30_000;
  s = evaluateTick(s, settings, win('Code.exe', 'VS Code', 3), back).session;
  assert.equal(s.status, 'focus');
  assert.equal(s.focusedMs, idleBanked + 3_000);
  // Never more than the time since the last check.
  let s2 = createSession('project', 'x', 50, t0);
  s2 = evaluateTick(s2, settings, win('Code.exe', 'VS Code'), t0).session;
  s2 = evaluateTick(s2, settings, win('Code.exe', 'VS Code', 300), t0 + 5 * 60_000).session;
  const banked2 = s2.focusedMs;
  s2 = evaluateTick(s2, settings, win('Code.exe', 'VS Code', 200), t0 + 5 * 60_000 + 1_000).session;
  assert.equal(s2.status, 'focus');
  assert.equal(s2.focusedMs, banked2 + 1_000);
});

test('the saved session never contains the active app, site or window title', () => {
  const settings = defaultSettings('en');
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Private', 25, t0);
  s = evaluateTick(s, settings, win('chrome.exe', 'Bank statement - Inbox - Google Chrome'), t0).session;
  assert.match(s.currentTitle, /Bank statement/);
  const onDisk = JSON.stringify(sessionForDisk(s));
  assert.doesNotMatch(onDisk, /Bank statement|chrome/i);
  assert.equal(sessionForDisk(s).task, 'Private');
  assert.ok(restoreSession(JSON.parse(onDisk), t0 + 60_000).session);
});

test('history never stores raw page titles: unknown tabs and Store apps go to "other" buckets', () => {
  const settings = defaultSettings('en');
  const t0 = 1_700_000_000_000;
  const visit = (s: ReturnType<typeof createSession>, w: ActiveWindow, at: number) =>
    evaluateTick(evaluateTick(s, settings, w, at).session, settings, win('Code.exe', 'main.rs - Visual Studio Code'), at + 1_000)
      .session;
  let s = createSession('project', 'Write report', 60, t0);
  s = evaluateTick(s, settings, win('Code.exe', 'main.rs - Visual Studio Code'), t0).session;

  // An unknown page: the live nudge may name it, the saved stats must not.
  const page = win('chrome.exe', 'Severance payment calculator 2026 - Google Chrome');
  const distracted = evaluateTick(s, { ...settings, graceSeconds: 5 }, page, t0 + 60_000).session;
  assert.match(distracted.currentTarget, /Severance/);
  s = visit(s, page, t0 + 60_000);
  // A well-known site that is not on any list, a blocked site, an unknown app and a Store app.
  s = visit(s, win('msedge.exe', 'Home - Facebook - Microsoft​ Edge'), t0 + 120_000);
  s = visit(s, win('chrome.exe', 'lofi beats - YouTube - Google Chrome'), t0 + 180_000);
  s = visit(s, win('foo.exe', 'Quarterly salaries.xlsx - Foo'), t0 + 240_000);
  s = visit(s, win('ApplicationFrameHost.exe', 'Inbox - private@example.com - Mail'), t0 + 300_000);

  const history = mergeSessionIntoHistory([], { ...s, focusedMs: 10 * 60_000 }, false, t0 + 360_000);
  const saved = JSON.stringify(history);
  assert.deepEqual(history[0].distractions, {
    '@other-site': 1,
    Facebook: 1,
    YouTube: 1,
    Foo: 1,
    '@other-app': 1,
  });
  assert.doesNotMatch(saved, /Severance|salaries|Inbox|private@/);
});

test('a site the user blocked by address is counted under their own list entry', () => {
  const settings = defaultSettings('en');
  settings.presets[0].blockedKeywords.push('marca.com');
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Write report', 60, t0);
  s = evaluateTick(s, settings, win('chrome.exe', 'Real Madrid gana 3-0 | Marca - Google Chrome'), t0).session;
  assert.equal(s.status, 'distracted');
  assert.deepEqual(s.distractions, { 'marca.com': 1 });
});

test('the "N times" nudge still counts visits to the exact page', () => {
  const settings = { ...defaultSettings('en'), graceSeconds: 5 };
  const t0 = 1_700_000_000_000;
  const page = win('chrome.exe', 'Severance payment calculator 2026 - Google Chrome');
  const other = win('chrome.exe', 'Some other unknown page - Google Chrome');
  const work = win('Code.exe', 'main.rs - Visual Studio Code');
  let s = createSession('project', 'Write report', 60, t0);
  let at = t0;
  for (const w of [page, work, other, work, page, work, page]) {
    s = evaluateTick(s, settings, w, (at += 1_000)).session;
  }
  const out = evaluateTick(s, settings, page, at + 10_000);
  const nudge = out.events.find((e) => e.kind === 'distracted');
  assert.ok(nudge && nudge.kind === 'distracted');
  assert.equal(nudge.visits, 3, 'three visits to this page (not four unknown pages)');
  assert.equal(out.session.distractions['@other-site'], 4);
});

test('the saved session drops allowed page titles and live visit counts', () => {
  const t0 = 1_700_000_000_000;
  let s = createSession('project', 'Private', 25, t0);
  s = allowTargetInSession(s, 'Severance payment calculator 20…');
  s = allowTargetInSession(s, 'YouTube');
  // A page may be called like a program: only the names this app gives are safe.
  s = allowTargetInSession(s, 'Private Payroll.exe');
  s = { ...s, targetVisits: { 'Severance payment calculator 20…': 2 } };
  const onDisk = sessionForDisk(s);
  assert.deepEqual(onDisk.tempAllowed, ['YouTube']);
  assert.equal(onDisk.targetVisits, undefined);
  assert.doesNotMatch(JSON.stringify(onDisk), /Severance|Payroll/);
  // Memory keeps the allowance for the rest of this run.
  assert.equal(s.tempAllowed.length, 3);
});

test('old history with page titles is scrubbed into one "other" count', () => {
  const presets = defaultSettings('en').presets;
  presets[0].blockedKeywords.push('marca.com');
  const old = [
    {
      date: '2026-12-01',
      focusedMs: 60_000,
      sessionsCompleted: 1,
      nudges: 3,
      distractions: { YouTube: 2, 'Severance payment calculator 20…': 1, 'Personal': 2, 'marca.com': 1, Discord: 1 },
    },
  ];
  const clean = scrubLegacyDistractions(old, presets);
  assert.deepEqual(clean[0].distractions, { YouTube: 2, '@other': 3, 'marca.com': 1, Discord: 1 });
  assert.equal(clean[0].focusedMs, 60_000);
  assert.deepEqual(scrubLegacyDistractions(clean, presets), clean, 'running it again changes nothing');
});

const T0 = 1_700_000_000_000;
const WORK = win('Code.exe', 'main.rs - Visual Studio Code');
const CHAT = win('Discord.exe', '#general - Discord');
const VIDEO = win('chrome.exe', 'Cats - YouTube - Google Chrome');
const SWITCHER = win('explorer.exe', 'Task Switching');

/** Plays windows on a session: [seconds from the start, window]. Returns every event with its second. */
function play(session: ReturnType<typeof createSession>, settings: ReturnType<typeof defaultSettings>, steps: Array<[number, ActiveWindow]>) {
  const seen: Array<[number, string]> = [];
  let s = session;
  for (const [sec, w] of steps) {
    const out = evaluateTick(s, settings, w, T0 + sec * 1000);
    s = out.session;
    for (const e of out.events) seen.push([sec, e.kind]);
  }
  return { s, seen };
}

test('hopping between distractions still gets the nudge: the grace period is shared', () => {
  const settings = { ...defaultSettings('en'), graceSeconds: 30 };
  const start = createSession('project', 'Report', 50, T0);
  // A new distraction every 10 s, never 30 s in the same one.
  const { s, seen } = play(start, settings, [[0, WORK], [60, CHAT], [70, VIDEO], [80, CHAT], [90, VIDEO]]);
  assert.deepEqual(seen, [[90, 'distracted']]);
  assert.equal(s.totalNudges, 1);
});

test('a peek at the work window does not reset the grace period, 20 s of work does', () => {
  const settings = { ...defaultSettings('en'), graceSeconds: 30 };
  const start = () => createSession('project', 'Report', 50, T0);
  const peek = play(start(), settings, [[0, CHAT], [25, WORK], [30, CHAT], [35, CHAT]]);
  assert.deepEqual(peek.seen, [[35, 'distracted']]);
  const worked = play(start(), settings, [[0, CHAT], [25, WORK], [45, CHAT], [50, CHAT], [74, CHAT]]);
  assert.deepEqual(worked.seen, []);
  // Work split by Alt-Tab still adds up to 20 s.
  const split = play(start(), settings, [[0, CHAT], [25, WORK], [36, SWITCHER], [37, WORK], [47, CHAT], [70, CHAT]]);
  assert.deepEqual(split.seen, []);
});

test('Alt-Tab during a distraction neither restarts the nudges nor counts another visit', () => {
  const settings = { ...defaultSettings('en'), graceSeconds: 10, nudgeRepeatSeconds: 60 };
  const start = createSession('project', 'Report', 50, T0);
  const { s, seen } = play(start, settings, [[0, CHAT], [10, CHAT], [20, SWITCHER], [21, CHAT], [31, CHAT], [69, CHAT], [70, CHAT]]);
  assert.deepEqual(seen, [[10, 'distracted'], [70, 'distracted']]);
  assert.equal(s.streakNudges, 2);
  assert.equal(Object.values(s.distractions).reduce((a, b) => a + b, 0), 1);
});

test('a nudge that is already due waits a moment after a hop', () => {
  const settings = { ...defaultSettings('en'), graceSeconds: 10, nudgeRepeatSeconds: 15 };
  const start = createSession('project', 'Report', 50, T0);
  const { seen } = play(start, settings, [[0, CHAT], [10, CHAT], [12, WORK], [27, VIDEO], [31, VIDEO], [32, VIDEO]]);
  assert.deepEqual(seen, [[10, 'distracted'], [12, 'back'], [32, 'distracted']]);
});

test('after three unanswered nudges the pet waits quietly, and starts again after real work', () => {
  const settings = { ...defaultSettings('en'), graceSeconds: 10, nudgeRepeatSeconds: 60 };
  const start = createSession('project', 'Report', 90, T0);
  const steps: Array<[number, ActiveWindow]> = [];
  for (let sec = 0; sec <= 1200; sec += 10) steps.push([sec, CHAT]);
  const long = play(start, settings, steps);
  assert.deepEqual(long.seen.map(([sec]) => sec), [10, 70, 130]);
  assert.equal(secondsUntilNudge(long.s, settings, T0 + 1_200_000), null);
  // The only thing left to check is whether somebody is still there.
  const dl = nextDeadlineMs(long.s, settings, CHAT, T0 + 1_200_000);
  assert.deepEqual(dl, { delayMs: 5 * 60_000, checkIdle: true });
  const again = play(long.s, settings, [[1201, WORK], [1230, CHAT], [1240, CHAT]]);
  assert.deepEqual(again.seen, [[1201, 'back'], [1240, 'distracted']]);
});

test('coming back after time away starts a new detour', () => {
  const settings = { ...defaultSettings('en'), graceSeconds: 10, nudgeRepeatSeconds: 60 };
  const start = createSession('project', 'Report', 90, T0);
  const away = win('Discord.exe', '#general - Discord', 300);
  const { seen } = play(start, settings, [[0, CHAT], [10, CHAT], [70, CHAT], [130, CHAT], [400, away], [500, CHAT], [509, CHAT], [510, CHAT]]);
  assert.deepEqual(seen, [[10, 'distracted'], [70, 'distracted'], [130, 'distracted'], [510, 'distracted']]);
});

test('a short session never finishes by itself with nobody at the PC', () => {
  const settings = { ...defaultSettings('en'), idleMinutes: 5 };
  for (const goal of [1, 2, 3, 5, 9]) {
    let s = createSession('project', 'Quick one', goal, T0);
    s = evaluateTick(s, settings, WORK, T0).session;
    // Nobody touches anything after the start. Run every deadline the app would schedule.
    let now = T0;
    for (let i = 0; i < 40 && !s.done; i++) {
      const dl = nextDeadlineMs(s, settings, win('Code.exe', 'main.rs - Visual Studio Code', (now - T0) / 1000), now);
      if (!dl) break;
      now += dl.delayMs;
      const idle = dl.checkIdle ? (now - T0) / 1000 : 0;
      s = evaluateTick(s, settings, win('Code.exe', 'main.rs - Visual Studio Code', idle), now).session;
    }
    assert.equal(s.done, false, `${goal} min`);
    assert.equal(s.status, 'idle', `${goal} min`);
  }
});

test('an empty chair is never nudged with the default settings', () => {
  const settings = defaultSettings('en');
  let s = createSession('project', 'Report', 50, T0);
  s = evaluateTick(s, settings, CHAT, T0).session;
  let now = T0;
  for (let i = 0; i < 40; i++) {
    const dl = nextDeadlineMs(s, settings, win('Discord.exe', '#general - Discord', (now - T0) / 1000), now);
    if (!dl) break;
    now += dl.delayMs;
    s = evaluateTick(s, settings, win('Discord.exe', '#general - Discord', dl.checkIdle ? (now - T0) / 1000 : 0), now).session;
  }
  assert.equal(s.status, 'idle');
  assert.ok(s.totalNudges <= 3);
});

test('the name of the last distraction stays in memory and a restart begins a new detour', () => {
  const settings = { ...defaultSettings('en'), graceSeconds: 10 };
  const secret = win('chrome.exe', 'Severance payment calculator 2026 - Google Chrome');
  const { s } = play(createSession('project', 'Report', 50, T0), settings, [[0, secret], [10, secret]]);
  assert.ok(s.lastDetour);
  assert.doesNotMatch(JSON.stringify(sessionForDisk(s)), /Severance/);
  const restored = restoreSession(JSON.parse(JSON.stringify(sessionForDisk(s))), T0 + 20_000).session;
  assert.ok(restored);
  assert.equal(restored.driftMs, 0);
  assert.equal(restored.lastNudgeAt, null);
});

test('once the goal is reached, the Shield leaves the window alone', () => {
  const settings = { ...defaultSettings('en'), blockMode: 'strict' as const };
  let s = evaluateTick(createSession('project', 'Report', 2, T0), settings, WORK, T0).session;
  s = evaluateTick(s, settings, WORK, T0 + 60_000).session;
  const early = evaluateTick(s, settings, CHAT, T0 + 90_000);
  assert.equal(early.shieldIntercept?.processName, CHAT.processName);
  const out = evaluateTick(s, settings, CHAT, T0 + 121_000);
  assert.deepEqual([out.justCompleted, out.shieldIntercept], [true, null]);
});

test('the minutes of the last day are those the diary gives it', () => {
  const s = { ...createSession('project', 'Report', 50, T0), focusedMs: 50 * 60_000, focusByDay: { '2026-12-22': 30 * 60_000, '2026-12-23': 20 * 60_000 } };
  assert.equal(focusOnDayMs(s, true, '2026-12-23'), 20 * 60_000);
  assert.equal(focusOnDayMs(s, true, '2026-12-24'), 0, 'banked the next day: nothing was done that day');
  assert.equal(focusOnDayMs({ ...s, focusByDay: undefined }, true, '2026-12-23'), 50 * 60_000, 'not kept by day: all on the last one');
  assert.equal(focusOnDayMs({ ...s, focusByDay: { '2026-12-23': 5 * 60_000 }, forgottenFocusMs: 45 * 60_000 }, true, '2026-12-23'), 5 * 60_000);
  assert.equal(focusOnDayMs({ ...s, focusedMs: 9_000, focusByDay: { '2026-12-23': 9_000 } }, false, '2026-12-23'), 0, 'too short to count');
});
