// Reads the saved state whatever shape it is in. The file can come from an older version, be edited
// by hand or be half written: every value that makes no sense goes back to its default, and nothing
// else is lost with it.
import { cleanRecentTasks, cleanTasks, withoutMissingPresets } from '../../../crates/popout-wasm/core.ts';
import { cleanGrowth, cleanTogether } from '../../../pets/growth.ts';
import { cleanPurse } from '../../../pets/purse.ts';
import { cleanHotkeyMode } from './hotkeys.ts';
import { validateManifest, withOwnIds } from './pets.ts';
import type { DailyStat, PersistedState, Preset, Settings, StoredPet } from './types.ts';

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string';
/** No limit unless one is asked for: a list somebody made must come back whole. */
const texts = (v: unknown, max = Infinity): string[] =>
  Array.isArray(v) ? [...new Set(v.filter(isText).map((x) => x.trim()).filter(Boolean))].slice(0, max) : [];
const number = (v: unknown, min: number, max: number, otherwise: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : otherwise;
const flag = (v: unknown, otherwise: boolean): boolean => (typeof v === 'boolean' ? v : otherwise);
const one = <T extends string>(v: unknown, of: readonly T[], otherwise: T): T => (of.includes(v as T) ? (v as T) : otherwise);

function cleanPreset(raw: unknown, untitled: string): Preset | null {
  if (!isObject(raw) || !isText(raw.id) || !raw.id) return null;
  return {
    id: raw.id,
    // By letters, not by length: half an emoji would make storage.rs take the whole file for damaged.
    name: (isText(raw.name) && [...raw.name.trim()].slice(0, 60).join('')) || untitled,
    emoji: isText(raw.emoji) ? raw.emoji : '',
    apps: texts(raw.apps),
    browserKeywords: texts(raw.browserKeywords),
    blockedKeywords: texts(raw.blockedKeywords),
    blockedIps: texts(raw.blockedIps),
    allowUnknownBrowsers: flag(raw.allowUnknownBrowsers, false),
    ...(raw.allowUnknownApps === true ? { allowUnknownApps: true } : {}),
  };
}

function cleanPresets(raw: unknown, base: Preset[]): Preset[] {
  if (!Array.isArray(raw)) return base;
  const seen = new Set<string>();
  const presets = raw
    .map((p) => cleanPreset(p, base[0].name))
    .filter((p): p is Preset => p !== null && !seen.has(p.id) && Boolean(seen.add(p.id)));
  return presets.length ? presets : base;
}

function cleanSettings(raw: unknown, base: Settings): Settings {
  const s = isObject(raw) ? raw : {};
  const position = isObject(s.petPosition) ? s.petPosition : null;
  const at = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  return {
    lang: one(s.lang, ['en', 'zh', 'es', 'ar', 'fr'], base.lang),
    theme: one(s.theme, ['auto', 'obsidian', 'paper', 'forest', 'sakura', 'butter', 'matcha'], base.theme),
    petId: isText(s.petId) && s.petId ? s.petId : base.petId,
    presets: cleanPresets(s.presets, base.presets),
    graceSeconds: number(s.graceSeconds, 5, 600, base.graceSeconds),
    nudgeRepeatSeconds: number(s.nudgeRepeatSeconds, 30, 600, base.nudgeRepeatSeconds),
    idleMinutes: number(s.idleMinutes, 1, 60, base.idleMinutes),
    overlayCorner: one(s.overlayCorner, ['bottom-right', 'bottom-left', 'top-right', 'top-left'], base.overlayCorner),
    desktopPetEnabled: flag(s.desktopPetEnabled, base.desktopPetEnabled),
    petSize: one(s.petSize, ['sm', 'md', 'lg'], base.petSize),
    petPosition: position && at(position.x) && at(position.y) ? { x: position.x as number, y: position.y as number } : null,
    motivationIntervalMin: number(s.motivationIntervalMin, 0, 240, base.motivationIntervalMin),
    motivationPhrases: texts(s.motivationPhrases, 20),
    // Up to version 0.3 there was only "come to the middle of the screen", yes or no.
    tone: one(s.tone, ['soft', 'normal', 'firm'], isObject(raw) && 'walkOnDistraction' in s ? (s.walkOnDistraction === false ? 'normal' : 'firm') : base.tone),
    soundEnabled: flag(s.soundEnabled, base.soundEnabled),
    ambientSound: one(s.ambientSound, ['off', 'rain', 'brown', 'drone'], base.ambientSound),
    ambientVolume: number(s.ambientVolume, 0.05, 1, base.ambientVolume),
    blockMode: one(s.blockMode, ['nudge', 'shield', 'strict'], base.blockMode),
    shieldCloseApps: flag(s.shieldCloseApps, base.shieldCloseApps),
    minimizeToTray: flag(s.minimizeToTray, base.minimizeToTray),
    launchAtStartup: flag(s.launchAtStartup, base.launchAtStartup),
    hotkeys: cleanHotkeyMode(s.hotkeys),
  };
}

/** The widest image WebView2 can draw. */
const MAX_IMAGE_SIDE = 65_535;

function cleanPets(raw: unknown): StoredPet[] {
  if (!Array.isArray(raw)) return [];
  const pets: StoredPet[] = [];
  for (const p of raw as Array<Partial<StoredPet> | null>) {
    if (!isObject(p) || !isText(p.sheetUrl) || !p.sheetUrl.startsWith('data:image/')) continue;
    try {
      // Checked like a new import, but it keeps the id it was saved with: settings name it.
      const id = isObject(p.manifest) && isText(p.manifest.id) ? p.manifest.id : '';
      // Version 0.3 took any number of drawings per row, even 6.5: those pets stay. No image is
      // wider than MAX_IMAGE_SIDE, so more than that was never a pet.
      const { frames } = (p.manifest ?? {}) as { frames?: unknown };
      const whole = typeof frames === 'number' && frames > 0 ? Math.max(1, Math.floor(frames)) : frames;
      const manifest = validateManifest({ ...(p.manifest as object), frames: whole }, MAX_IMAGE_SIDE);
      pets.push({ manifest: { ...manifest, id: id || manifest.id }, sheetUrl: p.sheetUrl, builtin: false });
    } catch {
      // Without a name or a grid it can't be drawn, and it would break every later import.
    }
  }
  return withOwnIds(pets);
}

function cleanHistory(raw: unknown): DailyStat[] {
  if (!Array.isArray(raw)) return [];
  const days = new Map<string, DailyStat>();
  for (const d of raw) {
    if (!isObject(d) || !isText(d.date) || !/^\d{4}-\d\d-\d\d$/.test(d.date)) continue;
    const distractions: Record<string, number> = {};
    if (isObject(d.distractions)) {
      for (const [name, n] of Object.entries(d.distractions)) {
        const count = number(n, 0, 100_000, 0);
        if (count > 0) distractions[name] = count;
      }
    }
    days.set(d.date, {
      date: d.date,
      focusedMs: number(d.focusedMs, 0, 86_400_000, 0),
      sessionsCompleted: number(d.sessionsCompleted, 0, 10_000, 0),
      nudges: number(d.nudges, 0, 100_000, 0),
      distractions,
    });
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-60);
}

export function cleanState(raw: unknown, base: PersistedState, now: number): PersistedState {
  const saved = isObject(raw) ? raw : {};
  const settings = cleanSettings(saved.settings, base.settings);
  const growth = cleanGrowth(saved.growth);
  const together = cleanTogether(saved.together);
  const purse = cleanPurse(saved.purse, now, 60);
  const state: PersistedState = {
    version: 1,
    settings,
    customPets: cleanPets(saved.customPets),
    history: cleanHistory(saved.history),
    lastPresetId: isText(saved.lastPresetId) ? saved.lastPresetId : base.lastPresetId,
    lastGoalMin: Math.round(number(saved.lastGoalMin, 1, 600, base.lastGoalMin)),
    recentTasks: cleanRecentTasks(saved.recentTasks),
    tasks: cleanTasks(saved.tasks, now),
    ...(Object.keys(growth).length ? { growth } : {}),
    ...(together ? { together } : {}),
    ...(purse ? { purse } : {}),
    ...(typeof saved.lastBankedSessionStart === 'number' ? { lastBankedSessionStart: saved.lastBankedSessionStart } : {}),
    ...(saved.historyFormat === 2 ? { historyFormat: 2 as const } : {}),
    ...(saved.trayHelloShown === true ? { trayHelloShown: true } : {}),
    ...(saved.metMofle === true ? { metMofle: true } : {}),
  };
  // A file saved before Delete preset cleaned up after itself can still name a deleted preset.
  return withoutMissingPresets(state, settings.presets);
}
