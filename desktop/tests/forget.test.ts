// The policy says that a finished task is deleted by itself after 7 days and that old days are dropped.
// Deleted means from the disk, and no timer does it: only moments that happen anyway.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { DailyStat, PersistedState, Task } from '../src/shared/types.ts';
import { asked, openPage, os, settle } from './page.ts';
import { withoutMissingPresets } from './core.ts';
import { defaultState } from './state.ts';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 23, 10).getTime();

const doneTask = (text: string, daysAgo: number): Task => ({
  id: text, text, day: '2026-12-01', status: 'done', focusedMs: 0, sessions: 0, doneAt: NOW - daysAgo * DAY,
});
const day = (date: string): DailyStat => ({ date, focusedMs: 60_000, sessionsCompleted: 1, nudges: 0, distractions: {} });
const days = (n: number) => Array.from({ length: n }, (_, i) => day(new Date(Date.UTC(2026, 11, 22 - n + 1 + i)).toISOString().slice(0, 10)));
const saved = (more: Partial<PersistedState>): PersistedState => ({ ...defaultState({ blockMode: 'nudge', motivationIntervalMin: 0 }), historyFormat: 2, metMofle: true, ...more });

/** Each save: which kind, and what it wrote. */
const saves = () => os.asked.filter(([command]) => command.startsWith('save_state')).map(([command, args]) => [command, args.json] as const);

test('a task that went while pop_OUT was closed leaves the disk at the next start, backup too', async (t) => {
  await openPage(t, { now: NOW, state: saved({ tasks: [doneTask('old secret', 9), doneTask('recent', 2)] }) });
  assert.deepEqual(saves().map(([kind]) => kind), ['save_state_forgetting']);
  const [[, json]] = saves();
  assert.equal(json.includes('old secret'), false);
  assert.ok(json.includes('recent'));
});

test('so do the days past the ones it keeps', async (t) => {
  const history = days(61);
  await openPage(t, { now: NOW, state: saved({ history }) });
  assert.deepEqual(saves().map(([kind]) => kind), ['save_state_forgetting']);
  const [[, json]] = saves();
  assert.equal(json.includes(history[0].date), false);
  assert.ok(json.includes(history[1].date));
});

test('the day that makes room for today leaves the backup too', async (t) => {
  const history = days(60);
  const page = await openPage(t, { now: NOW, state: saved({ history }) });
  await page.startSession({ task: 'Report', presetId: 'project', goalMin: 25 });
  await page.pass(3 * 60_000);
  os.asked = [];
  await page.endSession('stopped');
  // First as always, with the backup in place, and only then without it.
  assert.deepEqual(saves().map(([kind]) => kind), ['save_state', 'save_state_forgetting']);
  assert.equal(saves()[1][1].includes(history[0].date), false);
  os.asked = [];
  await page.startSession({ task: 'Report', presetId: 'project', goalMin: 25 });
  await page.pass(3 * 60_000);
  await page.endSession('stopped');
  assert.equal(asked('save_state_forgetting').length, 0, 'today is there already');
});

test('with nothing to forget, a start writes nothing', async (t) => {
  await openPage(t, { now: NOW, state: saved({ tasks: [doneTask('recent', 6)], history: days(60) }) });
  assert.deepEqual(saves(), []);
});

test('with pop_OUT open for weeks, it goes when the window is looked at, the computer wakes or a session starts', async (t) => {
  const moments: Record<string, (page: Awaited<ReturnType<typeof openPage>>) => Promise<unknown>> = {
    'the window': (page) => page.look(false),
    'waking up': (page) => page.tell('power-resume', 0),
    'a session': (page) => page.startSession({ task: 'Report', presetId: 'project', goalMin: 25 }),
  };
  for (const [name, happens] of Object.entries(moments)) {
    await t.test(name, async (t) => {
      const page = await openPage(t, { now: NOW, state: saved({ tasks: [doneTask('old secret', 6), doneTask('recent', 0)] }) });
      await page.look(true);
      os.asked = [];
      page.jump(2 * DAY);
      await page.pass(5000);
      assert.deepEqual(os.asked, [], 'time alone does nothing: no timer');

      await happens(page);
      assert.equal(saves()[0]?.[0], 'save_state_forgetting');
      const [[, json]] = saves();
      assert.equal(json.includes('old secret'), false);
      assert.ok(json.includes('recent'));

      const before = asked('save_state_forgetting').length;
      await page.look(true);
      await page.look(false);
      assert.equal(asked('save_state_forgetting').length, before, 'nothing more to forget, nothing more to write');
    });
  }
});

/** What Profiles does when one is deleted. */
const deleteProfile = ({ app }: Awaited<ReturnType<typeof openPage>>, id: string) => {
  app.state.settings.presets = app.state.settings.presets.filter((p) => p.id !== id);
  app.state = withoutMissingPresets(app.state, app.state.settings.presets);
};
const secret = { ...defaultState().settings.presets[0], id: 'secret-client-x1', name: 'Secret client' };
const withSecret = () => {
  const state = saved({});
  state.settings.presets = [...state.settings.presets, secret];
  return state;
};

// Its id holds its name, so nothing may write it again.
test('a profile deleted while the end of its session is being told does not come back on the task', async (t) => {
  let shown = (_id: number) => {};
  const page = await openPage(t, { now: NOW, state: withSecret() });
  await page.startSession({ task: 'Report', presetId: secret.id, goalMin: 2 });
  await page.pass(119_000);
  os.answers.show_overlay = () => new Promise<number>((then) => (shown = then));
  await page.pass(1000);
  assert.equal(page.app.session?.done, true);
  deleteProfile(page, secret.id);
  shown(1);
  await settle();
  const [task] = page.app.state.tasks!;
  assert.deepEqual([task.focusedMs, task.presetId], [120_000, undefined]);
  assert.doesNotMatch(saves().at(-1)![1], /secret/i);
});

test('"Almost" after deleting the profile of that session goes on with another one', async (t) => {
  const page = await openPage(t, { now: NOW, state: withSecret() });
  await page.startSession({ task: 'Report', presetId: secret.id, goalMin: 2 });
  await page.pass(121_000);
  assert.equal(page.app.session?.done, true);
  deleteProfile(page, secret.id);
  os.asked = [];
  await page.answerFinish('almost');
  await settle();
  assert.equal(page.app.session?.presetId, page.app.state.settings.presets[0].id);
  await page.endSession('stopped');
  assert.ok(saves().length > 0);
  for (const [, json] of saves()) assert.doesNotMatch(json, /secret/i);
});

test('a diary deleted while the end of a session is being told stays empty', async (t) => {
  let shown = (_id: number) => {};
  const state = { ...defaultState({ lang: 'en', blockMode: 'nudge', motivationIntervalMin: 0 }), historyFormat: 2 as const, metMofle: true };
  const page = await openPage(t, { now: NOW, state });
  await page.startSession({ task: 'Report', presetId: 'project', goalMin: 2 });
  await page.pass(119_000);
  // The bubble that says "you did it" is on its way, and the session is not in the diary yet.
  os.answers.show_overlay = () => new Promise<number>((then) => (shown = then));
  await page.pass(1000);
  assert.equal(page.app.session?.done, true);
  assert.equal(page.app.state.history.length, 0);
  const deleting = page.forgetDiary();
  shown(1);
  await deleting;
  await settle();
  assert.deepEqual(page.app.state.history, []);
  const last = os.asked.filter(([name]) => name.startsWith('save_state')).at(-1);
  assert.equal(last?.[0], 'save_state_forgetting');
  assert.deepEqual(JSON.parse(last?.[1].json).history, []);
});
