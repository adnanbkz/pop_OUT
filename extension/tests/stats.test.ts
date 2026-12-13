// EXT-U4: the daily totals behind the popup's "last 7 days" bars. Numbers only, 14 days at most.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from './helpers/load-source.ts';

const { addSession, dayKey, duration, KEEP_DAYS, lastDays, recentTotals, worthCounting } =
  await loadSource<typeof import('../src/shared/stats.ts')>('src/shared/stats.ts');
const { newSession } = await loadSource<typeof import('../src/shared/engine.ts')>('src/shared/engine.ts');
const { defaultSettings } = await loadSource<typeof import('../src/shared/storage.ts')>('src/shared/storage.ts');

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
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

test('the last 7 days come oldest first, today last, with zeros', () => {
  const totals = addSession({}, ended({ focusedMs: 20 * MIN }), NOW);
  const days = lastDays(totals, NOW);
  assert.equal(days.length, 7);
  assert.deepEqual(days.map((d) => d.focusedMs), [0, 0, 0, 0, 0, 0, 20 * MIN]);
  assert.equal(dayKey(days[0].time), dayKey(NOW - 6 * DAY));
});

test('a start that was stopped straight away is not counted', () => {
  assert.equal(worthCounting(ended({})), false);
  assert.equal(worthCounting(ended({ totalNudges: 1 })), true);
  assert.equal(worthCounting(ended({ focusedMs: 1_000 })), true);
});

test('durations read as minutes, then hours', () => {
  assert.equal(duration(45 * MIN), '45 min');
  assert.equal(duration(185 * MIN), '3 h 05 min');
  assert.equal(duration(-1), '0 min');
});

// EXT-U7: "min" and "h" in the popup were English in every language.
test('durations are written in the user language', () => {
  assert.equal(duration(185 * MIN, 'zh'), '3 小时 05 分钟');
  assert.equal(duration(45 * MIN, 'fr'), '45 min');
  assert.equal(duration(45 * MIN, 'ar'), '\u206845\u2069 د');
});
