import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultPersistedState, parseSavedState } from '../src/shared/bridge.ts';
import { defaultPresets } from '../src/shared/match.ts';
import { cleanRecentTasks, RECENT_LIMIT, recentToStart, rememberTask, shortTask } from '../src/shared/recent.ts';

test('the newest task comes first, once, and the list stays short', () => {
  let list = rememberTask(undefined, { task: 'Report', presetId: 'work', goalMin: 25 });
  list = rememberTask(list, { task: 'Chapter 3', presetId: 'writing', goalMin: 50 });
  list = rememberTask(list, { task: '  report ', presetId: 'work', goalMin: 45 });
  assert.deepEqual(list, [
    { task: 'report', presetId: 'work', goalMin: 45 },
    { task: 'Chapter 3', presetId: 'writing', goalMin: 50 },
  ]);
  for (let i = 0; i < 10; i++) list = rememberTask(list, { task: `Task ${i}`, presetId: 'work', goalMin: 25 });
  assert.equal(list.length, RECENT_LIMIT);
  assert.equal(list[0].task, 'Task 9');
  assert.deepEqual(rememberTask(list, { task: '   ', presetId: 'work', goalMin: 25 }), list, 'blank is ignored');
});

test('starting a recent task falls back to the first preset if its preset was deleted', () => {
  const presets = defaultPresets('en');
  assert.deepEqual(recentToStart({ task: 'Report', presetId: 'work', goalMin: 25 }, presets), {
    task: 'Report',
    presetId: 'work',
    goalMin: 25,
  });
  assert.equal(recentToStart({ task: 'Report', presetId: 'gone', goalMin: 9999 }, presets)?.presetId, presets[0].id);
  assert.equal(recentToStart({ task: 'Report', presetId: 'gone', goalMin: 9999 }, presets)?.goalMin, 600);
  assert.equal(recentToStart({ task: 'Report', presetId: 'work', goalMin: 25 }, []), null);
});

test('long task names are shortened for the tray menu', () => {
  assert.equal(shortTask('Report'), 'Report');
  const long = shortTask('Finish the quarterly report for the board meeting on Friday');
  assert.equal(long.length, 32);
  assert.ok(long.endsWith('…'));
});

test('a saved list is cleaned on load: bad entries, duplicates and extras are dropped', () => {
  const raw = [
    { task: 'Report', presetId: 'work', goalMin: 25 },
    { task: 42, presetId: 'work', goalMin: 25 },
    null,
    { task: 'report', presetId: 'work', goalMin: 50 },
    { task: 'A', presetId: 'work', goalMin: 25 },
    { task: 'B', presetId: 'work', goalMin: 25 },
    { task: 'C', presetId: 'work', goalMin: 25 },
    { task: 'D', presetId: 'work', goalMin: 25 },
  ];
  assert.deepEqual(
    cleanRecentTasks(raw).map((r) => r.task),
    ['Report', 'A', 'B', 'C', 'D'],
    'the newer copy of a task wins, the list stays at five',
  );
  assert.deepEqual(cleanRecentTasks('nope'), []);
  assert.deepEqual(cleanRecentTasks(undefined), []);
});

test('recent tasks survive a save and load, and old files without them still load', () => {
  const defaults = defaultPersistedState();
  const saved = { ...defaults, recentTasks: [{ task: 'Report', presetId: 'work', goalMin: 25 }] };
  assert.deepEqual(parseSavedState(JSON.stringify(saved), defaults)?.recentTasks, saved.recentTasks);
  const { recentTasks: _, ...old } = saved;
  assert.deepEqual(parseSavedState(JSON.stringify(old), defaults)?.recentTasks, []);
});
