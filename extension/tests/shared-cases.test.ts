// The rules this extension has in common with the other apps, against the same cases (rules/cases, that
// the Rust library also has to pass). What one app does with the tasks of the day, the days and the
// diary, the others do the same. Its rules for websites are its own: only a browser has tabs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bootBackground } from './helpers/fake-browser.ts';
import { loadSource } from './helpers/load-source.ts';

const { daysInARow, weekOf } = await loadSource<typeof import('../src/shared/diary.ts')>('src/shared/diary.ts');
const { dayBefore, dayKey, splitAcrossDays } = await loadSource<typeof import('../src/shared/stats.ts')>('src/shared/stats.ts');
const { idleAfterMs } = await loadSource<typeof import('../src/shared/engine.ts')>('src/shared/engine.ts');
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
  splitAcrossDays,
  idleThresholdMs: (session, settings) => idleAfterMs(session, settings.idleMinutes),
  daysInARow: (days, now) => daysInARow(totals(days), now),
  weekOf: (days, now, weeksAgo, firstDay) => weekOf(totals(days), now, weeksAgo, firstDay).days.map((d) => [d.date, d.minutes, d.when]),
};

/** The other apps also say which detours a week had, by name; the extension saves none. */
const inCommon = (fn: string, want: any) => (fn === 'weekOf' ? want.days.map((d: any) => [d.date, d.minutes, d.when]) : want);

/** As it travels between the apps: a field without a value is a field that is not there. */
const plain = (value: unknown) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

/** The computer's time zone from now on. Returns how to put it back. */
function setZone(zone: string): () => void {
  const before = process.env.TZ;
  process.env.TZ = zone;
  return () => {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  };
}

function inZone(zone: string, work: () => void): void {
  const back = setZone(zone);
  try {
    work();
  } finally {
    back();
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

// ---------- whole sessions ----------

interface History {
  name: string;
  zone: string;
  start: number;
  goalMin: number;
  settings: Record<string, unknown>;
  moments: Array<[at: number, what: string, minutes?: number]>;
  end: number;
  /** How far a browser may be from the library here, in seconds, and why. */
  browser?: { early?: number; late?: number; focus?: number; why: string };
  want: { says: Array<[at: number, how: string]>; focus: Record<string, number>; goal: number | null };
}

const PAGES: Record<string, string> = {
  work: 'https://work.example/',
  distracts: 'https://distracts.example/',
  neither: 'https://neither.example/',
  neutral: 'chrome://newtab/',
};

/** The real background script lives the history in the fake browser, whose alarms ring after 30 s or more. */
async function live(h: History, shared: Record<string, any>): Promise<History['want']> {
  const { graceSeconds, idleMinutes, tone } = { ...shared.settings, ...h.settings };
  const browser = await bootBackground({ url: PAGES[h.moments[0][1]] });
  browser.now = h.start;
  const profile = { id: 'p', name: 'P', emoji: '', sites: ['work.example'], blocked: ['distracts.example'], askUnlisted: true, countOutsideBrowser: false };
  await browser.saveSettings({ lang: 'en', petId: 'pip', theme: 'auto', tone, presets: [profile], graceSeconds, idleMinutes });
  await browser.send({ type: 'start', presetId: 'p', task: h.name, goalMin: h.goalMin });
  const until = (seconds: number) => browser.advance(h.start + seconds * 1000 - browser.now);
  for (const [i, [at, what, minutes]] of h.moments.entries()) {
    await until(at);
    const next = h.moments[i + 1]?.[0] ?? h.end;
    if (what === 'break') await browser.send({ type: 'pause', minutes });
    else if (what !== 'nobody') {
      if (browser.idleState !== 'active') await browser.setIdle('active');
      await browser.goTo(PAGES[what]);
    } else {
      // The browser only says that nobody is there after the seconds the extension asked for.
      const away = at + browser.log.idleIntervals.at(-1)!;
      if (away >= next) continue;
      await until(away);
      await browser.setIdle('idle');
    }
  }
  await until(h.end);
  await browser.goTo(browser.tab.url); // one last look, to count up to here
  const seconds = (ms: number) => (ms - h.start) / 1000;
  const said = browser.log.injected.map((m) => ({ ...m, at: seconds(m.at) }));
  return {
    says: said.filter((m) => m.kind === 'nudge' || m.kind === 'ask').map((m) => [m.at, m.kind === 'ask' ? 'asks' : 'tells']),
    focus: Object.fromEntries(Object.entries(browser.session.focusByDay ?? {}).map(([day, ms]) => [day, (ms as number) / 1000])),
    goal: said.find((m) => m.clip === 'celebrate')?.at ?? null,
  };
}

const HISTORIES = JSON.parse(readFileSync(new URL('../../rules/cases/histories.json', import.meta.url), 'utf8'));
for (const h of HISTORIES.histories as History[]) {
  test(`shared history: ${h.name}`, async () => {
    const back = setZone(h.zone);
    try {
      const got = await live(h, HISTORIES.shared);
      const { early = 0, late = 0, focus = 0 } = h.browser ?? {};
      const inTime = (at: number | null, want: number | null) => (at === null || want === null ? at === want : at >= want - early && at <= want + late);
      const text = `got ${JSON.stringify(got)}, want ${JSON.stringify(h.want)}`;
      assert.deepEqual(got.says.map(([, how]) => how), h.want.says.map(([, how]) => how), text);
      assert.ok(got.says.every(([at], i) => inTime(at, h.want.says[i][0])), text);
      assert.ok(inTime(got.goal, h.want.goal), text);
      assert.deepEqual(Object.keys(got.focus), Object.keys(h.want.focus), text);
      for (const [day, seconds] of Object.entries(h.want.focus)) assert.ok(Math.abs(got.focus[day] - seconds) <= focus, text);
    } finally {
      back();
    }
  });
}
