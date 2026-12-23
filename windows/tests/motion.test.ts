import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { prefersReducedMotion, shouldWalkIn } from '../src/shared/motion.ts';

test('the pet walks in only for nudges, in the firm tone, and never with reduced motion', () => {
  for (const kind of ['distracted', 'blocked', 'test']) {
    assert.equal(shouldWalkIn(kind, 'firm', false), true, kind);
    assert.equal(shouldWalkIn(kind, 'normal', false), false, `${kind}, normal tone`);
    assert.equal(shouldWalkIn(kind, 'soft', false), false, `${kind}, soft tone`);
    assert.equal(shouldWalkIn(kind, 'firm', true), false, `${kind} with reduced motion`);
  }
  assert.equal(shouldWalkIn('milestone', 'firm', false), false);
  assert.equal(shouldWalkIn('motivate', 'firm', false), false);
});

test('no matchMedia (tests, workers): no reduced-motion preference assumed', () => {
  assert.equal(prefersReducedMotion(), false);
});

test('nothing in the look moves for somebody who asked for less motion', () => {
  const css = readFileSync(new URL('../../design/retro.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  // Every animation and transition has to be inside a "no-preference" block.
  let calm = css;
  for (let at = calm.indexOf('@media (prefers-reduced-motion: no-preference)'); at >= 0; at = calm.indexOf('@media (prefers-reduced-motion: no-preference)')) {
    let end = calm.indexOf('{', at) + 1;
    for (let depth = 1; depth; end++) depth += calm[end] === '{' ? 1 : calm[end] === '}' ? -1 : 0;
    calm = calm.slice(0, at) + calm.slice(end);
  }
  assert.ok(calm.length < css.length, 'there are animations to check');
  assert.doesNotMatch(calm, /animation|transition|@keyframes/);
});
