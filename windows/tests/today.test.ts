import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addTask, cleanTasks, creditTask, forgetPast, MAX_OPEN_TASKS, MAX_TASK_TEXT, moveTask, removeTask, renameTask, setTaskDone, todayList,
  workedOnDay,
  type Task,
} from '../src/shared/today.ts';

const DAY = '2026-12-23';
const now = new Date(2026, 11, 23, 12).getTime();
const dayOf = (ms: number) => new Date(ms).toLocaleDateString('sv');
let n = 0;
const add = (tasks: Task[], text: string, day = DAY) => addTask(tasks, { id: `t${++n}`, text }, day)!.tasks;
const list = (...texts: string[]) => texts.reduce((tasks, text) => add(tasks, text), [] as Task[]);
const texts = (tasks: Task[]) => tasks.map((t) => t.text);

test('a task is kept as it was written, without stray spaces and not too long', () => {
  assert.deepEqual(texts(add([], '  Write \n the   report ')), ['Write the report']);
  assert.equal(addTask([], { id: 'a', text: '  \n ' }, DAY), null);
  const long = add([], '🦊'.repeat(200))[0].text;
  assert.equal([...long].length, MAX_TASK_TEXT, 'an emoji is never cut in half');
});

test('writing the same task twice gives the one there is', () => {
  const tasks = list('Report');
  const again = addTask(tasks, { id: 'x', text: ' report ' }, DAY)!;
  assert.equal(again.tasks, tasks);
  assert.equal(again.task, tasks[0]);
  // A finished one is another matter: doing it again tomorrow is normal.
  assert.equal(add(setTaskDone(tasks, tasks[0].id, true, now), 'Report').length, 2);
});

test('the list has an end', () => {
  const full = list(...Array.from({ length: MAX_OPEN_TASKS }, (_, i) => `Task ${i}`));
  assert.equal(addTask(full, { id: 'x', text: 'One more' }, DAY), null);
  assert.equal(addTask(full, { id: 'x', text: 'Task 3' }, DAY)?.task.text, 'Task 3', 'one of the list still counts as added');
  assert.ok(addTask(setTaskDone(full, full[0].id, true, now), { id: 'x', text: 'One more' }, DAY));
});

test('today shows what is open, also from other days, and what was finished today', () => {
  let tasks = [...add([], 'From Monday', '2026-12-21'), ...list('A', 'B'), ...add([], 'For Friday', '2026-12-25')];
  const id = (text: string) => tasks.find((t) => t.text === text)!.id;
  tasks = setTaskDone(tasks, id('A'), true, now);
  tasks = setTaskDone(tasks, id('From Monday'), true, now - 86_400_000);
  assert.deepEqual(texts(todayList(tasks, DAY, dayOf)), ['B', 'A']);
  tasks = setTaskDone(tasks, id('A'), false, now);
  assert.deepEqual(texts(todayList(tasks, DAY, dayOf)), ['A', 'B'], 'unticked, it goes back to its place');
  assert.equal('doneAt' in tasks.find((t) => t.text === 'A')!, false);
});

test('real minutes add up, and never go down', () => {
  let tasks = list('Report');
  const { id } = tasks[0];
  tasks = creditTask(tasks, id, 10 * 60_000, 'work', 25, DAY);
  tasks = creditTask(tasks, id, -5, 'study', 50, DAY);
  assert.deepEqual(tasks[0], { ...tasks[0], focusedMs: 600_000, sessions: 2, presetId: 'study', goalMin: 50 });
  assert.deepEqual(creditTask(tasks, 'gone', 1, 'work', 25, DAY), tasks);
});

test('rename, move and remove', () => {
  const tasks = list('A', 'B', 'C');
  assert.deepEqual(texts(renameTask(tasks, tasks[1].id, ' Bee ')), ['A', 'Bee', 'C']);
  assert.deepEqual(texts(renameTask(tasks, tasks[1].id, '  ')), ['A', 'B', 'C']);
  assert.deepEqual(texts(moveTask(tasks, tasks[2].id, 0)), ['C', 'A', 'B']);
  assert.deepEqual(texts(moveTask(tasks, tasks[0].id, 99)), ['B', 'C', 'A']);
  assert.equal(moveTask(tasks, 'gone', 0), tasks);
  assert.deepEqual(texts(removeTask(tasks, tasks[0].id)), ['B', 'C']);
  assert.deepEqual(texts(tasks), ['A', 'B', 'C'], 'the list given is never changed');
});

