import assert from 'node:assert/strict';
import test from 'node:test';
import { names, openStore } from '../ui/store.mjs';
import { readSession, writeSession } from '../ui/settings.mjs';

/**
 * Stands in for the Rust side: `disk` holds the files, and each save can be made to take a
 * while, so later calls finish first, as Tauri's IPC allows.
 */
function backend(files = {}, { delays = [], failing = new Set(), loadFails = false } = {}) {
  const disk = new Map(Object.entries(files));
  const calls = [];
  const invoke = async (command, args) => {
    calls.push([command, args]);
    if (command === 'load_state') {
      if (loadFails) throw new Error('unreadable');
      return Object.fromEntries(disk);
    }
    assert.equal(command, 'save_state');
    assert.ok(names.includes(args.name), args.name);
    const delay = delays.shift() ?? 0;
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    if (failing.has(args.name)) throw new Error('disk full');
    if (args.value === null) disk.delete(args.name);
    else disk.set(args.name, args.value);
    return null;
  };
  return { disk, calls, invoke };
}

function oldStorage(values = {}) {
  const map = new Map(Object.entries(values));
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
  };
}

const untouchable = {
  getItem() { throw new Error('old storage read'); },
  removeItem() { throw new Error('old storage changed'); },
};

test('saved files are read once at launch', async () => {
  const { invoke, calls } = backend({ settings: '{"minutes":45}', today: '{"day":"2026-12-13","ms":1}' });
  const store = await openStore(invoke, untouchable);
  assert.equal(store.getItem('settings'), '{"minutes":45}');
  assert.equal(store.getItem('session'), null);
  store.getItem('settings');
  assert.deepEqual(calls.map(([command]) => command), ['load_state']);
});

test('an ended session is deleted from disk, even when an earlier save is still on its way', async () => {
  // The first save takes longest, so without a queue it would land after the delete.
  const { invoke, disk } = backend({}, { delays: [30, 5, 0] });
  const store = await openStore(invoke);
  const session = { task: 'ZQXSECRETTASK', durationMs: 60_000, remainingMs: 59_000, allowed: [] };
  writeSession(session, store);
  writeSession({ ...session, remainingMs: 1_000 }, store);
  writeSession(null, store);
  assert.equal(readSession(store), null);
  await store.flush();
  assert.equal(disk.has('session'), false);
});

test('saves reach the disk in the order they were made', async () => {
  const { invoke, disk, calls } = backend({}, { delays: [20, 10, 0] });
  const store = await openStore(invoke);
  store.setItem('settings', '1');
  store.setItem('settings', '2');
  store.setItem('settings', '3');
  await store.flush();
  assert.equal(disk.get('settings'), '3');
  assert.deepEqual(calls.slice(1).map(([, { value }]) => value), ['1', '2', '3']);
});

test('saving what is already saved writes nothing', async () => {
  const { invoke, calls } = backend({ settings: '{}' });
  const store = await openStore(invoke);
  store.setItem('settings', '{}');
  await store.flush();
  assert.equal(calls.length, 1);
});

test('a failed save does not stop the ones after it', async () => {
  const failing = new Set(['today']);
  const { invoke, disk } = backend({}, { failing });
  const store = await openStore(invoke);
  store.setItem('today', '{}');
  store.setItem('settings', '{"minutes":30}');
  assert.equal(await store.flush(), true);
  assert.equal(disk.get('settings'), '{"minutes":30}');
  assert.equal(store.getItem('today'), '{}');
});

test('without readable files pop_OUT starts from defaults and leaves the old storage alone', async () => {
  const { invoke } = backend({}, { loadFails: true });
  const old = oldStorage({ 'pop-out.desktop.settings': '{"minutes":45}' });
  const store = await openStore(invoke, old);
  assert.equal(store.getItem('settings'), null);
  assert.equal(old.map.size, 1);
  // No bridge at all, as in a plain browser.
  const offline = await openStore(() => Promise.reject(new Error('No Tauri bridge')), untouchable);
  offline.setItem('settings', '{}');
  assert.equal(await offline.flush(), false);
});

test('data from older builds moves from localStorage into the files once', async () => {
  const { invoke, disk } = backend();
  const old = oldStorage({
    'pop-out.desktop.settings': '{"minutes":45}',
    'pop-out.desktop.session': '{"task":"Essay"}',
    'unrelated': 'kept',
  });
  const store = await openStore(invoke, old);
  assert.equal(store.getItem('settings'), '{"minutes":45}');
  assert.deepEqual(Object.fromEntries(disk), { settings: '{"minutes":45}', session: '{"task":"Essay"}' });
  assert.deepEqual([...old.map.keys()], ['unrelated']);
  // Once there are files, the old storage is never read again.
  await openStore(invoke, untouchable);
});

test('the old copy stays until the files are written', async () => {
  const { invoke, disk } = backend({}, { failing: new Set(['session']) });
  const old = oldStorage({ 'pop-out.desktop.settings': '{}', 'pop-out.desktop.session': '{"task":"Essay"}' });
  const store = await openStore(invoke, old);
  assert.equal(store.getItem('session'), '{"task":"Essay"}');
  assert.equal(old.map.size, 2);
  assert.deepEqual([...disk.keys()], ['settings']);
});
