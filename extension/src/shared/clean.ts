// Reads what is saved, whatever shape it is in. It can come from an older version, from a newer one
// or be damaged: every value that makes no sense goes back to its default, and nothing else is lost
// with it. Nothing people made is cut: lists have no limit here (limits are for new imports).
import { detectLang, isLang } from './langs';
import { FIRST_PET, MOODS, OLD_IDS, safeFps } from './pets';
import { DEFAULT_PRESETS, defaultBlocked } from './presets';
import type { DayTotals, Totals } from './stats';
import type { PetManifest, Preset, PresetRules, Session, Settings, Status, Theme, Tone } from './types';

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string';
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const texts = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter(isText).map((x) => x.trim()).filter(Boolean))] : [];
const atLeast = (v: unknown, min: number, otherwise: number): number => (isNumber(v) ? Math.max(min, v) : otherwise);
const one = <T extends string>(v: unknown, of: readonly T[], otherwise: T): T => (of.includes(v as T) ? (v as T) : otherwise);

const THEMES: readonly Theme[] = ['auto', 'paper', 'obsidian', 'forest', 'sakura', 'butter', 'matcha'];
const TONES: readonly Tone[] = ['soft', 'normal'];
const STATUSES: readonly Status[] = ['focus', 'distracted', 'neutral', 'idle', 'paused'];

export function defaultSettings(): Settings {
  return {
    lang: detectLang(),
    petId: FIRST_PET,
    theme: 'auto',
    tone: 'normal',
    presets: structuredClone(DEFAULT_PRESETS),
    graceSeconds: 30,
    idleMinutes: 5,
  };
}

/**
 * Up to version 0.3 a profile had one list, and everything outside it was a distraction. Now the
 * usual distractions go to the second list, and the pet asks about the rest.
 */
function cleanRules(raw: Loose): PresetRules {
  const sites = texts(raw.sites);
  return {
    sites,
    blocked: Array.isArray(raw.blocked) ? texts(raw.blocked) : defaultBlocked(sites),
    askUnlisted: raw.askUnlisted !== false,
    countOutsideBrowser: raw.countOutsideBrowser === true,
  };
}

function cleanPresets(raw: unknown, base: Preset[]): Preset[] {
  if (!Array.isArray(raw)) return base;
  const seen = new Set<string>();
  const presets: Preset[] = [];
  for (const p of raw) {
    if (!isObject(p) || !isText(p.id) || !p.id || seen.has(p.id)) continue;
    seen.add(p.id);
    const known = base.find((b) => b.id === p.id);
    presets.push({
      id: p.id,
      name: (isText(p.name) && p.name.trim()) || known?.name || p.id,
      emoji: isText(p.emoji) ? p.emoji : '',
      ...cleanRules(p),
    });
  }
  return presets.length ? presets : base;
}

export function cleanSettings(raw: unknown): Settings {
  const base = defaultSettings();
  const s = isObject(raw) ? raw : {};
  const petId = isText(s.petId) && s.petId ? s.petId : base.petId;
  return {
    lang: isLang(s.lang) ? s.lang : base.lang,
    petId: Object.hasOwn(OLD_IDS, petId) ? OLD_IDS[petId] : petId,
    theme: one(s.theme, THEMES, base.theme),
    tone: one(s.tone, TONES, base.tone),
    presets: cleanPresets(s.presets, base.presets),
    // Browsers don't ring an alarm sooner than 30 s, so less would be a promise we can't keep.
    graceSeconds: atLeast(s.graceSeconds, 30, base.graceSeconds),
    idleMinutes: atLeast(s.idleMinutes, 1, base.idleMinutes),
  };
}

const counts = (raw: unknown): Record<string, number> =>
  isObject(raw) ? Object.fromEntries(Object.entries(raw).filter((e): e is [string, number] => isNumber(e[1]) && e[1] > 0)) : {};

