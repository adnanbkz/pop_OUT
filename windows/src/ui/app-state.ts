// What the main window knows while it is open, in one place, and how it is saved.
import type { Pet } from '../../../pets/player.ts';
import { petsFromBook, type PetBook } from '../../../pets/player.ts';
import { fmtMinutes, t, type Key } from '../shared/i18n.ts';
import { petFromStored } from '../shared/pets.ts';
import { blockModeHere, can, wordsHere } from '../shared/platform.ts';
import { forgetSavePending, savePersistedState, savePersistedStateForgetting } from '../shared/storage.ts';
import type { ActiveWindow, PersistedState, Session, Settings, ShieldStatus, Theme } from '../shared/types.ts';

export type View = 'home' | 'pets' | 'profiles' | 'diary' | 'settings';

/** A session that ended before its time, while the window still talks about it. */
export interface Ending {
  kind: 'finished' | 'stopped';
  task: string;
  taskId?: string;
  presetId: string;
  focusedMs: number;
  /** What the pet answered to the reason the person tapped. The reason itself is not kept. */
  reply?: Key;
}

export interface Notice {
  key: Key;
  vars?: Record<string, string | number>;
  action?: { label: Key; run: () => void };
}

export const app = {
  state: undefined as unknown as PersistedState,
  pets: [] as Pet[],
  session: null as Session | null,
  ending: null as Ending | null,
  /** The window in front, the last time the system said so. */
  latestWindow: null as ActiveWindow | null,
  view: 'home' as View,
  compact: false,
  /** Something to read above the views until it is closed. */
  notice: null as Notice | null,
  shield: {
    osActive: false,
    domainsCount: 0,
    ipsCount: 0,
    domains: [],
    ips: [],
    expiresAtMs: null,
    staleRecovery: false,
    isElevated: false,
  } as ShieldStatus,
};

export const lang = () => app.state.settings.lang;
export const tr = (key: Key, vars?: Record<string, string | number>) => t(lang(), wordsHere(key), vars);
export const minutes = (min: number) => fmtMinutes(lang(), min);

export function running(): Session | null {
  return app.session && !app.session.done ? app.session : null;
}

/** The settings as far as this system can follow them. What the person chose stays as saved. */
export function settingsHere(): Settings {
  const { settings } = app.state;
  return {
    ...settings,
    blockMode: blockModeHere(settings.blockMode),
    shieldCloseApps: settings.shieldCloseApps && can().closeApps,
  };
}

// ---------- Drawing ----------

type Drawn = View | 'frame' | 'after';
const drawers = new Map<Drawn, () => void>();

/** Each view says how it is drawn; only the one on screen is. The frame goes first, 'after' last. */
export function drawWith(view: Drawn, draw: () => void): void {
  drawers.set(view, draw);
}

export function draw(view: View = app.view): void {
  drawers.get('frame')?.();
  // The small window has no views.
  if (view === app.view && !app.compact) drawers.get(view)?.();
  drawers.get('after')?.();
}

export function say(notice: Notice | null): void {
  app.notice = notice;
  drawers.get('frame')?.();
}

// ---------- Look ----------

export function resolvedTheme(): Exclude<Theme, 'auto'> {
  const { theme } = app.state.settings;
  if (theme !== 'auto') return theme;
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'paper' : 'obsidian';
}

// ---------- Pets ----------

export function setPetBook(book: PetBook): void {
  app.pets = petsFromBook(book, 'art');
}

export function allPets(): Pet[] {
  return [...app.pets, ...app.state.customPets.map(petFromStored)];
}

export function currentPet(): Pet {
  const all = allPets();
  return all.find((p) => p.id === app.state.settings.petId) ?? all[0];
}

// ---------- Saving ----------

export async function persist(): Promise<void> {
  await savePersistedState(app.state);
  hideForgetNoticeOnceSaved();
}

/**
 * Save right after the user deleted something. A plain save keeps the previous state.json as a
 * backup, so the deleted data would stay on disk; this one leaves no older copy behind.
 * `dropDamagedCopies`: deleting the diary also deletes damaged files kept aside.
 * If it fails (disk full, the file held by another program), the user is told instead of the
 * click silently stopping halfway; every later save tries it again, and so does Quit. Returns
 * whether it worked.
 */
export async function persistForgetting(dropDamagedCopies = false): Promise<boolean> {
  try {
    await savePersistedStateForgetting(app.state, dropDamagedCopies);
  } catch {
    say({ key: 'forgetSaveFailed' });
    return false;
  }
  hideForgetNoticeOnceSaved();
  return true;
}

function hideForgetNoticeOnceSaved(): void {
  // While a deletion is not saved yet, every save is a forgetting one: this one may have done it.
  if (app.notice?.key === 'forgetSaveFailed' && !forgetSavePending()) say(null);
}
