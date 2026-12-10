// Regression for Codex's finding in X-005: a pet.json with a huge fps made the
// overlay redraw every millisecond. fps is now clamped to 1..MAX_FPS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_FPS, manifestFor, safeFps, spriteStyle, validateManifest } from '../src/shared/pets.ts';

test('safeFps clamps to 1..MAX_FPS and keeps normal values', () => {
  assert.equal(safeFps(6), 6);
  assert.equal(safeFps(1000), MAX_FPS);
  assert.equal(safeFps(0.01), 1);
  assert.equal(safeFps(Number.POSITIVE_INFINITY), 6);
});

test('imported pet.json with fps 1000 is stored capped', () => {
  const m = validateManifest({ ...manifestFor('Fast'), fps: 1000 });
  assert.equal(m.fps, MAX_FPS);
});

test('CSS animation of an old unclamped pet still uses the cap', () => {
  const css = spriteStyle({ ...manifestFor('Old'), fps: 1000 }, 'x.png', 'idle', 96);
  assert.match(css, new RegExp(`animation:pop-sprite ${4 / MAX_FPS}s`));
});
