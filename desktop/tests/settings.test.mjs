import assert from 'node:assert/strict';
import test from 'node:test';
import { readSettings, writeSettings } from '../ui/settings.mjs';

test('saved work apps stay separate for X11 and Wayland', () => {
  const values = new Map();
  const storage = {
    getItem: values.get.bind(values),
    setItem: values.set.bind(values),
  };
  const expected = { language: 'es', minutes: 45, grace: 60, apps: { x11: ['Firefox'], wayland: ['org.mozilla.firefox'] } };
  writeSettings(expected, storage);
  assert.deepEqual(readSettings(storage), expected);
});

test('missing or malformed saved settings use safe defaults', () => {
  const damaged = { language: 'xx', minutes: 999, grace: 1, apps: { x11: ['App', null, 'APP'], wayland: 'bad' } };
  const recovered = readSettings({ getItem: () => JSON.stringify(damaged) });
  assert.deepEqual(recovered, { language: null, minutes: 25, grace: 30, apps: { x11: ['App'], wayland: [] } });
  assert.equal(readSettings({ getItem() { throw new Error('unavailable'); } }).minutes, 25);
});
