import assert from 'node:assert/strict';
import test from 'node:test';
import { clockText, formatClock, nextTick, taskError, windowTitle } from '../ui/display.mjs';
import { copy } from '../ui/i18n.mjs';

test('the clock rounds up to the second and never goes below zero', () => {
  assert.equal(formatClock(25 * 60_000), '25:00');
  assert.equal(formatClock(59_001), '01:00');
  assert.equal(formatClock(1), '00:01');
  assert.equal(formatClock(-5), '00:00');
});

test('seconds show only while you look at pop_OUT', () => {
  assert.equal(clockText(90_500, true, copy.en), '01:31');
  assert.equal(clockText(90_500, false, copy.en), '2 min');
  assert.equal(clockText(60_000, false, copy.es), '1 min');
});

test('an unwatched countdown wakes once a minute, on the minute', () => {
  // Focused: the next whole second.
  assert.equal(nextTick(90_500, true), 500);
  assert.equal(nextTick(90_000, true), 1000);
  // Unfocused: the next whole minute, when "2 min" becomes "1 min".
  assert.equal(nextTick(90_500, false), 30_500);
  assert.equal(nextTick(120_000, false), 60_000);
  assert.ok(nextTick(0, false) >= 1);
});

test('the taskbar title shows the minutes left during a session', () => {
  const running = { sessionActive: true, phase: 'running', ms: 23 * 60_000 + 1, task: 'Write report' };
  assert.equal(windowTitle(running, copy.en), '24 min · Write report');
  assert.equal(windowTitle({ ...running, phase: 'distracted' }, copy.es), '24 min · Write report');
  assert.equal(windowTitle({ ...running, phase: 'done', ms: 0 }, copy.en), 'pop_OUT');
  assert.equal(windowTitle({ ...running, sessionActive: false }, copy.en), 'pop_OUT');
});

test('a task of only spaces gets a message instead of doing nothing', () => {
  assert.equal(taskError('   ', copy.en), 'Write what you’ll work on.');
  assert.equal(taskError('', copy.es), 'Escribe en qué vas a trabajar.');
  assert.equal(taskError('  Write report ', copy.en), '');
});
