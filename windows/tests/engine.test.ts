import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allowTargetInSession,
  computeInsights,
  createSession,
  defaultSettings,
  evaluateTick,
  focusScorePercent,
  mergeSessionIntoHistory,
  pauseSession,
  resumeSession,
  secondsUntilNudge,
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