/** The running session. Null when there is none, or nothing in it says what it was about. */
export function cleanSession(raw: unknown, now: number): Session | null {
  if (!isObject(raw) || !isText(raw.presetId) || !isText(raw.task)) return null;
  const goalMin = Math.min(600, Math.round(atLeast(raw.goalMin, 1, 25)));
  const startedAt = atLeast(raw.startedAt, 0, now);
  const time = (v: unknown) => (isNumber(v) && v > 0 ? v : null);
  const workTab = isObject(raw.workTab) && isNumber(raw.workTab.tabId) ? { tabId: raw.workTab.tabId } : null;
  const bubble = isObject(raw.bubble) && isText(raw.bubble.stamp) && isNumber(raw.bubble.tabId) ? raw.bubble : null;
  const forgotten = isObject(raw.forgotten) ? raw.forgotten : null;
  const streakNudges = atLeast(raw.streakNudges, 0, 0);
  return {
    presetId: raw.presetId,
    task: raw.task,
    ...(isText(raw.taskId) && raw.taskId ? { taskId: raw.taskId } : {}),
    goalMin,
    focusedMs: Math.min(goalMin * 60_000, atLeast(raw.focusedMs, 0, 0)),
    focusByDay: counts(raw.focusByDay),
    status: one(raw.status, STATUSES, 'neutral'),
    since: atLeast(raw.since, 0, startedAt),
    // Without it nobody knows how long ago the last check was: count from now.
    lastTick: atLeast(raw.lastTick, 0, now),
    startedAt,
    currentHost: isText(raw.currentHost) ? raw.currentHost : '',
    ...(raw.asking === true ? { asking: true } : {}),
    distractions: counts(raw.distractions),
    ...(isNumber(raw.driftMs) ? { driftMs: Math.max(0, raw.driftMs) } : {}),
    ...(isNumber(raw.workMs) ? { workMs: Math.max(0, raw.workMs) } : {}),
    ...(raw.listed === true ? { listed: true } : {}),
    streakNudges,
    ...(isNumber(raw.nudgedAt) ? { nudgedAt: raw.nudgedAt } : {}),
    // Older versions said it whenever there had been a reminder in the detour.
    ...(raw.welcome === true || (!('welcome' in raw) && !('nudgedAt' in raw) && streakNudges > 0) ? { welcome: true } : {}),
    totalNudges: atLeast(raw.totalNudges, 0, 0),
    comebacks: atLeast(raw.comebacks, 0, 0),
    lastMilestone: atLeast(raw.lastMilestone, 0, 0),
    pausedUntil: time(raw.pausedUntil),
    remindAt: time(raw.remindAt),
    done: raw.done === true,
    ...(isObject(raw.preset) ? { preset: cleanRules(raw.preset) } : {}),
    nudgeAt: time(raw.nudgeAt),
    checkAt: time(raw.checkAt),
    allowed: texts(raw.allowed),
    workTab,
    ...(bubble
      ? { bubble: { stamp: bubble.stamp as string, tabId: bubble.tabId as number, host: isText(bubble.host) ? bubble.host : null } }
      : {}),
    ...(forgotten
      ? {
          forgotten: {
            focusedMs: atLeast(forgotten.focusedMs, 0, 0),
            nudges: atLeast(forgotten.nudges, 0, 0),
            comebacks: atLeast(forgotten.comebacks, 0, 0),
          },
        }
      : {}),
  };
}

export function cleanTotals(raw: unknown): Totals {
  const days: Totals = {};
  for (const [day, d] of Object.entries(isObject(raw) ? raw : {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !isObject(d)) continue;
    const n = (key: keyof DayTotals) => atLeast(d[key], 0, 0);
    days[day] = { focusedMs: n('focusedMs'), sessions: n('sessions'), goals: n('goals'), nudges: n('nudges'), comebacks: n('comebacks') };
  }
  return days;
}

/**
 * The pet.json of a saved pet. Up to version 0.3 any number of drawings per row was taken, even 6.5
 * or 40, and a row below zero: those pets stay, and only what can't be drawn is put right.
 */
export function cleanManifest(raw: unknown): PetManifest | null {
  if (!isObject(raw) || !isText(raw.id) || !raw.id) return null;
  const size = (v: unknown) => (isNumber(v) && v > 0 ? v : null);
  const frames = size(raw.frames);
  const frameWidth = size(raw.frameWidth);
  const frameHeight = size(raw.frameHeight);
  // No browser draws a picture wider than this, so more was never a pet.
  if (!frames || frames > 65_535 || !frameWidth || !frameHeight) return null;
  const rows = isObject(raw.rows) ? raw.rows : {};
  const row = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : 0);
  return {
    ...(raw as unknown as PetManifest),
    name: isText(raw.name) && raw.name ? raw.name : raw.id,
    frames: Math.max(1, frames),
    frameWidth,
    frameHeight,
    fps: safeFps(raw.fps as number),
    // Every row, also the ones we don't use: together they say how tall the picture is.
    rows: {
      ...Object.fromEntries(Object.entries(rows).map(([name, v]) => [name, row(v)])),
      ...Object.fromEntries(MOODS.map((mood) => [mood, row(rows[mood])])),
    } as PetManifest['rows'],
  };
}
