import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultPersistedState, parseSavedState } from '../src/shared/bridge.ts';
import { defaultPresets } from '../src/shared/match.ts';
import {
  cleanRecentTasks,
  RECENT_LIMIT,
  recentToStart,
  rememberTask,
  shortTask,
  withoutMissingPresets,
} from '../src/shared/recent.ts';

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

// Delete preset (round 3): a custom preset's id is made from its name ("acme-job-hunt-mxlz2fkk").
// The delete only removed the preset, so the last preset used and the recent tasks kept the id, and
// the save that should leave no older copy wrote the deleted preset's name into both files.
test('after Delete preset, no saved field still names the deleted preset', () => {
  const defaults = defaultPersistedState();
  const acme = { ...defaults.settings.presets[0], id: 'acme-job-hunt-mxlz2fkk', name: 'Acme job hunt' };
  const before = {
    ...defaults,
    settings: { ...defaults.settings, presets: [...defaults.settings.presets, acme] },
    lastPresetId: acme.id,
    recentTasks: [
      { task: 'Cover letter for the job', presetId: acme.id, goalMin: 50 },
      { task: 'Report', presetId: 'work', goalMin: 25 },
    ],
  };
  const presets = before.settings.presets.filter((p) => p.id !== acme.id);
  const after = withoutMissingPresets({ ...before, settings: { ...before.settings, presets } }, presets);
  const json = JSON.stringify(after);
  assert.equal(json.includes('acme'), false, json);
  assert.equal(after.lastPresetId, presets[0].id);
  // The tasks stay (they are history, not the preset) and start with the first preset, as before.
  assert.deepEqual(after.recentTasks, [
    { task: 'Cover letter for the job', presetId: presets[0].id, goalMin: 50 },
    { task: 'Report', presetId: 'work', goalMin: 25 },
  ]);
  assert.deepEqual(recentToStart(after.recentTasks[0], presets), recentToStart(before.recentTasks[0], presets));
  // Everything else is untouched.
  assert.deepEqual({ ...after, lastPresetId: '', recentTasks: [] }, { ...before, settings: after.settings, lastPresetId: '', recentTasks: [] });
});

test('a file that still names a deleted preset is cleaned when it loads', () => {
  const defaults = defaultPersistedState();
  const saved = {
    ...defaults,
    lastPresetId: 'acme-job-hunt-mxlz2fkk',
    recentTasks: [{ task: 'Report', presetId: 'acme-job-hunt-mxlz2fkk', goalMin: 25 }],
  };
  const loaded = parseSavedState(JSON.stringify(saved), defaults);
  assert.ok(loaded);
  assert.equal(loaded.lastPresetId, defaults.settings.presets[0].id);
  assert.equal(loaded.recentTasks?.[0].presetId, defaults.settings.presets[0].id);
  assert.equal(JSON.stringify(loaded).includes('acme'), false);
  // A preset that still exists keeps its place.
  const kept = parseSavedState(JSON.stringify({ ...defaults, lastPresetId: 'work' }), defaults);
  assert.equal(kept?.lastPresetId, 'work');
});
