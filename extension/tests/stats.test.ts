// EXT-U4: the daily totals behind the diary's week. Numbers only, 14 days at most.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from './helpers/load-source.ts';

const { addSession, dayBefore, dayKey, KEEP_DAYS, minutesByDay, recentTotals, worthCounting } =
  await loadSource<typeof import('../src/shared/stats.ts')>('src/shared/stats.ts');
const { newSession } = await loadSource<typeof import('../src/shared/engine.ts')>('src/shared/engine.ts');
const { defaultSettings } = await loadSource<typeof import('../src/shared/clean.ts')>('src/shared/clean.ts');

const { daysInARow, weekOf } = await loadSource<typeof import('../src/shared/diary.ts')>('src/shared/diary.ts');
const { minutesText } = await loadSource<typeof import('../src/shared/i18n.ts')>('src/shared/i18n.ts');

const MIN = 60_000;
const NOW = new Date(2026, 11, 12, 15, 30).getTime(); // 12 Dec 2026, 15:30 local time
const project = defaultSettings().presets.find((p) => p.id === 'project')!;
const ended = (change: object) => ({ ...newSession({ task: 'Essay', goalMin: 25 }, project, NOW - 30 * MIN), ...change });

test('days are named by their local date', () => {
  assert.equal(dayKey(NOW), '2026-12-12');
  assert.equal(dayKey(new Date(2026, 0, 5, 0, 1).getTime()), '2026-01-05');
});

test('sessions of the same day add up', () => {
  let totals = addSession(undefined, ended({ focusedMs: 25 * MIN, done: true, totalNudges: 2, comebacks: 1 }), NOW);
  totals = addSession(totals, ended({ focusedMs: 10 * MIN, totalNudges: 1 }), NOW + MIN);
  assert.deepEqual(totals, { '2026-12-12': { focusedMs: 35 * MIN, sessions: 2, goals: 1, nudges: 3, comebacks: 1 } });
});

test(`days older than ${KEEP_DAYS} are dropped when a session is added, and junk keys too`, () => {
  const old = { focusedMs: MIN, sessions: 1, goals: 0, nudges: 0, comebacks: 0 };
  const totals = addSession(
    { '2026-11-28': old, '2026-11-29': old, 'youtube.com': old as never },
    ended({ focusedMs: MIN }),
    NOW,
  );
  assert.deepEqual(Object.keys(totals).sort(), ['2026-11-29', '2026-12-12'], '13 days back is kept, 14 is not');
});

test('the recent days can be kept on their own, without a session ending', () => {
  const day = { focusedMs: MIN, sessions: 1, goals: 0, nudges: 0, comebacks: 0 };
  const totals = { '2026-11-28': day, '2026-11-29': day, '2026-12-12': day };
  assert.deepEqual(Object.keys(recentTotals(totals, NOW)), ['2026-11-29', '2026-12-12']);
  assert.deepEqual(recentTotals(undefined, NOW), {});
});

test('the stored totals hold numbers and dates only', () => {
  const s = ended({ focusedMs: 5 * MIN, distractions: { 'youtube.com': 3 }, currentHost: 'youtube.com', allowed: ['x.com'] });
  const json = JSON.stringify(addSession({}, s, NOW));
  assert.doesNotMatch(json, /youtube|x\.com|Essay|project/);
});

test('the week starts where the person says, with the days to come empty', () => {
  const totals = addSession({ '2026-12-05': { focusedMs: MIN, sessions: 1, goals: 0, nudges: 0, comebacks: 0 } }, ended({ focusedMs: 20 * MIN, totalNudges: 2, comebacks: 1 }), NOW);
  const week = weekOf(totals, NOW, 0, 1); // Monday; 12 Dec 2026 is a Saturday
  assert.deepEqual(week.days.map((d) => d.date.slice(8)), ['07', '08', '09', '10', '11', '12', '13']);
  assert.deepEqual(week.days.map((d) => d.when), ['past', 'past', 'past', 'past', 'past', 'today', 'future']);
  assert.deepEqual([week.minutes, week.nudges, week.comebacks, week.older], [20, 2, 1, true]);
  assert.equal(weekOf(totals, NOW, 1, 1).minutes, 1, 'the week before');
  assert.equal(weekOf(totals, NOW, 0, 0).days[0].date, '2026-12-06', 'weeks from Sunday');
});

test('days in a row: today never breaks it, and one missed day a week is forgiven', () => {
  const day = (focusedMs: number, goals = 0) => ({ focusedMs, sessions: 1, goals, nudges: 0, comebacks: 0 });
  const ago = (...days: number[]) => Object.fromEntries(days.map((n) => [dayBefore(NOW, n), day(10 * MIN)]));
  assert.equal(daysInARow({}, NOW), 0);
  assert.equal(daysInARow(ago(1, 2, 3), NOW), 3);
  assert.equal(daysInARow(ago(0, 1, 3, 4), NOW), 4);
  assert.equal(daysInARow(ago(0, 1, 4), NOW), 2, 'two missed days end it');
  assert.equal(daysInARow({ [dayKey(NOW)]: day(MIN) }, NOW), 0, 'one minute is not a day of work');
  assert.equal(daysInARow({ [dayKey(NOW)]: day(MIN, 1) }, NOW), 1, 'a finished task is');
});

test('a session over midnight, and one that began before the diary was deleted', () => {
  const s = ended({ focusedMs: 30 * MIN, focusByDay: { '2026-12-11': 10 * MIN, '2026-12-12': 20 * MIN } });
  assert.deepEqual(minutesByDay(s, NOW), { '2026-12-11': 10 * MIN, '2026-12-12': 20 * MIN });
  const cut = { ...s, focusByDay: { '2026-12-12': 5 * MIN }, forgotten: { focusedMs: 25 * MIN, nudges: 0, comebacks: 0 } };
  assert.deepEqual(minutesByDay(cut, NOW), { '2026-12-12': 5 * MIN });
});

test('a start that was stopped straight away is not counted', () => {
  assert.equal(worthCounting(ended({})), false);
  assert.equal(worthCounting(ended({ totalNudges: 1 })), true);
  assert.equal(worthCounting(ended({ focusedMs: 1_000 })), true);
});

test('durations read as minutes, then hours, in the user language', () => {
  assert.equal(minutesText('en', 45), '45 min');
  assert.equal(minutesText('en', 185), '3 h 5 min');
  assert.equal(minutesText('en', 120), '2 h');
  assert.match(minutesText('zh', 185), /3 小时 5 分钟/);
  assert.match(minutesText('ar', 45), /\u206845\u2069/);
});
