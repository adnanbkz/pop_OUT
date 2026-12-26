// The achievements (pets/achievements.ts, the same file in the extension and the desktop app).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ACHIEVEMENTS,
  achievementsNow,
  addToFeats,
  cleanFeats,
  forgetCounts,
  type Around,
  type Days,
  type Feats,
} from '../../pets/achievements.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const day = (ms: number, finished = 1) => ({ ms, finished });
const around = (more: Partial<Around> = {}): Around => ({ days: {}, row: 0, growth: {}, ...more });
const session = (more: object = {}) => ({ ms: 25 * MIN, finished: true, nudges: 0, before: {} as Days, ...more });

test('each one has its own id, and those about the same thing ask for more each time', () => {
  assert.equal(new Set(ACHIEVEMENTS.map((one) => one.id)).size, ACHIEVEMENTS.length);
  for (const one of ACHIEVEMENTS) {
    assert.match(one.id, /^[a-z0-9]+$/);
    const goals = ACHIEVEMENTS.filter((other) => other.what === one.what).map((other) => other.goal);
    assert.deepEqual(goals, [...goals].sort((a, b) => a - b), one.what);
  }
  const days = ACHIEVEMENTS.filter((one) => one.what === 'row').map((one) => one.goal);
  assert.ok(Math.max(...days) <= 12, 'the extension cannot count more days in a row');
});

test('the first session wins the first ones, and nothing is won twice', () => {
  const days = { '2026-12-26': day(25 * MIN) };
  const first = addToFeats(undefined, session(), around({ days, row: 1 }));
  assert.deepEqual(first.won, ['done1', 'calm1']);
  assert.deepEqual(first.feats, { ms: 25 * MIN, sessions: 1, days: 1, longest: 25 * MIN, calm: 1, won: ['done1', 'calm1'] });
  const later = { '2026-12-26': day(50 * MIN, 2) };
  const second = addToFeats(first.feats, session({ before: days }), around({ days: later, row: 1 }));
  assert.deepEqual(second.won, []);
  assert.equal(second.feats.days, 1, 'the same day counts once');
});

test('a day counts when it becomes a good one, and a session past midnight can bring two', () => {
  const before = { '2026-12-25': day(8 * MIN, 0) };
  const short = { ...before, '2026-12-26': day(5 * MIN, 0) };
  assert.equal(addToFeats(undefined, session({ ms: 5 * MIN, finished: false, before }), around({ days: short })).feats.days, 0);
  const both = { '2026-12-25': day(18 * MIN, 0), '2026-12-26': day(15 * MIN) };
  assert.equal(addToFeats(undefined, session({ before }), around({ days: both })).feats.days, 2);
});

test('only a finished session of 25 minutes with no reminders is a calm one', () => {
  const calm = (more: object) => addToFeats(undefined, session(more), around()).feats.calm;
  assert.equal(calm({}), 1);
  assert.equal(calm({ nudges: 1 }), 0);
  assert.equal(calm({ ms: 24 * MIN }), 0);
  assert.equal(calm({ finished: false }), 0);
});

test('somebody who was here before starts with what the diary remembers', () => {
  const before = { '2026-12-24': day(HOUR), '2026-12-25': day(HOUR, 2) };
  const now = achievementsNow(undefined, around({ days: before, row: 2 }));
  assert.deepEqual(now.filter((one) => one.won).map((one) => one.one.id), ['hour1', 'done1']);
  assert.equal(now.find((one) => one.one.id === 'row3')?.now, 2);
  const { feats } = addToFeats(undefined, session({ before }), around({ days: { ...before, '2026-12-26': day(25 * MIN) }, row: 3 }));
  assert.deepEqual([feats.ms, feats.sessions, feats.days], [2 * HOUR + 25 * MIN, 4, 3], 'the new session is not counted twice');
  assert.ok(feats.won.includes('row3'));
});

test('the forms of the pets win theirs', () => {
  const growth = { pip: { ms: 0, form: 3 as const }, miso: { ms: 0, form: 2 as const }, axo: { ms: HOUR, form: 1 as const } };
  const { won } = addToFeats(undefined, session({ finished: false }), around({ growth }));
  assert.deepEqual(won, ['pet1', 'last1']);
});

test('what is won stays: with the days in a row broken, and with the diary deleted', () => {
  const had: Feats = { ms: 11 * HOUR, sessions: 12, days: 9, longest: HOUR, calm: 2, won: ['row3'] };
  assert.equal(achievementsNow(had, around()).find((one) => one.one.id === 'row3')?.won, true);
  const left = forgetCounts(had, around()) as Feats;
  assert.deepEqual({ ...left, won: [] }, { ms: 0, sessions: 0, days: 0, longest: 0, calm: 0, won: [] });
  assert.deepEqual(left.won, ['hour1', 'hour10', 'done1', 'done10', 'long45', 'calm1', 'row3']);
  assert.equal(forgetCounts(undefined, around()), undefined, 'nothing to keep, nothing saved');
  assert.deepEqual(addToFeats(left, session(), around()).won, [], 'and is not announced again');
});

test('what was saved is read whatever shape it is in', () => {
  for (const bad of [undefined, null, 3, 'x', []]) assert.equal(cleanFeats(bad), undefined);
  assert.deepEqual(cleanFeats({ ms: -5, sessions: 'many', days: 2.4, longest: Infinity, won: ['row3', 'row3', 'gone', 7, 'hour1'] }), {
    ms: 0, sessions: 0, days: 2, longest: 0, calm: 0, won: ['hour1', 'row3'],
  });
});