test('deleting the diary leaves what is still to do, with nothing behind it', () => {
  let tasks = creditTask(list('A', 'B'), 't0', 0, 'work', 25, DAY);
  tasks = creditTask(tasks, tasks[0].id, 60_000, 'work', 25, DAY);
  tasks = setTaskDone(tasks, tasks[1].id, true, now);
  assert.deepEqual(forgetPast(tasks), [{ id: tasks[0].id, text: 'A', day: DAY, status: 'open', focusedMs: 0, sessions: 0 }]);
});

test('whatever the saved list looks like, only what makes sense comes back', () => {
  const good = { id: 'a', text: 'A', day: DAY, status: 'open', focusedMs: 5, sessions: 1 };
  for (const junk of [undefined, null, 'x', 7, {}, [null, 3, 'x', [], {}]]) assert.deepEqual(cleanTasks(junk, now), []);
  assert.deepEqual(cleanTasks([good], now), [good]);
  assert.deepEqual(cleanTasks([good, { ...good, text: 'same id' }], now), [good]);
  for (const bad of [{ id: '' }, { id: 5 }, { text: ' ' }, { text: null }, { day: 'yesterday' }, { day: undefined }]) {
    assert.deepEqual(cleanTasks([{ ...good, ...bad }], now), [], JSON.stringify(bad));
  }
  const [odd] = cleanTasks([{ ...good, status: 'done', focusedMs: NaN, sessions: -3, goalMin: 1e9, presetId: 4 }], now);
  assert.deepEqual(odd, { ...good, focusedMs: 0, sessions: 0 }, 'done without a date is open again');
  assert.deepEqual(cleanTasks([{ ...good, status: 'done', doneAt: now - 8 * 86_400_000 }], now), [], 'done a week ago is forgotten');
  assert.equal(cleanTasks([{ ...good, status: 'done', doneAt: now - 6 * 86_400_000 }], now).length, 1);
});

test('the minutes of today are only those of today', () => {
  let tasks = list('Report');
  const { id } = tasks[0];
  tasks = creditTask(tasks, id, 30 * 60_000, 'work', 25, '2026-12-22');
  assert.equal(workedOnDay(tasks[0], DAY), 0, 'yesterday does not count');
  tasks = creditTask(tasks, id, 10 * 60_000, 'work', 25, DAY);
  tasks = creditTask(tasks, id, 5 * 60_000, 'work', 25, DAY);
  assert.deepEqual([workedOnDay(tasks[0], DAY), tasks[0].focusedMs], [15 * 60_000, 45 * 60_000]);
  assert.deepEqual(cleanTasks(tasks, now), tasks, 'and it is saved');
  const [odd] = cleanTasks([{ ...tasks[0], workedOn: 'today', workedMs: 5 }], now);
  assert.equal('workedMs' in odd, false);
  assert.equal(JSON.stringify(forgetPast(tasks)).includes('worked'), false);
});

test('a task still to do is never lost, however many were done this week', () => {
  const task = (i: number, extra: object) => ({ id: `t${i}`, text: `T${i}`, day: DAY, status: 'done', focusedMs: 0, sessions: 0, doneAt: now - i, ...extra });
  const open = { status: 'open', doneAt: undefined, focusedMs: 60_000 };
  const saved = [task(0, open), ...Array.from({ length: 250 }, (_, i) => task(i + 1, {})), task(999, open)];
  const kept = cleanTasks(saved, now);
  assert.equal(kept.length, 200);
  assert.deepEqual(kept.filter((t) => t.status === 'open').map((t) => [t.id, t.focusedMs]), [['t0', 60_000], ['t999', 60_000]]);
  assert.deepEqual([kept[0].id, kept[1].id, kept.at(-2)?.id], ['t0', 't53', 't250'], 'the list keeps its order; the first ones done go');
});

test('a session over midnight gives today only the minutes of today', () => {
  let tasks = list('Report');
  tasks = creditTask(tasks, tasks[0].id, 50 * 60_000, 'work', 50, DAY, 20 * 60_000);
  assert.deepEqual([workedOnDay(tasks[0], DAY), tasks[0].focusedMs], [20 * 60_000, 50 * 60_000]);
});
