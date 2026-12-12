import { test } from 'node:test';
import assert from 'node:assert/strict';
import { react } from '../src/shared/brain.ts';

const base = { kind: 'distracted', site: 'youtube.com', task: 'Essay', streakNudges: 0, visits: 1, focusedMin: 10 } as const;

test('first distraction is gentle and names the task', () => {
  const r = react(base, 'en', () => 0);
  assert.equal(r.mood, 'alert');
  assert.match(r.text, /Essay/);
  assert.ok(r.offerBreak);
});

test('staying distracted gets firmer', () => {
  assert.equal(react({ ...base, streakNudges: 2 }, 'es', () => 0).mood, 'annoyed');
});

test('a site you keep returning to is called out with its count', () => {
  const r = react({ ...base, visits: 4 }, 'es', () => 0);
  assert.equal(r.mood, 'annoyed');
  assert.match(r.text, /4/);
  assert.match(r.text, /youtube\.com/);
});

test('long focus suggests a real break', () => {
  assert.match(react({ ...base, focusedMin: 55 }, 'en', () => 0).text, /55 min/);
});

test('goal reached celebrates in Spanish', () => {
  const r = react({ kind: 'done', task: 'Tema 3', goalMin: 25 }, 'es', () => 0);
  assert.equal(r.mood, 'celebrate');
  assert.match(r.text, /25/);
});

// EXT-16: a page without a site name used to give "? That's not on the plan".
test('a page with no site name never starts with "?"', () => {
  for (const lang of ['en', 'es'] as const) {
    for (let i = 0; i < 4; i++) {
      const r = react({ ...base, site: '' }, lang, () => i / 4);
      assert.doesNotMatch(r.text, /^¿?\?/, r.text);
      assert.doesNotMatch(r.text, /^¿?[a-zé]/, `starts with a capital: ${r.text}`);
    }
  }
  assert.match(react({ ...base, site: '', streakNudges: 1 }, 'en', () => 0).text, /this page/);
});

// EXT-03: visits are counted per session, so the pet must not say "today".
test('the repeat message talks about this session, not today', () => {
  for (let i = 0; i < 2; i++) {
    assert.doesNotMatch(react({ ...base, visits: 3 }, 'en', () => i / 2).text, /today/);
    assert.doesNotMatch(react({ ...base, visits: 3 }, 'es', () => i / 2).text, /hoy/);
  }
});
