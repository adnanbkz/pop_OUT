import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addToToday, dayKey, readSession, readSettings, readToday, todayTotal, untilNextDay, useStorage,
  writeSession, writeSettings,
} from '../ui/settings.mjs';
import { newStats, trackStats } from '../ui/stats.mjs';
import { createSession, pause, remaining } from '../ui/timer.mjs';

function memory() {
  const values = new Map();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

const empty = () => ({ x11: [], wayland: [] });

test('saved presets keep separate X11 and Wayland lists', () => {
  const storage = memory();
  const expected = {
    language: 'es', minutes: 45, grace: 60, repeat: 300, away: 10,
    presets: [
      { id: 'work', name: '', apps: { x11: ['Firefox'], wayland: ['org.mozilla.firefox'] } },
      { id: 'preset-1', name: 'Tesis', apps: { x11: [], wayland: ['org.gnome.Evince'] } },
    ],
    lastPresetId: 'preset-1',
  };
  writeSettings(expected, storage);
  assert.deepEqual(readSettings(storage), expected);
});

test('a first run starts with the Work, Study and Project presets', () => {
  const settings = readSettings(memory());
  assert.deepEqual(settings.presets.map((preset) => preset.id), ['work', 'study', 'project']);
  assert.ok(settings.presets.every((preset) => preset.name === '' && preset.apps.x11.length === 0));
  assert.equal(settings.lastPresetId, 'work');
});

test('the work-app list saved before presets moves into Work', () => {
  const old = { minutes: 30, apps: { x11: ['Code', 'code'], wayland: ['foot'] } };
  const settings = readSettings({ getItem: () => JSON.stringify(old) });
  assert.deepEqual(settings.presets, [
    { id: 'work', name: '', apps: { x11: ['Code'], wayland: ['foot'] } },
    { id: 'study', name: '', apps: empty() },
    { id: 'project', name: '', apps: empty() },
  ]);
  assert.equal(settings.lastPresetId, 'work');
  assert.equal('apps' in settings, false);
});

test('damaged presets are repaired or dropped', () => {
  const saved = {
    presets: [
      { id: 'work', name: '  Trabajo\nprofundo  ', apps: { x11: ['A', 'a', 7], wayland: 'bad' } },
      { id: 'work', name: 'Duplicate', apps: {} },
      { id: 'Bad Id', name: 'x', apps: {} },
      { id: 42 },
      null,
      { id: 'long', name: 'x'.repeat(60) },
    ],
    lastPresetId: 'gone',
  };
  const settings = readSettings({ getItem: () => JSON.stringify(saved) });
  assert.deepEqual(settings.presets, [
    { id: 'work', name: 'Trabajo profundo', apps: { x11: ['A'], wayland: [] } },
    { id: 'long', name: 'x'.repeat(40), apps: empty() },
  ]);
  assert.equal(settings.lastPresetId, 'work');
  const many = { presets: Array.from({ length: 20 }, (_, index) => ({ id: 'preset-' + index })) };
  assert.equal(readSettings({ getItem: () => JSON.stringify(many) }).presets.length, 12);
  assert.equal(readSettings({ getItem: () => JSON.stringify({ presets: 'nope' }) }).presets.length, 3);
});

test('missing or malformed saved settings use safe defaults', () => {
  const damaged = { language: 'xx', minutes: 999, grace: 1, repeat: 7, away: 'soon' };
  const recovered = readSettings({ getItem: () => JSON.stringify(damaged) });
  assert.deepEqual({ ...recovered, presets: undefined, lastPresetId: undefined }, {
    language: null, minutes: 25, grace: 30, repeat: 120, away: 5, presets: undefined, lastPresetId: undefined,
  });
  assert.equal(readSettings({ getItem() { throw new Error('unavailable'); } }).minutes, 25);
  assert.equal(readSettings({ getItem() { throw new Error('unavailable'); } }).presets.length, 3);
});

test('a chosen language is kept; no choice follows the system', () => {
  for (const language of ['en', 'zh', 'es', 'ar', 'fr']) {
    assert.equal(readSettings({ getItem: () => JSON.stringify({ language }) }).language, language);
  }
  assert.equal(readSettings({ getItem: () => JSON.stringify({ language: null }) }).language, null);
  assert.equal(readSettings({ getItem: () => JSON.stringify({ language: 'de' }) }).language, null);
  assert.equal(readSettings({ getItem: () => JSON.stringify({ language: 'toString' }) }).language, null);
});

test('repeat reminders can be turned off', () => {
  assert.equal(readSettings({ getItem: () => JSON.stringify({ repeat: 0 }) }).repeat, 0);
});

const running = {
  task: 'Second task', durationMs: 60_000, remainingMs: 55_000,
  allowed: ['editor', 'foot'], drifts: 2, longestMs: 4_000,
};

test('a session in progress survives closing pop_OUT', () => {
  const storage = memory();
  writeSession(running, storage);
  assert.deepEqual(readSession(storage), running);
  writeSession(null, storage);
  assert.equal(readSession(storage), null);
  assert.equal(storage.values.size, 0);
});

test('a reopened session keeps its longest streak, even in fractions of a millisecond', () => {
  // Streaks come from performance.now(), which may count in fractions of a millisecond.
  const storage = memory();
  const session = { ...running, durationMs: 25 * 60_000, remainingMs: 15 * 60_000, longestMs: 599_999.75 };
  writeSession(session, storage);
  assert.deepEqual(readSession(storage), session);
  // The same from a real streak: started at 1234.56 ms, broken by a drift ten minutes later.
  let timer = createSession(25 * 60_000, 1234.56);
  let stats = trackStats(newStats(), 'ready', 'running', remaining(timer, 1234.56));
  timer = pause(timer, 1234.56 + 10 * 60_000 + 0.25);
  stats = trackStats(stats, 'running', 'distracted', remaining(timer, 0));
  assert.ok(!Number.isInteger(stats.longestMs));
  writeSession({ ...session, remainingMs: Math.round(remaining(timer, 0)), longestMs: stats.longestMs }, storage);
  assert.equal(readSession(storage).longestMs, stats.longestMs);
  // Still never longer than the session, and never negative or not a number.
  const stored = (longestMs) => ({ getItem: () => JSON.stringify({ ...session, longestMs }) });
  assert.equal(readSession(stored(30 * 60_000 + 0.5)).longestMs, 25 * 60_000);
  for (const bad of [-0.5, Number.POSITIVE_INFINITY, null, '600000']) {
    assert.equal(readSession(stored(bad)).longestMs, 0, String(bad));
  }
});

test('damaged saved sessions are ignored instead of restoring nonsense', () => {
  const stored = (value) => ({ getItem: () => (typeof value === 'string' ? value : JSON.stringify(value)) });
  assert.equal(readSession(stored('{not json')), null);
  assert.equal(readSession(stored({ ...running, task: '   ' })), null);
  assert.equal(readSession(stored({ ...running, remainingMs: 0 })), null);
  assert.equal(readSession(stored({ ...running, remainingMs: 90_000 })), null);
  assert.equal(readSession(stored({ ...running, durationMs: 181 * 60_000, remainingMs: 1 })), null);
  assert.equal(readSession(stored({ ...running, remainingMs: Number.NaN })), null);
  assert.equal(readSession({ getItem() { throw new Error('unavailable'); } }), null);
  const repaired = readSession(stored({ ...running, allowed: ['Editor', 3, 'EDITOR'], drifts: -1, longestMs: 'x' }));
  assert.deepEqual(repaired.allowed, ['editor']);
  assert.equal(repaired.drifts, 0);
  assert.equal(repaired.longestMs, 0);
});

test('only today’s focus total is kept; another day’s is deleted when read', () => {
  const storage = memory();
  const saved = () => [...storage.values.values()].map((text) => JSON.parse(text));
  const today = dayKey(new Date(2026, 11, 12, 9, 30));
  assert.equal(today, '2026-12-12');
  assert.equal(readToday(today, storage), 0);
  assert.equal(addToToday(today, 25 * 60_000, storage), 25 * 60_000);
  assert.equal(addToToday(today, 50 * 60_000, storage), 75 * 60_000);
  assert.equal(readToday(today, storage), 75 * 60_000);
  assert.deepEqual(saved(), [{ day: today, ms: 75 * 60_000 }]);
  // A new day starts from zero, and yesterday's total is gone as soon as it's read, not when
  // the next session ends.
  assert.equal(readToday('2026-12-13', storage), 0);
  assert.equal(storage.values.size, 0);
  assert.equal(addToToday('2026-12-13', 60_000, storage), 60_000);
  assert.deepEqual(saved(), [{ day: '2026-12-13', ms: 60_000 }]);
  // A damaged total is deleted too.
  const damaged = memory();
  damaged.setItem('today', '{not json');
  assert.equal(readToday('2026-12-13', damaged), 0);
  assert.equal(damaged.values.size, 0);
  damaged.setItem('today', JSON.stringify({ day: '2026-12-13', ms: -1 }));
  assert.equal(readToday('2026-12-13', damaged), 0);
  assert.equal(damaged.values.size, 0);
  // A total is a time, like a streak: a fraction of a millisecond doesn't make it damaged.
  damaged.setItem('today', JSON.stringify({ day: '2026-12-13', ms: 60_000.5 }));
  assert.equal(readToday('2026-12-13', damaged), 60_000.5);
  assert.equal(damaged.values.size, 1);
});

test('the next day starts at local midnight', () => {
  assert.equal(untilNextDay(new Date(2026, 11, 12, 23, 59, 30)), 30_000);
  assert.equal(untilNextDay(new Date(2026, 11, 31, 12, 0)), 12 * 3_600_000);
  assert.equal(untilNextDay(new Date(2026, 11, 13, 0, 0)), 24 * 3_600_000);
});

const phases = ['ready', 'running', 'distracted', 'waiting', 'idle', 'unavailable', 'paused', 'done'];

test('only the ready screen shows today’s total, but every screen wakes at midnight to delete it', () => {
  const lateEvening = new Date(2026, 11, 13, 23, 59, 1);
  for (const phase of phases) {
    const storage = memory();
    addToToday('2026-12-13', 60_000, storage);
    assert.deepEqual(todayTotal(phase, lateEvening, storage), {
      shownMs: phase === 'ready' ? 60_000 : 0,
      wakeMs: 59_000,
    }, phase);
    // Today's total stays until the day is over.
    assert.equal(storage.values.size, 1, phase);
  }
});

test('a total from an earlier day is deleted on every screen, not only the ready one', () => {
  // For example the done screen, or a paused session, left open past midnight.
  const afterMidnight = new Date(2026, 11, 14, 1, 59);
  for (const phase of phases) {
    const storage = memory();
    addToToday('2026-12-13', 40 * 60_000, storage);
    assert.deepEqual(todayTotal(phase, afterMidnight, storage), { shownMs: 0, wakeMs: null }, phase);
    assert.equal(storage.values.size, 0, phase);
  }
  // With nothing saved there is nothing to wake up for.
  assert.deepEqual(todayTotal('done', afterMidnight, memory()), { shownMs: 0, wakeMs: null });
});

test('a session ended with no focus saves no total, and a saved zero is still deleted at midnight', () => {
  // For example a session started while a non-work app is in front, then ended with New session.
  const storage = memory();
  assert.equal(addToToday('2026-12-13', 0, storage), 0);
  assert.equal(addToToday('2026-12-13', 0.4, storage), 0);
  assert.equal(storage.values.size, 0);
  // A zero saved by an earlier build is deleted when nothing is added to it.
  storage.setItem('today', JSON.stringify({ day: '2026-12-13', ms: 0 }));
  assert.equal(addToToday('2026-12-13', 0, storage), 0);
  assert.equal(storage.values.size, 0);
  // The midnight wake depends on a file being saved, not on its value, so no file outlives its day.
  storage.setItem('today', JSON.stringify({ day: '2026-12-13', ms: 0 }));
  const lateEvening = new Date(2026, 11, 13, 23, 59, 1);
  for (const phase of phases) {
    assert.deepEqual(todayTotal(phase, lateEvening, storage), { shownMs: 0, wakeMs: 59_000 }, phase);
  }
  assert.deepEqual(todayTotal('ready', new Date(2026, 11, 14, 0, 0, 1), storage), { shownMs: 0, wakeMs: null });
  assert.equal(storage.values.size, 0);
});

test('without a storage passed, pop_OUT’s files are used, and nothing breaks before they load', () => {
  useStorage(null);
  assert.equal(readSettings().minutes, 25);
  assert.equal(readSession(), null);
  assert.doesNotThrow(() => writeSession(running));
  const files = memory();
  useStorage(files);
  writeSession(running);
  assert.deepEqual(readSession(), running);
  assert.deepEqual([...files.values.keys()], ['session']);
  writeSession(null);
  assert.equal(files.values.size, 0);
  useStorage(null);
});

test('Mac work apps survive a relaunch without changing Linux selections', () => {
  const storage = memory();
  const settings = readSettings(storage);
  settings.presets[0].apps.macos = ['com.apple.Safari', 'com.apple.safari'];
  writeSettings(settings, storage);
  assert.deepEqual(readSettings(storage).presets[0].apps, { ...empty(), macos: ['com.apple.Safari'] });
});
