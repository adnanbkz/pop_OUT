// pop_OUT's saved data lives in small files the Rust side writes (see src-tauri/src/store.rs),
// not in localStorage: WebKitGTK's localStorage journal keeps deleted values on disk until the
// app closes. This module gives settings.mjs the same getItem/setItem/removeItem it had before.

export const names = ['settings', 'session', 'today'];

// Where builds before these files kept the same data, moved over once.
const oldKeys = {
  settings: 'pop-out.desktop.settings',
  session: 'pop-out.desktop.session',
  today: 'pop-out.desktop.today',
};

/**
 * Reads every saved file once; later reads come from memory. Saves go out one at a time, in
 * order, because invoke calls can finish out of order and a session saved after its delete would
 * bring it back.
 * `oldStorage` is the old localStorage, read only when there are no files yet.
 */
export async function openStore(invoke, oldStorage = null) {
  const values = new Map();
  let loaded = false;
  try {
    const saved = await invoke('load_state');
    for (const name of names) {
      if (typeof saved?.[name] === 'string') values.set(name, saved[name]);
    }
    loaded = true;
  } catch {
    // Start from the defaults; saving may still work.
  }

  let queue = Promise.resolve(true);
  const save = (name, value) => {
    const done = queue.then(() => invoke('save_state', { name, value })).then(() => true, () => false);
    queue = done;
    return done;
  };

  const store = {
    getItem: (name) => values.get(name) ?? null,
    setItem(name, value) {
      if (values.get(name) === value) return;
      values.set(name, value);
      save(name, value);
    },
    removeItem(name) {
      values.delete(name);
      save(name, null);
    },
    /** Resolves once every save so far has been written (or has failed). */
    flush: () => queue,
  };

  if (loaded && values.size === 0 && oldStorage) await moveOldData(oldStorage, values, save);
  return store;
}

async function moveOldData(oldStorage, values, save) {
  const found = [];
  for (const name of names) {
    let text = null;
    try {
      text = oldStorage.getItem(oldKeys[name]);
    } catch {
      return;
    }
    if (typeof text === 'string') found.push([name, text]);
  }
  if (!found.length) return;
  for (const [name, text] of found) values.set(name, text);
  const written = await Promise.all(found.map(([name, text]) => save(name, text)));
  // Keep the old copy unless every file was written, so a failed move can be tried again.
  if (!written.every(Boolean)) return;
  try {
    for (const [name] of found) oldStorage.removeItem(oldKeys[name]);
  } catch {
    // The Rust side deletes the old storage folder at the next launch anyway.
  }
}
