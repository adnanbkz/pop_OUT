import assert from 'node:assert/strict';
import test from 'node:test';
import type { BrainEvent } from '../src/shared/brain.ts';
import { createSession } from '../src/shared/engine.ts';
import { needsBusyCheck, planBubble, releaseHeld } from '../src/shared/quiet.ts';
import type { Session } from '../src/shared/types.ts';

const t0 = 1_700_000_000_000;
const focused = (over: Partial<Session> = {}): Session => ({ ...createSession('project', 'Report', 40, t0), status: 'focus', ...over });

test('not busy: every bubble shows, and a nudge may walk', () => {
  for (const kind of ['distracted', 'milestone', 'motivate', 'back', 'done'] as const) {
    assert.deepEqual(planBubble(kind, false, false), { show: true, hold: false, allowWalk: true }, kind);
  }
});

test('during a presentation or game, good news waits and nudges stay put', () => {
  assert.deepEqual(planBubble('milestone', true, false), { show: false, hold: true, allowWalk: false });
  assert.deepEqual(planBubble('motivate', true, false), { show: false, hold: true, allowWalk: false });
  // "Welcome back" would be stale later: skipped, not held.
  assert.deepEqual(planBubble('back', true, false), { show: false, hold: false, allowWalk: false });
  // Nudges and the goal still show, without the walk across the screen.
  assert.deepEqual(planBubble('distracted', true, false), { show: true, hold: false, allowWalk: false });
  assert.deepEqual(planBubble('blocked', true, false), { show: true, hold: false, allowWalk: false });
  assert.deepEqual(planBubble('done', true, false), { show: true, hold: false, allowWalk: false });
});

test('what the user asks for always shows', () => {
  assert.deepEqual(planBubble('motivate', true, true), { show: true, hold: false, allowWalk: true });
  assert.deepEqual(planBubble('test', true, true), { show: true, hold: false, allowWalk: true });
});

test('Windows is asked only when the answer changes something', () => {
  assert.equal(needsBusyCheck('milestone', false), true);
  assert.equal(needsBusyCheck('back', false), true);
  assert.equal(needsBusyCheck('distracted', true), true, 'decides the walk');
  assert.equal(needsBusyCheck('distracted', false), false, 'no walk wanted: shows either way');
  assert.equal(needsBusyCheck('done', false), false);
});

test('a held milestone shows at the next focused moment, with the minutes left now', () => {
  const held: BrainEvent = { kind: 'milestone', percent: 50, leftMin: 20, task: 'Report' };
  const later = releaseHeld(held, focused({ focusedMs: 32 * 60_000 }));
  assert.deepEqual(later, { show: { ...held, leftMin: 8 }, keep: false });
});

test('a held bubble waits while off track or away, and is dropped when the session ends', () => {
  const held: BrainEvent = { kind: 'motivate' };
  assert.deepEqual(releaseHeld(held, focused({ status: 'distracted' })), { show: null, keep: true });
  assert.deepEqual(releaseHeld(held, focused({ status: 'idle' })), { show: null, keep: true });
  assert.deepEqual(releaseHeld(held, focused({ done: true })), { show: null, keep: false });
  assert.deepEqual(releaseHeld(held, null), { show: null, keep: false });
  assert.deepEqual(releaseHeld(null, focused()), { show: null, keep: false });
  assert.deepEqual(releaseHeld(held, focused()), { show: held, keep: false });
});
