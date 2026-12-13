import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession, pause, remaining, restoreSession, resume, status } from '../ui/timer.mjs';

test('a late display callback still computes the correct remaining time', () => {
  const session = createSession(60_000, 20);
  assert.equal(remaining(session, 27_520), 32_500);
  assert.equal(status(session, 27_520), 'running');
});

test('pausing freezes the remaining time until a new deadline is set', () => {
  const running = createSession(60_000, 0);
  const paused = pause(running, 12_345);
  assert.equal(status(paused, 75_000), 'paused');
  assert.equal(remaining(paused, 75_000), 47_655);
  const resumed = resume(paused, 75_000);
  assert.equal(remaining(resumed, 76_000), 46_655);
});

test('the countdown finishes at zero and cannot resume after completion', () => {
  const session = createSession(60_000, 0);
  assert.equal(status(session, 60_000), 'done');
  assert.equal(remaining(session, 70_000), 0);
  assert.equal(status(resume(pause(session, 70_000), 80_000), 80_000), 'done');
});

test('time without input before the idle signal is given back', () => {
  const session = createSession(25 * 60_000, 0);
  // Idle detected 10 minutes in, after the 5-minute away delay.
  const paused = pause(session, 10 * 60_000, 5 * 60_000);
  assert.equal(remaining(paused, 10 * 60_000), 20 * 60_000);
});

test('never more than the time since the countdown last started', () => {
  const resumed = resume(pause(createSession(25 * 60_000, 0), 60_000), 600_000);
  // Counting again for only 2 minutes when the 5-minute idle signal arrives.
  const paused = pause(resumed, 720_000, 5 * 60_000);
  assert.equal(remaining(paused, 720_000), 24 * 60_000);
});

test('a restored session waits, paused, with the time it had left', () => {
  const restored = restoreSession(55_000);
  assert.equal(status(restored, 1_000_000), 'paused');
  assert.equal(remaining(restored, 1_000_000), 55_000);
  assert.equal(remaining(resume(restored, 0), 5_000), 50_000);
});
