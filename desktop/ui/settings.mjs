const key = 'pop-out.desktop.settings';

function appIds(value) {
  const unique = new Map();
  if (Array.isArray(value)) {
    for (const id of value) {
      if (typeof id !== 'string' || !id.trim()) continue;
      const name = id.trim();
      const normalized = name.toLowerCase();
      if (!unique.has(normalized)) unique.set(normalized, name);
    }
  }
  return [...unique.values()];
}

export function readSettings(storage) {
  let saved;
  try {
    saved = JSON.parse((storage ?? globalThis.localStorage).getItem(key));
  } catch {
    // The timer is usable when the device cannot read local preferences.
  }
  const minutes = saved?.minutes;
  return {
    language: ['es', 'en'].includes(saved?.language) ? saved.language : null,
    minutes: Number.isInteger(minutes) && minutes >= 1 && minutes <= 180 ? minutes : 25,
    grace: [10, 30, 60].includes(saved?.grace) ? saved.grace : 30,
    apps: { x11: appIds(saved?.apps?.x11), wayland: appIds(saved?.apps?.wayland) },
  };
}

export function writeSettings(settings, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(key, JSON.stringify(settings));
  } catch {
    // Keep using the current settings in memory.
  }
}
