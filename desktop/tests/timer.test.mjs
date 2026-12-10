import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession, pause, remaining, resume, status } from '../ui/timer.mjs';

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
