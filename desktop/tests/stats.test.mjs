import assert from 'node:assert/strict';
import test from 'node:test';
import { copy } from '../ui/i18n.mjs';
import { newStats, summaryText, trackStats } from '../ui/stats.mjs';

const min = 60_000;

function replay(steps) {
  let stats = newStats();
  let previous = 'ready';
  for (const [phase, remainingMs] of steps) {
    stats = trackStats(stats, previous, phase, remainingMs);
    previous = phase;
  }
  return stats;
}

test('drifts and the longest streak come from phase changes', () => {
  const stats = replay([
    ['running', 25 * min],
    ['distracted', 21 * min],
    ['running', 21 * min],
    ['waiting', 15 * min],
    ['running', 15 * min],
    ['distracted', 7 * min],
    ['distracted', 7 * min],
    ['running', 7 * min],
    ['done', 0],
  ]);
  assert.equal(stats.drifts, 2);
  // 21 → 7 minutes left: looking at pop_OUT in between does not break the streak.
  assert.equal(stats.longestMs, 14 * min);
  assert.equal(stats.streakFrom, null);
});

test('pausing, being away and losing detection end a streak but are not drifts', () => {
  const stats = replay([
    ['running', 25 * min], ['paused', 20 * min], ['running', 20 * min], ['idle', 18 * min],
    ['running', 18 * min], ['unavailable', 17 * min],
  ]);
  assert.equal(stats.drifts, 0);
  assert.equal(stats.longestMs, 5 * min);
});

test('the summary reads naturally in both languages', () => {
  const finished = { focusedMs: 25 * min, drifts: 2, longestMs: 14 * min };
  assert.equal(summaryText(finished, copy.en, 'en'), 'Focused 25 min · 2 drifts · Longest streak 14 min');
  assert.equal(summaryText(finished, copy.es, 'es'), 'Enfoque: 25 min · 2 distracciones · Racha más larga: 14 min');
  assert.equal(summaryText({ ...finished, drifts: 1 }, copy.en, 'en'), 'Focused 25 min · 1 drift · Longest streak 14 min');
  assert.equal(summaryText({ ...finished, drifts: 0 }, copy.es, 'es'), 'Enfoque: 25 min · sin distracciones · Racha más larga: 14 min');
});
