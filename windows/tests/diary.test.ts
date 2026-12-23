import assert from 'node:assert/strict';
import test from 'node:test';
import { daysInARow, weekOf } from '../src/shared/diary.ts';
import type { DailyStat } from '../src/shared/types.ts';

// A Wednesday, at noon in the computer's own time zone.
const now = new Date(2026, 11, 23, 12).getTime();
const day = (date: string, minutes: number, over: Partial<DailyStat> = {}): DailyStat => ({
  date, focusedMs: minutes * 60_000, sessionsCompleted: 0, nudges: 0, distractions: {}, ...over,
});
const ago = (n: number) => new Date(2026, 11, 23 - n, 12).toLocaleDateString('sv');

test('the week starts on the day it starts in that country', () => {
  const dates = (firstDay: number) => weekOf([], now, 0, firstDay).days.map((d) => d.date);
  assert.deepEqual([dates(1)[0], dates(1)[6]], ['2026-12-21', '2026-12-27'], 'Monday');
  assert.deepEqual([dates(0)[0], dates(0)[6]], ['2026-12-20', '2026-12-26'], 'Sunday');
  assert.deepEqual([dates(6)[0], dates(6)[6]], ['2026-12-19', '2026-12-25'], 'Saturday');
  assert.deepEqual(weekOf([], now, 0, 1).days.map((d) => d.when), ['past', 'past', 'today', 'future', 'future', 'future', 'future']);
  assert.ok(weekOf([], now, 1, 1).days.every((d) => d.when === 'past'));
});

test('a week adds up its days, and says whether there is anything before', () => {
  const history = [
    day('2026-12-14', 30, { sessionsCompleted: 1, distractions: { Steam: 9 } }),
    day('2026-12-21', 25, { sessionsCompleted: 1, distractions: { YouTube: 2, Reddit: 1 } }),
    day('2026-12-23', 50, { sessionsCompleted: 2, distractions: { YouTube: 1, Reddit: 3 } }),
  ];
  const week = weekOf(history, now, 0, 1);
  assert.equal(week.minutes, 75);
  assert.equal(week.sessions, 3);
  assert.deepEqual(week.detours, [{ name: 'Reddit', count: 4 }, { name: 'YouTube', count: 3 }]);
  assert.equal(week.older, true);
  const before = weekOf(history, now, 1, 1);
  assert.deepEqual([before.minutes, before.older], [30, false]);
});

test('an empty diary is a week of zeros', () => {
  const week = weekOf([], now, 0, 1);
  assert.deepEqual([week.minutes, week.sessions, week.detours, week.older], [0, 0, [], false]);
  assert.equal(week.days.length, 7);
});

test('days in a row: today never breaks it, and one missed day a week is forgiven', () => {
  const row = (...good: number[]) => daysInARow(good.map((n) => day(ago(n), 10)), now);
  assert.equal(row(), 0);
  assert.equal(row(0), 1);
  assert.equal(row(1, 2, 3), 3, 'the day is not over');
  assert.equal(row(0, 1, 2), 3);
  assert.equal(row(0, 1, 3, 4), 4, 'the missed day is not counted');
  assert.equal(row(0, 3, 4), 1, 'two missed days end it');
  assert.equal(row(0, 2, 4, 5), 2, 'two different days missed in the same week');
  assert.equal(row(2, 3), 2, 'yesterday was the one forgiven');
  assert.equal(row(0, 2, 3, 4, 5, 6, 7, 8, 10), 9, 'a week later there is another one');
});

test('a day counts with ten minutes or a finished session', () => {
  assert.equal(daysInARow([day(ago(0), 9)], now), 0);
  assert.equal(daysInARow([day(ago(0), 5, { sessionsCompleted: 1 })], now), 1);
});
