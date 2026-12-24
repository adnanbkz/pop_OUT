// The list of the day, the end of a session and the diary, played against the real background script.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bootBackground, type FakeBrowser } from './helpers/fake-browser.ts';
import { loadSource } from './helpers/load-source.ts';

const { dayKey } = await loadSource<typeof import('../src/shared/stats.ts')>('src/shared/stats.ts');
const { MAX_OPEN_TASKS, workedOnDay } = await loadSource<typeof import('../src/shared/today.ts')>('src/shared/today.ts');
type Task = import('../src/shared/today.ts').Task;

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const GITHUB = 'https://github.com/adnanbkz/pop_OUT';
const tasksOf = (fake: FakeBrowser) => (fake.store.tasks ?? []) as Task[];
const start = (fake: FakeBrowser, goalMin = 25, task = 'Essay') => fake.send({ type: 'start', presetId: 'project', task, goalMin });

test('starting puts the task on the list of the day, once', async () => {
  const fake = await bootBackground({ url: GITHUB });
  await start(fake);
  assert.deepEqual(tasksOf(fake).map((t) => [t.text, t.status]), [['Essay', 'open']]);
  assert.equal(fake.session.taskId, tasksOf(fake)[0].id);
  await fake.send({ type: 'stop' });
  await start(fake, 25, ' essay ');
  assert.equal(tasksOf(fake).length, 1, 'the same words are the same task');
});

test('the minutes of a session go to its task, and to the diary', async () => {
  const fake = await bootBackground({ url: GITHUB });
  await start(fake);
  await fake.advance(10 * MIN);
  await fake.send({ type: 'stop' });
  const [task] = tasksOf(fake);
  assert.equal(task.status, 'open', 'leaving it is not finishing it');
  assert.equal(workedOnDay(task, dayKey(fake.now)), 10 * MIN);
  assert.equal((fake.store.totals as any)[dayKey(fake.now)].focusedMs, 10 * MIN);
});

test('"I\'m done" before the time is up: the task is done and the session counts as finished', async () => {
  const fake = await bootBackground({ url: GITHUB });
  await start(fake);
  await fake.advance(12 * MIN);
  await fake.send({ type: 'finish' });
  assert.equal(fake.session, undefined);
  assert.equal(tasksOf(fake)[0].status, 'done');
  const day = (fake.store.totals as any)[dayKey(fake.now)];
  assert.deepEqual([day.focusedMs, day.sessions, day.goals], [12 * MIN, 1, 1]);
});

test('"I\'m done" a few seconds in ticks the task but claims no finished session', async () => {
  const fake = await bootBackground({ url: GITHUB });
  await start(fake);
  await fake.advance(5_000);
  await fake.send({ type: 'finish' });
  assert.equal(tasksOf(fake)[0].status, 'done');
  assert.equal((fake.store.totals as any)[dayKey(fake.now)].goals, 0);
});

test('"Did you finish it?": yes, nearly and later each do what they say', async () => {
  for (const answer of ['yes', 'almost', 'later'] as const) {
    const fake = await bootBackground({ url: GITHUB });
    await start(fake, 5);
    await fake.advance(5 * MIN);
    assert.equal(fake.session.done, true, 'it waits for the answer');
    await fake.send({ type: 'answer-finish', answer });
    await fake.send({ type: 'answer-finish', answer: 'yes' }); // a second window, too late
    assert.equal(tasksOf(fake)[0].status, answer === 'yes' ? 'done' : 'open', answer);
    assert.equal(fake.session?.goalMin, answer === 'almost' ? 10 : undefined, answer);
    assert.equal((fake.store.totals as any)[dayKey(fake.now)].focusedMs, 5 * MIN, 'counted once');
    if (answer === 'almost') {
      assert.equal(fake.session.task, 'Essay');
      assert.equal(tasksOf(fake).length, 1, 'the same task goes on');
    }
  }
});

test('starting while another session runs keeps the minutes of the first', async () => {
  const fake = await bootBackground({ url: GITHUB });
  await start(fake);
  await fake.advance(8 * MIN);
  await start(fake, 25, 'Mail');
  assert.equal(fake.session.task, 'Mail');
  assert.equal(fake.session.focusedMs, 0);
  assert.equal(workedOnDay(tasksOf(fake)[0], dayKey(fake.now)), 8 * MIN);
});

test('a full list says so, and never stops anyone from working', async () => {
  const fake = await bootBackground({ url: GITHUB });
  for (let i = 0; i < MAX_OPEN_TASKS; i++) assert.equal((await fake.send({ type: 'task-add', text: `Task ${i}` })).ok, true);
  const reply = await fake.send({ type: 'task-add', text: 'One more' });
  assert.equal(reply.ok, false);
  assert.match(reply.error ?? '', /list-full/);
  assert.deepEqual(await start(fake), { ok: true });
  assert.equal(fake.session.status, 'focus');
  assert.equal(tasksOf(fake).length, MAX_OPEN_TASKS);
});

test('a task ticked, taken back and removed leaves nothing behind', async () => {
  const fake = await bootBackground();
  await fake.send({ type: 'task-add', text: 'Call the bank' });
  const { id } = tasksOf(fake)[0];
  await fake.send({ type: 'task-done', id, done: true });
  assert.equal(tasksOf(fake)[0].status, 'done');
  await fake.send({ type: 'task-done', id, done: false });
  assert.equal(tasksOf(fake)[0].status, 'open');
  await fake.send({ type: 'task-remove', id });
  assert.doesNotMatch(JSON.stringify(fake.store), /bank/);
});

