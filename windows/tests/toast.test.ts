import assert from 'node:assert/strict';
import test from 'node:test';
import { react } from '../src/shared/brain.ts';
import { DICT, type Lang } from '../src/shared/i18n.ts';
import { NudgeToastMemory, toastButtons, toastTagFor } from '../src/shared/toast.ts';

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

test('"Allow this session" on a notification allows what that notification named', () => {
  const memory = new NudgeToastMemory();
  assert.equal(memory.allowTarget(), null, 'nothing shown yet');
  const reddit = react(
    { kind: 'distracted', target: 'Reddit', task: 'Report', streakNudges: 0, visits: 1, focusedMin: 5 },
    'en',
    () => 0,
  );
  memory.shown('nudge', reddit);
  assert.equal(memory.allowTarget(), 'Reddit');

  // Still off track on Reddit, the Instant Shield tucks YouTube away: that notification replaces
  // the Reddit one, and its button must allow YouTube, not Reddit.
  const youtube = react({ kind: 'blocked', target: 'YouTube', task: 'Report' }, 'en', () => 0);
  assert.ok(toastButtons(youtube, 'en').some((b) => b.id === 'allow-once'));
  memory.shown('nudge', youtube);
  assert.equal(memory.allowTarget(), 'YouTube');

  // Good news is a separate notification: the nudge keeps its target.
  memory.shown('news', react({ kind: 'milestone', percent: 50, leftMin: 12, task: 'Report' }, 'en', () => 0));
  assert.equal(memory.allowTarget(), 'YouTube');

  // Taken away: a late click allows nothing.
  memory.removed();
  assert.equal(memory.allowTarget(), null);
});

test('an Instant Shield notification is a nudge too: it stays known until taken away', () => {
  const memory = new NudgeToastMemory();
  assert.equal(memory.isOpen(), false, 'nothing shown yet');
  // Good news alone is not a nudge.
  memory.shown('news', react({ kind: 'milestone', percent: 50, leftMin: 12, task: 'Report' }, 'en', () => 0));
  assert.equal(memory.isOpen(), false);

  // The Shield tucks YouTube away with the pet hidden. Going back to work must take this
  // notification away (not leave it in Action Center and pop the hidden pet out instead).
  const youtube = react({ kind: 'blocked', target: 'YouTube', task: 'Report' }, 'en', () => 0);
  memory.shown(toastTagFor('blocked', false) ?? 'news', youtube);
  assert.equal(memory.isOpen(), true);

  // Also when it replaced a distraction nudge.
  memory.removed();
  const reddit = react(
    { kind: 'distracted', target: 'Reddit', task: 'Report', streakNudges: 0, visits: 1, focusedMin: 5 },
    'en',
    () => 0,
  );
  memory.shown('nudge', reddit);
  memory.shown('nudge', youtube);
  assert.equal(memory.isOpen(), true);
  memory.shown('news', react({ kind: 'done', task: 'Report', goalMin: 25 }, 'en', () => 0));
  assert.equal(memory.isOpen(), true, 'good news leaves the nudge up');

  memory.removed();
  assert.equal(memory.isOpen(), false);
});
