import assert from 'node:assert/strict';
import test from 'node:test';
import { appPhase, distraction, footerNote, mood, nudged, sessionEffects } from '../ui/focus.mjs';
import { copy } from '../ui/i18n.mjs';

const allowed = new Set(['editor', 'terminal']);

test('only an allowed class earns focus time when detection is on', () => {
  assert.equal(appPhase({ available: true, active: 'Editor' }, allowed), 'running');
  assert.equal(appPhase({ available: true, active: 'Editor Helper' }, allowed), 'distracted');
  assert.equal(appPhase({ available: true, active: null }, allowed), 'waiting');
  assert.equal(appPhase({ available: false, active: 'Editor' }, allowed), 'unavailable');
  assert.equal(appPhase({ available: false, active: null }, new Set()), 'running');
});

test('being away or locked pauses every session, manual ones included', () => {
  assert.equal(appPhase({ available: true, active: 'editor', idle: true }, allowed), 'idle');
  assert.equal(appPhase({ available: true, active: 'editor', locked: true }, allowed), 'idle');
  assert.equal(appPhase({ available: false, active: null, idle: true }, new Set()), 'idle');
  assert.equal(appPhase({ available: false, active: null, locked: true }, new Set()), 'idle');
  assert.equal(appPhase({ available: true, active: 'editor', idle: false, locked: false }, allowed), 'running');
});

test('one continuous distraction gets one nudge, across app switches', () => {
  const started = distraction(null, 'distracted', 10_000);
  assert.equal(started.deadline, 40_000);
  assert.equal(distraction(started, 'distracted', 35_000), started);
  assert.equal(distraction({ ...started, notified: true }, 'distracted', 45_000).notified, true);
});

test('returning, pausing, idling and detection loss cancel the pending nudge', () => {
  const started = distraction(null, 'distracted', 10_000);
  for (const phase of ['running', 'paused', 'unavailable', 'done', 'idle']) {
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

test('a reminder repeats at the chosen interval while you stay distracted', () => {
  const first = nudged(distraction(null, 'distracted', 0), 30_000, 120_000);
  assert.equal(first.notified, true);
  assert.equal(first.deadline, 150_000);
  // Still distracted: the same reminder state carries on until the next deadline.
  assert.equal(distraction(first, 'distracted', 100_000), first);
  assert.equal(nudged(first, 150_000, 120_000).deadline, 270_000);
});

test('with repeats off there is no second reminder', () => {
  const first = nudged(distraction(null, 'distracted', 0), 30_000, 0);
  assert.equal(first.deadline, Infinity);
});

test('a brief window gap keeps the sent state, so a repeat does not restart the grace delay', () => {
  const sent = nudged(distraction(null, 'distracted', 0), 30_000, 120_000);
  const gap = distraction(sent, 'waiting', 40_000);
  const back = distraction(gap, 'distracted', 40_100);
  assert.equal(back.notified, true);
  assert.equal(back.deadline, 150_000);
});

test('the session-finished notice is sent once, when the countdown reaches zero', () => {
  assert.deepEqual(sessionEffects('running', 'done'), ['done']);
  assert.deepEqual(sessionEffects('done', 'done'), []);
  assert.deepEqual(sessionEffects('ready', 'done'), []);
  assert.deepEqual(sessionEffects('running', 'distracted'), []);
});

test('Pip shows a mood for each state', () => {
  assert.equal(mood('running', false), 'happy');
  assert.equal(mood('distracted', false), 'alert');
  assert.equal(mood('distracted', true), 'annoyed');
  assert.equal(mood('done', false), 'celebrate');
  for (const phase of ['ready', 'paused', 'waiting', 'idle', 'unavailable']) {
    assert.equal(mood(phase, false), 'idle');
  }
});

test('the footer never promises nudges that cannot happen', () => {
  const labels = copy.en;
  const base = { available: true, backend: 'wayland', grace: '30' };
  const manualSession = footerNote({ ...base, sessionActive: true, allowedCount: 0, selectedCount: 2 }, labels);
  assert.doesNotMatch(manualSession, /nudges after/);
  assert.equal(manualSession, labels.manualNoApps);
  assert.equal(footerNote({ ...base, sessionActive: false, allowedCount: 0, selectedCount: 0 }, labels), labels.manualNoApps);
  assert.equal(
    footerNote({ ...base, sessionActive: true, allowedCount: 1, selectedCount: 0 }, labels),
    'Local detection on Wayland · Pip nudges after 30s outside your work apps',
  );
  assert.equal(
    footerNote({ ...base, backend: 'x11', sessionActive: false, allowedCount: 0, selectedCount: 1 }, copy.es),
    'Detección local en X11 · Pip te avisa tras 30 s fuera de tus apps',
  );
  assert.equal(footerNote({ available: false, sessionActive: true, allowedCount: 0 }, labels), labels.manual);
});

test('Mac work apps show the correct platform in the footer', () => {
  const state = { available: true, backend: 'macos', selectedCount: 1, grace: 30 };
  assert.match(footerNote(state, copy.es), /macOS/);
});