test('finished tasks go after a week, even if nobody opens pop_OUT; the ones to do stay', async () => {
  const fake = await bootBackground();
  await fake.send({ type: 'task-add', text: 'Old and done' });
  await fake.send({ type: 'task-add', text: 'Still to do' });
  await fake.send({ type: 'task-done', id: tasksOf(fake)[0].id, done: true });
  fake.now += 8 * DAY;
  fake.chrome.runtime.onStartup.fire();
  await fake.settle();
  assert.deepEqual(tasksOf(fake).map((t) => t.text), ['Still to do']);
  assert.doesNotMatch(JSON.stringify(fake.store), /Old and done/);
});

test('a session past midnight gives each day its own minutes', async () => {
  const fake = await bootBackground({ url: GITHUB });
  fake.now = new Date(2026, 11, 22, 23, 50).getTime();
  await start(fake, 60);
  await fake.advance(30 * MIN); // ten before midnight, twenty after
  await fake.send({ type: 'stop' });
  const totals = fake.store.totals as Record<string, { focusedMs: number; sessions: number }>;
  assert.deepEqual([totals['2026-12-22'].focusedMs, totals['2026-12-23'].focusedMs], [10 * MIN, 20 * MIN]);
  assert.deepEqual([totals['2026-12-22'].sessions, totals['2026-12-23'].sessions], [0, 1]);
  // "Today" in the diary must not show yesterday's minutes of a task carried over.
  assert.equal(workedOnDay(tasksOf(fake)[0], '2026-12-23'), totals['2026-12-23'].focusedMs);
});

test('"Delete my diary" forgets the days, the finished tasks and what this session had so far', async () => {
  const fake = await bootBackground({ url: GITHUB });
  await start(fake, 5, 'Old essay');
  await fake.advance(5 * MIN);
  await fake.send({ type: 'answer-finish', answer: 'yes' });
  await start(fake, 60, 'New essay');
  await fake.advance(10 * MIN);

  await fake.send({ type: 'forget-diary' });
  assert.equal(fake.store.totals, undefined);
  assert.deepEqual(tasksOf(fake).map((t) => t.text), ['New essay']);
  assert.equal(fake.session.focusedMs, 10 * MIN, 'the clock on screen goes on as it was');
  assert.doesNotMatch(JSON.stringify(fake.store), /Old essay/, 'no copy anywhere');

  await fake.advance(3 * MIN);
  await fake.send({ type: 'stop' });
  const day = (fake.store.totals as any)[dayKey(fake.now)];
  assert.equal(day.focusedMs, 3 * MIN, 'only what came after');
});

// The popup used to clean what is old by itself, and Settings the name of a deleted profile. Each read
// the lists, and could save them back after the background had added the session that had just ended.
test('cleaning what is old never takes away a session that ends at the same time', async () => {
  const fake = await bootBackground({ url: GITHUB });
  await start(fake);
  await fake.advance(10 * MIN);
  const old = { id: 'old', text: 'Old and done', day: dayKey(fake.now - 9 * DAY), status: 'done', focusedMs: 0, sessions: 1, doneAt: fake.now - 9 * DAY };
  const other = { id: 'other', text: 'Another', day: dayKey(fake.now), status: 'open', focusedMs: 0, sessions: 1, presetId: 'gone-lx1' };
  fake.store.tasks = [...tasksOf(fake), old, other];
  fake.store.totals = { [dayKey(fake.now - 30 * DAY)]: { focusedMs: MIN, sessions: 1, goals: 0, nudges: 0, comebacks: 0 } };
  await Promise.all([fake.send({ type: 'drop-old' }), fake.send({ type: 'stop' }), fake.send({ type: 'forget-profile', id: 'gone-lx1' })]);
  assert.deepEqual(Object.keys(fake.store.totals as object), [dayKey(fake.now)], 'the old day went and the new one is there');
  assert.deepEqual(tasksOf(fake).map((t) => [t.text, t.focusedMs, t.presetId]), [['Essay', 10 * MIN, 'project'], ['Another', 0, undefined]]);
  const { writes } = fake.log;
  await fake.send({ type: 'drop-old' });
  await fake.send({ type: 'forget-profile', id: 'gone-lx1' });
  assert.equal(fake.log.writes, writes, 'with nothing to clean, nothing is written');
});

// Its id holds its name, and the policy says that deleting it takes it from the tasks.
test('a profile deleted during a session does not come back on the task when the session ends', async () => {
  const { defaultSettings } = await loadSource<typeof import('../src/shared/clean.ts')>('src/shared/clean.ts');
  for (const end of ['stop', 'finish', 'goal']) {
    const fake = await bootBackground({ url: GITHUB });
    const settings = defaultSettings();
    const secret = { ...settings.presets.find((p) => p.id === 'project')!, id: 'secret-client-x1', name: 'Secret client' };
    await fake.saveSettings({ ...settings, presets: [...settings.presets, secret] });
    await fake.send({ type: 'start', presetId: secret.id, task: 'Essay', goalMin: 10 });
    await fake.advance(5 * MIN);
    await fake.saveSettings(settings);
    await fake.send({ type: 'forget-profile', id: secret.id });
    await fake.advance(MIN);
    if (end === 'goal') await fake.advance(5 * MIN);
    else await fake.send({ type: end });
    const [task] = tasksOf(fake);
    assert.equal(task.focusedMs, (end === 'goal' ? 10 : 6) * MIN, `${end}: the minutes are there`);
    assert.doesNotMatch(JSON.stringify(fake.store.tasks), /secret/, end);
  }
});

test('only the background writes the tasks and the diary', () => {
  const src = fileURLToPath(new URL('../src/', import.meta.url));
  const pages = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /^(popup|options|ui).*\.ts$/.test(f));
  assert.ok(pages.length > 5);
  for (const file of pages) assert.doesNotMatch(readFileSync(src + file, 'utf8'), /\b(saveTasks|saveTotals|dropOld|saveSession)\b/, file);
});
