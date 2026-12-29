// What the main window knows while it is open, in one place, and how it is saved.
import { Closet } from '../../../pets/closet.ts';
import { grownOf, inForm } from '../../../pets/growth.ts';
import type { Pet } from '../../../pets/player.ts';
import { petsFromBook, type PetBook } from '../../../pets/player.ts';
import { newPurse, outfitOf, type Purse } from '../../../pets/purse.ts';
import { fmtMinutes, t, type Key } from '../shared/i18n.ts';
import { FIRST_PET, petFromStored } from '../shared/pets.ts';
import { blockModeHere, can, wordsHere } from '../shared/platform.ts';
import { forgetSavePending, saveActiveSession, savePersistedState, savePersistedStateForgetting, type EndedSession } from '../shared/storage.ts';
import type { ActiveWindow, PersistedState, Session, Settings, ShieldStatus, Theme } from '../shared/types.ts';

export type View = 'home' | 'pets' | 'play' | 'profiles' | 'diary' | 'settings';

/** A session that ended before its time, while the window still talks about it. */
export interface Ending {
  kind: 'finished' | 'stopped';
  task: string;
  taskId?: string;
  presetId: string;
  focusedMs: number;
  /** The coins it gave. */
  coins: number;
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
  /** Goes up when the pet looks different, for pages that are not drawn again without a reason. */
  looks: 0,
  /** Something to read above the views until it is closed. */
  notice: null as Notice | null,
  /** Over, and not in the diary on the disk yet: they wait in the session's file for a save that works. */
  unsaved: [] as EndedSession[],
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

/**
 * Coming from another app, the press that brings the window to the front already changes what it says, and
 * the web view sends no click to a button that is gone when the mouse comes up. So from the press until the
 * click everything stays where it is, and what changed meanwhile is drawn right after.
 */
let pressed = false;
let late: (() => void) | null = null;

export const isPressed = (): boolean => pressed;

/** Once per page. */
export function keepStillWhilePressed(): void {
  let lifted: number | undefined;
  const release = () => {
    clearTimeout(lifted);
    if (!pressed) return;
    pressed = false;
    // With a mouse the click comes right after the button goes up, before this.
    if (late) setTimeout(late, 0);
    late = null;
  };
  document.addEventListener('pointerdown', (e) => {
    release();
    // Not a list of the system's own (`select`): it may keep the mouse for itself until it closes.
    pressed = (e.target as Element | null)?.closest?.('button, label, input') != null;
  }, true);
  document.addEventListener('pointerup', (e) => {
    // With a finger or a pen it comes a moment later, or never if they moved away.
    if (e.pointerType === 'touch' || e.pointerType === 'pen') lifted = window.setTimeout(release, 100);
    else release();
  }, true);
  document.addEventListener('click', release, true);
  document.addEventListener('pointercancel', release, true);
  // The button went up out of the window, and nobody said so.
  window.addEventListener('blur', release);
  document.addEventListener('pointermove', (e) => {
    if (!e.buttons) release();
  }, true);
}

export function draw(view: View = app.view): void {
  if (pressed) {
    late = draw;
    return;
  }
  drawers.get('frame')?.();
  // The small window has no views.
  if (view === app.view && !app.compact) drawers.get(view)?.();
  drawers.get('after')?.();
}

/** Only the bar and the strips. */
export function drawTop(): void {
  if (pressed) late ??= drawTop;
  else drawers.get('frame')?.();
}

export function say(notice: Notice | null): void {
  app.notice = notice;
  drawTop();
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

/** The one the person chose, in its first form, as all the pets of the shelf. */
export function chosenPet(): Pet {
  const all = allPets();
  return all.find((p) => p.id === app.state.settings.petId) ?? all.find((p) => p.id === FIRST_PET) ?? all[0];
}

/** The one the person chose, as it is now. */
export const currentPet = (): Pet => asGrown(chosenPet());

/** In the form it has reached and with its clothes on. For a pet in its first form, never for `currentPet()`. */
export const asGrown = (pet: Pet): Pet =>
  closet.now(inForm(pet, grownOf(app.state.growth ?? {}, pet.id).form), outfitOf(purse(), pet.id), () => {
    app.looks += 1;
    onDressed();
  });

/** The coins, the food and the clothes (pets/purse.ts). */
export const purse = (): Purse => app.state.purse ?? newPurse();

const ownFile = async (path: string): Promise<Response> => {
  const file = await fetch(path);
  if (!file.ok) throw new Error(`${path}: ${file.status}`);
  return file;
};
const closet = new Closet(
  async () => (await ownFile('art/heads.json')).json(),
  async (url) => (await ownFile(url)).blob(),
);
let onDressed = () => {};
/** `then` runs when clothes that were being put on can be seen. */
export function whenDressed(then: () => void): void {
  onDressed = then;
}

// ---------- Saving ----------

/** What the person has to know about their own data. Nothing else takes its place. */
const ABOUT_DATA: Key[] = ['stateReset', 'stateRestored', 'forgetSaveFailed'];
export const mustStay = (notice: Notice | null): boolean => notice !== null && ABOUT_DATA.includes(notice.key);

/** The last save did not work, and there is something to write down before quitting. */
let owed = false;
export const saveOwed = (): boolean => owed || forgetSavePending();

/**
 * Whether it worked. If not (disk full, the file held by another program), the window says so and goes on
 * with what it has: the next save takes everything, and Quit tries again.
 */
export async function persist(): Promise<boolean> {
  const ok = await saving(() => savePersistedState(app.state));
  owed = !ok;
  if (ok) hideNoticeOnceSaved();
  else if (forgetSavePending()) say({ key: 'forgetSaveFailed' });
  else if (!mustStay(app.notice)) say({ key: 'saveFailed' });
  return ok;
}

/** Whether it worked. The sessions that waited for it leave their file, or go in it. */
async function saving(save: () => Promise<void>): Promise<boolean> {
  // One that ends while this is on its way is not in what is being saved.
  const going = app.unsaved;
  const ok = await save().then(
    () => true,
    () => false,
  );
  if (!going.length) return ok;
  if (ok) app.unsaved = app.unsaved.filter((one) => !going.includes(one));
  await saveActiveSession(running(), app.shield.osActive, app.unsaved);
  return ok;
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
  const ok = await saving(() => savePersistedStateForgetting(app.state, dropDamagedCopies));
  if (ok) {
    owed = false;
    hideNoticeOnceSaved();
  } else say({ key: 'forgetSaveFailed' });
  return ok;
}

function hideNoticeOnceSaved(): void {
  // While a deletion is not saved yet, every save is a forgetting one: this one may have done it.
  if (app.notice?.key === 'saveFailed' || (app.notice?.key === 'forgetSaveFailed' && !forgetSavePending())) say(null);
}
