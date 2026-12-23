// The rules this extension has in common with the other apps, against the same cases (rules/cases, that
// the Rust library also has to pass). What one app does with the tasks of the day, the days and the
// diary, the others do the same. Its rules for websites are its own: only a browser has tabs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { loadSource } from './helpers/load-source.ts';

const { daysInARow, weekOf } = await loadSource<typeof import('../src/shared/diary.ts')>('src/shared/diary.ts');
const { dayBefore, dayKey } = await loadSource<typeof import('../src/shared/stats.ts')>('src/shared/stats.ts');
const today = await loadSource<typeof import('../src/shared/today.ts')>('src/shared/today.ts');
type Totals = import('../src/shared/stats.ts').Totals;

interface Call {
  fn: string;
  args: unknown[];
  want?: unknown;
}
interface File {
  shared?: Record<string, unknown>;
  groups: Array<{ name?: string; zone?: string; calls: Call[] }>;
}
interface SavedDay {
  date: string;
  focusedMs: number;
  sessionsCompleted: number;
  nudges: number;
}

const FILES = ['tasks', 'calendar', 'statistics', 'new-rules', 'windows-tests'];
const LOST = Symbol('an answer of an earlier call');

/** The apps for the computer keep a list of days; the extension, one entry per day. */
const totals = (days: SavedDay[]): Totals =>
  Object.fromEntries(
    days.map((d) => [d.date, { focusedMs: d.focusedMs, sessions: d.sessionsCompleted, goals: d.sessionsCompleted, nudges: d.nudges, comebacks: 0 }]),
  );

const RULES: Record<string, (...args: any[]) => unknown> = {
  todayList: (tasks, day) => today.todayList(tasks, day, dayKey),
  addTask: today.addTask,
  renameTask: today.renameTask,
  setTaskDone: today.setTaskDone,
  removeTask: today.removeTask,
  moveTask: today.moveTask,
  creditTask: today.creditTask,
  workedOnDay: today.workedOnDay,
  forgetPast: today.forgetPast,
  cleanTasks: today.cleanTasks,
  localDateKey: dayKey,
  localDateKeyDaysAgo: dayBefore,
  daysInARow: (days, now) => daysInARow(totals(days), now),
  weekOf: (days, now, weeksAgo, firstDay) => weekOf(totals(days), now, weeksAgo, firstDay).days.map((d) => [d.date, d.minutes, d.when]),
};

/** The other apps also say which detours a week had, by name; the extension saves none. */
const inCommon = (fn: string, want: any) => (fn === 'weekOf' ? want.days.map((d: any) => [d.date, d.minutes, d.when]) : want);

/** As it travels between the apps: a field without a value is a field that is not there. */
const plain = (value: unknown) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

function inZone(zone: string, work: () => void): void {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    work();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

test('Node follows a change of time zone, or the cases below would prove nothing', () => {
  const noon = Date.UTC(2026, 11, 23, 12);
  inZone('Asia/Kathmandu', () => assert.equal(new Date(noon).getHours(), 17));
  inZone('America/New_York', () => assert.equal(new Date(noon).getHours(), 7));
});

const checked = new Map<string, number>();
for (const name of FILES) {
  test(`shared cases: ${name}`, () => {
    const file: File = JSON.parse(readFileSync(new URL(`../../rules/cases/${name}.json`, import.meta.url), 'utf8'));
    for (const group of file.groups) {
      inZone(group.zone || 'UTC', () => {
        group.calls.forEach((call, i) => {
          const rule = RULES[call.fn];
          // Some only keep a fingerprint of the answer, or build on what an earlier call gave.
          if (!rule || !('want' in call)) return;
          const args = call.args.map((a: any) => (a && typeof a === 'object' && '$' in a ? (file.shared && a.$ in file.shared ? file.shared[a.$] : LOST) : a));
          if (args.includes(LOST)) return;
          assert.deepEqual(plain(rule(...structuredClone(args))), plain(inCommon(call.fn, call.want)), `${group.name ?? group.zone} #${i} ${call.fn}`);
          checked.set(call.fn, (checked.get(call.fn) ?? 0) + 1);
        });
      });
    }
  });
}

test('every rule in common was really asked something', () => {
  let all = 0;
  for (const n of checked.values()) all += n;
  assert.ok(all > 1000, `only ${all} questions`);
  for (const fn of Object.keys(RULES)) assert.ok((checked.get(fn) ?? 0) > 0, `no case for ${fn}`);
});
