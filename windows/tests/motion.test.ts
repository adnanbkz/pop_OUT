import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { petCanRest, prefersReducedMotion, shouldWalkIn } from '../src/shared/motion.ts';

test('the pet walks in only for nudges, when the user wants it, and never with reduced motion', () => {
  assert.equal(shouldWalkIn('distracted', true, false), true);
  assert.equal(shouldWalkIn('blocked', true, false), true);
  assert.equal(shouldWalkIn('test', true, false), true);
  assert.equal(shouldWalkIn('milestone', true, false), false);
  assert.equal(shouldWalkIn('motivate', true, false), false);
  assert.equal(shouldWalkIn('distracted', false, false), false);
  for (const kind of ['distracted', 'blocked', 'test']) {
    assert.equal(shouldWalkIn(kind, true, true), false, `${kind} with reduced motion`);
  }
});

test('no matchMedia (tests, workers): no reduced-motion preference assumed', () => {
  assert.equal(prefersReducedMotion(), false);
});

test('the walking stride is switched off in the reduced-motion CSS', () => {
  const css = readFileSync(new URL('../src/overlay/overlay.css', import.meta.url), 'utf8');
  const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(block, /\.pet-stage\.walking/);
});

test('the desktop pet holds still when nothing is happening', () => {
  const calm = { hasSession: false, status: 'ready', bubbleOpen: false, menuOpen: false, walking: false, awake: false };
  assert.equal(petCanRest(calm), true, 'no session');
  assert.equal(petCanRest({ ...calm, hasSession: true, status: 'paused' }), true);
  assert.equal(petCanRest({ ...calm, hasSession: true, status: 'idle' }), true, 'away from the PC');
  for (const status of ['focus', 'neutral', 'distracted']) {
    assert.equal(petCanRest({ ...calm, hasSession: true, status }), false, `${status} session`);
  }
  assert.equal(petCanRest({ ...calm, bubbleOpen: true }), false);
  assert.equal(petCanRest({ ...calm, menuOpen: true }), false);
  assert.equal(petCanRest({ ...calm, walking: true }), false);
  assert.equal(petCanRest({ ...calm, awake: true }), false, 'just patted');
});

test('the CSS holds the resting pet and the background main window still', () => {
  const overlay = readFileSync(new URL('../src/overlay/overlay.css', import.meta.url), 'utf8');
  assert.match(overlay, /\.pet-stage\.resting:not\(:hover\) \.pet-sprite \{\s*animation-play-state: paused !important;/);
  const main = readFileSync(new URL('../src/ui/style.css', import.meta.url), 'utf8');
  assert.match(main, /:root\[data-still\] \*,[^{]*\{\s*animation-play-state: paused !important;/);
});
