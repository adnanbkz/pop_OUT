import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultPersistedState, loadPersistedState, parseSavedState } from '../src/shared/bridge.ts';

// Minimal in-memory localStorage for the browser-preview code path.
function installLocalStorage(initial: Record<string, string>): Map<string, string> {
  const store = new Map(Object.entries(initial));
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  };
  return store;
}

const KEY = 'pop_out_windows_preview_state_v1';

test('parseSavedState accepts a saved object and rejects garbage', () => {
  const defaults = defaultPersistedState();
  const saved = { ...defaults, lastGoalMin: 45 };
  assert.equal(parseSavedState(JSON.stringify(saved), defaults)?.lastGoalMin, 45);
  assert.equal(parseSavedState('', defaults), null);
  assert.equal(parseSavedState('{"version":1,"settings":', defaults), null);
  assert.equal(parseSavedState('[1,2]', defaults), null);
  assert.equal(parseSavedState('null', defaults), null);
  // A wrong-shaped field falls back to defaults instead of crashing.
  const odd = parseSavedState('{"settings":{"presets":"nope"},"history":5}', defaults);
  assert.ok(odd);
  assert.deepEqual(odd.history, []);
  assert.ok(odd.settings.presets.length > 0);
});

test('a corrupt saved state is kept aside, not overwritten, and reported', async () => {
  const store = installLocalStorage({ [KEY]: '{"version":1,"history":[{"date":' });
  const loaded = await loadPersistedState();
  assert.equal(loaded.recovery, 'reset');
  assert.equal(loaded.state.version, 1);
  assert.equal(store.has(KEY), false);
  const aside = [...store.keys()].filter((k) => k.startsWith(`${KEY}_corrupt_`));
  assert.equal(aside.length, 1);
  assert.equal(store.get(aside[0]), '{"version":1,"history":[{"date":');
});

test('a good saved state loads quietly', async () => {
  const saved = { ...defaultPersistedState(), lastGoalMin: 50 };
  installLocalStorage({ [KEY]: JSON.stringify(saved) });
  const loaded = await loadPersistedState();
  assert.equal(loaded.recovery, null);
  assert.equal(loaded.state.lastGoalMin, 50);
});
