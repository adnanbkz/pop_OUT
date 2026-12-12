import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addToToday, dayKey, readSession, readSettings, readToday, writeSession, writeSettings,
} from '../ui/settings.mjs';

function memory() {
  const values = new Map();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test('saved work apps stay separate for X11 and Wayland', () => {
  const storage = memory();
  const expected = {
    language: 'es', minutes: 45, grace: 60, repeat: 300, away: 10,
    apps: { x11: ['Firefox'], wayland: ['org.mozilla.firefox'] },
  };
  writeSettings(expected, storage);
  assert.deepEqual(readSettings(storage), expected);
});

test('missing or malformed saved settings use safe defaults', () => {
  const damaged = {
    language: 'xx', minutes: 999, grace: 1, repeat: 7, away: 'soon',
    apps: { x11: ['App', null, 'APP'], wayland: 'bad' },
  };
  const recovered = readSettings({ getItem: () => JSON.stringify(damaged) });
  assert.deepEqual(recovered, {
    language: null, minutes: 25, grace: 30, repeat: 120, away: 5, apps: { x11: ['App'], wayland: [] },
  });
  assert.equal(readSettings({ getItem() { throw new Error('unavailable'); } }).minutes, 25);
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

test('only today’s focus total is kept', () => {
  const storage = memory();
  const today = dayKey(new Date(2026, 11, 12, 9, 30));
  assert.equal(today, '2026-12-12');
  assert.equal(readToday(today, storage), 0);
  assert.equal(addToToday(today, 25 * 60_000, storage), 25 * 60_000);
  assert.equal(addToToday(today, 50 * 60_000, storage), 75 * 60_000);
  // A new day starts from zero and replaces yesterday's total.
  assert.equal(readToday('2026-12-13', storage), 0);
  assert.equal(addToToday('2026-12-13', 60_000, storage), 60_000);
  assert.equal(readToday(today, storage), 0);
  assert.equal(storage.values.size, 1);
});
