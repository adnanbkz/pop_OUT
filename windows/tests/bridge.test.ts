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
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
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

test('a failed network-block call reports the real block state, not "nothing blocked"', async () => {
  const active = {
    osActive: true,
    domainsCount: 1,
    ipsCount: 0,
    domains: ['youtube.com'],
    ips: [],
    expiresAtMs: 1,
    staleRecovery: false,
    isElevated: false,
  };
  const calls: string[] = [];
  // Stand in for the Tauri backend: the change fails, but the block is still on.
  (globalThis as { window?: unknown }).window = {
    __TAURI_INTERNALS__: {
      invoke: async (cmd: string) => {
        calls.push(cmd);
        if (cmd === 'get_shield_status') return active;
        throw new Error('shield task failed');
      },
    },
  };
  try {
    const { applyOsShield, clearOsShield } = await import('../src/shared/bridge.ts');
    const cleared = await clearOsShield();
    assert.equal(cleared.ok, false);
    assert.equal(cleared.status.osActive, true);
    const applied = await applyOsShield({ domains: ['youtube.com'], ips: [], blockedApps: [], expiresAtMs: 1 });
    assert.equal(applied.ok, false);
    assert.equal(applied.status.osActive, true);
    assert.deepEqual(calls, ['clear_os_shield', 'get_shield_status', 'apply_os_shield', 'get_shield_status']);
  } finally {
    delete (globalThis as { window?: unknown }).window;
  }
});

// Reset local history, Remove pet and Delete preset (final review round 1): one plain save kept
// the deleted data in the previous copy. These saves must leave no older copy behind.
test('a save after a deletion asks for the save that drops the old copies', async () => {
  const calls: Array<[string, unknown]> = [];
  (globalThis as { window?: unknown }).window = {
    __TAURI_INTERNALS__: {
      invoke: async (cmd: string, args: unknown) => {
        calls.push([cmd, args]);
      },
    },
  };
  try {
    const { savePersistedState, savePersistedStateForgetting } = await import('../src/shared/bridge.ts');
    const state = { ...defaultPersistedState(), history: [] };
    await savePersistedState(state);
    await savePersistedStateForgetting(state);
    assert.deepEqual(
      calls.map(([cmd]) => cmd),
      ['save_state', 'save_state_forgetting'],
    );
    assert.deepEqual(calls[1][1], { json: JSON.stringify(state) });
  } finally {
    delete (globalThis as { window?: unknown }).window;
  }
});

test('in the preview, a save after a deletion also drops the damaged copies kept aside', async () => {
  const { savePersistedStateForgetting } = await import('../src/shared/bridge.ts');
  const store = installLocalStorage({
    [KEY]: '{"version":1,"recentTasks":[{"task":"Secret project X"}]}',
    [`${KEY}_corrupt_1797170246395`]: '{"version":1,"recentTasks":[{"task":"Secret project X"}',
    pop_out_windows_preview_session_v1: '{"task":"now"}',
  });
  const state = { ...defaultPersistedState(), recentTasks: [] };
  await savePersistedStateForgetting(state);
  assert.equal(store.get(KEY), JSON.stringify(state));
  assert.deepEqual([...store.keys()].sort(), [KEY, 'pop_out_windows_preview_session_v1'].sort());
});
