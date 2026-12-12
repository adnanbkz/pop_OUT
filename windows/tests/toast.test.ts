import assert from 'node:assert/strict';
import test from 'node:test';
import { react } from '../src/shared/brain.ts';
import { DICT, type Lang } from '../src/shared/i18n.ts';
import { toastButtons, toastTagFor } from '../src/shared/toast.ts';

test('with the pet on the desktop, it keeps speaking itself', () => {
  for (const kind of ['distracted', 'blocked', 'milestone', 'done', 'breakOver', 'trayHello', 'back', 'motivate', 'test'] as const) {
    assert.equal(toastTagFor(kind, true), null, kind);
  }
});

test('with the pet hidden, nudges and good news become Windows notifications', () => {
  assert.equal(toastTagFor('distracted', false), 'nudge');
  assert.equal(toastTagFor('blocked', false), 'nudge');
  assert.equal(toastTagFor('milestone', false), 'news');
  assert.equal(toastTagFor('done', false), 'news');
  assert.equal(toastTagFor('breakOver', false), 'news');
  assert.equal(toastTagFor('trayHello', false), 'news');
  assert.equal(toastTagFor('test', false), null, 'the test pop shows the pet');
  assert.equal(toastTagFor('motivate', false), null);
  assert.equal(toastTagFor('back', false), null);
});

test('a nudge notification has the same answers as the bubble, in the user\'s language', () => {
  const nudge = react(
    { kind: 'distracted', target: 'YouTube', task: 'Report', streakNudges: 0, visits: 1, focusedMin: 5 },
    'fr',
    () => 0,
  );
  assert.deepEqual(toastButtons(nudge, 'fr'), [
    { id: 'dismiss', label: DICT.fr.backToWork },
    { id: 'break5', label: DICT.fr.break5 },
    { id: 'allow-once', label: DICT.fr.allowOnce },
  ]);
  const done = react({ kind: 'done', task: 'Report', goalMin: 25 }, 'en', () => 0);
  assert.deepEqual(toastButtons(done, 'en'), [], 'good news needs no buttons');
  for (const lang of Object.keys(DICT) as Lang[]) assert.ok(DICT[lang].desktopPetHiddenHint.trim(), lang);
});
