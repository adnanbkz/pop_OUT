import assert from 'node:assert/strict';
import test from 'node:test';
import { appPhase, distraction } from '../ui/focus.mjs';

const allowed = new Set(['editor', 'terminal']);

test('only an allowed class earns focus time when detection is on', () => {
  assert.equal(appPhase({ available: true, active: 'Editor' }, allowed), 'running');
  assert.equal(appPhase({ available: true, active: 'Editor Helper' }, allowed), 'distracted');
  assert.equal(appPhase({ available: true, active: null }, allowed), 'waiting');
  assert.equal(appPhase({ available: false, active: 'Editor' }, allowed), 'unavailable');
  assert.equal(appPhase({ available: false, active: null }, new Set()), 'running');
});

test('one continuous distraction gets one nudge, across app switches', () => {
  const started = distraction(null, 'distracted', 10_000);
  assert.equal(started.deadline, 40_000);
  assert.equal(distraction(started, 'distracted', 35_000), started);
  assert.equal(distraction({ ...started, notified: true }, 'distracted', 45_000).notified, true);
});

test('returning, pausing and detection loss cancel the pending nudge', () => {
  const started = distraction(null, 'distracted', 10_000);
  for (const phase of ['running', 'paused', 'unavailable', 'done']) {
    assert.equal(distraction(started, phase, 39_999), null);
  }
  assert.equal(distraction(null, 'distracted', 60_000).deadline, 90_000);
});

test('a brief no-window event between distracting apps preserves the deadline', () => {
  const started = distraction(null, 'distracted', 10_000);
  const gap = distraction(started, 'waiting', 20_000);
  assert.equal(distraction(gap, 'distracted', 20_050).deadline, started.deadline);
  assert.equal(distraction(gap, 'waiting', 21_000), null);
  assert.equal(distraction(gap, 'distracted', 21_000).deadline, 51_000);
});

test('the reminder uses the configured delay', () => {
  assert.equal(distraction(null, 'distracted', 10_000, 60_000).deadline, 70_000);
});
