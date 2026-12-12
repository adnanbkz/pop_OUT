import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allowTargetInSession,
  checkpointSession,
  computeInsights,
  createSession,
  defaultSettings,
  evaluateTick,
  focusScorePercent,
  liveFocusedMs,
  maxObservedGapMs,
  mergeSessionIntoHistory,
  nextDeadlineMs,
  pauseSession,
  restoreSession,
  resumeSession,
  secondsUntilNudge,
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
  assert.equal(distDl.checkIdle, false);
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

  assert.deepEqual(restoreSession(old, t0 + 60_000, old.startedAt), { session: null, bank: null });
  assert.deepEqual(restoreSession({ ...old, done: true }, t0 + 60_000), { session: null, bank: null });
  assert.deepEqual(restoreSession(null, t0), { session: null, bank: null });
  assert.deepEqual(restoreSession({ task: 'x' }, t0), { session: null, bank: null });
  assert.deepEqual(restoreSession('garbage', t0), { session: null, bank: null });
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
