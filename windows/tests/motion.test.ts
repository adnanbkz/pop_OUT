import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { prefersReducedMotion, shouldWalkIn } from '../src/shared/motion.ts';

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
