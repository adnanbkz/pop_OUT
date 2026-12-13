// Date math under a real DST time zone. node --test runs each file in its own process,
// so setting TZ here does not leak into the other test files.
process.env.TZ = 'Europe/Madrid';

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeInsights,
  createSession,
  defaultSettings,
  evaluateTick,
  localDateKeyDaysAgo,
  mergeSessionIntoHistory,
} from '../src/shared/engine.ts';
import type { ActiveWindow, DailyStat } from '../src/shared/types.ts';

const code: ActiveWindow = {
  processName: 'Code.exe',
  windowTitle: 'main.rs - Visual Studio Code',
  exePath: '',
  isSelf: false,
  idleSeconds: 0,
  timestamp: 0,
};

function day(date: string, minutes: number): DailyStat {
  return { date, focusedMs: minutes * 60_000, sessionsCompleted: 0, nudges: 0, distractions: {} };
}

test('the day after spring-forward is not skipped in the week view or the streak', () => {
  // 2026-03-29 is the 23-hour DST day in Madrid; check from 00:30 the next day.
  const now = new Date(2026, 2, 30, 0, 30).getTime();
  assert.equal(localDateKeyDaysAgo(now, 1), '2026-03-29');
  const history = [day('2026-03-28', 30), day('2026-03-29', 30), day('2026-03-30', 30)];
  const summary = computeInsights(history, now);
  const dates = summary.last7Days.map((d) => d.date);
  assert.deepEqual(dates, [
    '2026-03-24',
    '2026-03-25',
    '2026-03-26',
    '2026-03-27',
    '2026-03-28',
    '2026-03-29',
    '2026-03-30',
  ]);
  assert.equal(summary.weekMin, 90);
  assert.equal(summary.streakDays, 3);
});

test('the day after fall-back is not counted twice', () => {
  // 2026-10-25 is the 25-hour day; 23:30 on it minus 24 h is still the same date.
  const now = new Date(2026, 9, 25, 23, 30).getTime();
  const summary = computeInsights([day('2026-10-24', 10), day('2026-10-25', 10)], now);
  const dates = summary.last7Days.map((d) => d.date);
  assert.equal(new Set(dates).size, 7);
  assert.equal(dates[5], '2026-10-24');
  assert.equal(summary.weekMin, 20);
});

test('a session that crosses midnight is split between the two days', () => {
  const settings = defaultSettings('en');
  const start = new Date(2026, 2, 10, 23, 0).getTime();
  let s = createSession('project', 'Late push', 120, start);
  // Evaluate every 5 minutes (as the idle-check deadline does) for 110 minutes.
  for (let t = start; t <= start + 110 * 60_000; t += 5 * 60_000) {
    s = evaluateTick(s, settings, code, t).session;
  }
  assert.equal(s.focusedMs, 110 * 60_000);
  const history = mergeSessionIntoHistory([], s, false, start + 110 * 60_000);
  const byDate = Object.fromEntries(history.map((d) => [d.date, d.focusedMs / 60_000]));
  assert.deepEqual(byDate, { '2026-03-10': 60, '2026-03-11': 50 });
});
