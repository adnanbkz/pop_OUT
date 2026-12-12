const key = 'pop-out.desktop.settings';
const sessionKey = 'pop-out.desktop.session';
const todayKey = 'pop-out.desktop.today';

export const repeatChoices = [0, 120, 300];
export const awayChoices = [2, 5, 10, 15];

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

function read(name, storage) {
  try {
    return JSON.parse((storage ?? globalThis.localStorage).getItem(name));
  } catch {
    // The timer is usable when the device cannot read local data.
    return null;
  }
}

function write(name, value, storage) {
  try {
    const target = storage ?? globalThis.localStorage;
    if (value === null) target.removeItem(name);
    else target.setItem(name, JSON.stringify(value));
  } catch {
    // Keep using the values in memory.
  }
}

export function readSettings(storage) {
  const saved = read(key, storage);
  const minutes = saved?.minutes;
  return {
    language: ['es', 'en'].includes(saved?.language) ? saved.language : null,
    minutes: Number.isInteger(minutes) && minutes >= 1 && minutes <= 180 ? minutes : 25,
    grace: [10, 30, 60].includes(saved?.grace) ? saved.grace : 30,
    repeat: repeatChoices.includes(saved?.repeat) ? saved.repeat : 120,
    away: awayChoices.includes(saved?.away) ? saved.away : 5,
    apps: { x11: appIds(saved?.apps?.x11), wayland: appIds(saved?.apps?.wayland) },
  };
}

export function writeSettings(settings, storage) {
  write(key, settings, storage);
}

const isCount = (value) => Number.isInteger(value) && value >= 0;
const isDuration = (value) => Number.isFinite(value) && value > 0 && value <= 180 * 60_000;

/**
 * The session in progress, so closing pop_OUT, a crash or a logout doesn't lose it.
 * Returns null when nothing usable is saved.
 */
export function readSession(storage) {
  const saved = read(sessionKey, storage);
  const task = typeof saved?.task === 'string' ? saved.task.trim().slice(0, 100) : '';
  if (!task || !isDuration(saved.remainingMs) || !isDuration(saved.durationMs)
    || saved.remainingMs > saved.durationMs) {
    return null;
  }
  return {
    task,
    durationMs: saved.durationMs,
    remainingMs: saved.remainingMs,
    allowed: appIds(saved.allowed).map((id) => id.toLowerCase()),
    drifts: isCount(saved.drifts) ? saved.drifts : 0,
    longestMs: isCount(saved.longestMs) ? Math.min(saved.longestMs, saved.durationMs) : 0,
  };
}

/** Saves the session in progress, or forgets it when given null. */
export function writeSession(session, storage) {
  write(sessionKey, session, storage);
}

/** Local calendar day, such as 2026-12-12. */
export function dayKey(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
}

/** Focus time for one day. Only today's total is kept; an older day reads as zero. */
export function readToday(day, storage) {
  const saved = read(todayKey, storage);
  return saved?.day === day && isCount(saved.ms) ? saved.ms : 0;
}

export function addToToday(day, ms, storage) {
  const total = readToday(day, storage) + Math.max(0, Math.round(ms));
  write(todayKey, { day, ms: total }, storage);
  return total;
}
