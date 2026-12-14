import { isLanguage } from './i18n.mjs';
import { cleanPresetName, defaultPresets, maxPresets } from './presets.mjs';

// File names in store.mjs.
const key = 'settings';
const sessionKey = 'session';
const todayKey = 'today';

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

// Where reads and writes go when no storage is passed: pop_OUT's files, from store.mjs.
let defaultStorage = null;

export function useStorage(storage) {
  defaultStorage = storage;
}

function read(name, storage) {
  try {
    return JSON.parse((storage ?? defaultStorage).getItem(name));
  } catch {
    // The timer is usable when the device cannot read local data.
    return null;
  }
}

function isSaved(name, storage) {
  try {
    return (storage ?? defaultStorage).getItem(name) !== null;
  } catch {
    return false;
  }
}

function write(name, value, storage) {
  try {
    const target = storage ?? defaultStorage;
    if (value === null) target.removeItem(name);
    else target.setItem(name, JSON.stringify(value));
  } catch {
    // Keep using the values in memory.
  }
}

function savedApps(value) {
  const apps = { x11: appIds(value?.x11), wayland: appIds(value?.wayland) };
  if (Array.isArray(value?.macos)) apps.macos = appIds(value.macos);
  return apps;
}

function readPresets(saved) {
  const presets = [];
  const seen = new Set();
  for (const item of Array.isArray(saved?.presets) ? saved.presets : []) {
    const id = item?.id;
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    presets.push({ id, name: cleanPresetName(item.name), apps: savedApps(item.apps) });
    if (presets.length === maxPresets) break;
  }
  if (presets.length) return presets;
  // First run, or settings saved before presets existed: the old single list becomes Work.
  const fresh = defaultPresets();
  fresh[0].apps = savedApps(saved?.apps);
  return fresh;
}

export function readSettings(storage) {
  const saved = read(key, storage);
  const minutes = saved?.minutes;
  const presets = readPresets(saved);
  return {
    // null follows the system language.
    language: isLanguage(saved?.language) ? saved.language : null,
    minutes: Number.isInteger(minutes) && minutes >= 1 && minutes <= 180 ? minutes : 25,
    grace: [10, 30, 60].includes(saved?.grace) ? saved.grace : 30,
    repeat: repeatChoices.includes(saved?.repeat) ? saved.repeat : 120,
    away: awayChoices.includes(saved?.away) ? saved.away : 5,
    presets,
    lastPresetId: presets.some((preset) => preset.id === saved?.lastPresetId) ? saved.lastPresetId : presets[0].id,
  };
}

export function writeSettings(settings, storage) {
  write(key, settings, storage);
}

const isCount = (value) => Number.isInteger(value) && value >= 0;
// Times come from performance.now(), which may count in fractions of a millisecond, so a time
// is any number from zero up, not only a whole one.
const isTime = (value) => Number.isFinite(value) && value >= 0;
const isDuration = (value) => isTime(value) && value > 0 && value <= 180 * 60_000;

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
    longestMs: isTime(saved.longestMs) ? Math.min(saved.longestMs, saved.durationMs) : 0,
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

/** Focus time for one day. Only today's total is kept: any other day's is deleted when read. */
export function readToday(day, storage) {
  const saved = read(todayKey, storage);
  if (saved?.day === day && isTime(saved.ms)) return saved.ms;
  if (isSaved(todayKey, storage)) write(todayKey, null, storage);
  return 0;
}

/** Milliseconds from `date` to the next local midnight, when today's total starts again. */
export function untilNextDay(date) {
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  return Math.max(1, midnight - date);
}

/**
 * Today's total for one redraw of the window, on any screen. Only the ready screen shows it
 * (`shownMs`), but every screen reads it, so a total from an earlier day is deleted even while a
 * session or its summary stays open past midnight. `wakeMs` is the time until midnight, when the
 * window must redraw to delete the saved total; null when nothing is saved.
 */
export function todayTotal(phase, date, storage) {
  const savedMs = readToday(dayKey(date), storage);
  // Ask "is a file saved?", not "is the total above zero?": a file holding 0 minutes (from an
  // earlier build) must not outlive its day either. readToday has already deleted any other day's.
  const wakeMs = isSaved(todayKey, storage) ? untilNextDay(date) : null;
  return { shownMs: phase === 'ready' ? savedMs : 0, wakeMs };
}

export function addToToday(day, ms, storage) {
  const total = readToday(day, storage) + Math.max(0, Math.round(ms));
  if (!total) {
    // A session ended with no focus adds nothing, so save nothing: no file, no date on disk.
    if (isSaved(todayKey, storage)) write(todayKey, null, storage);
    return 0;
  }
  write(todayKey, { day, ms: total }, storage);
  return total;
}
