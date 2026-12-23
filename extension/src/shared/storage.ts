// Thin wrapper around chrome.storage.local (on-device only, never synced).
import { detectLang, isLang } from './i18n';
import { importedPetId } from './pets';
import { recentTotals, type Totals } from './stats';
import type { PetManifest, PetStyle, Preset, Session, Settings, StoredPet } from './types';

export const DEFAULT_PRESETS: Preset[] = [
  {
    id: 'work',
    name: 'Work',
    emoji: '💼',
    sites: ['mail.google.com', 'calendar.google.com', 'docs.google.com', 'notion.so', 'slack.com', 'linear.app', 'figma.com'],
    countOutsideBrowser: true,
  },
  {
    id: 'study',
    name: 'Study',
    emoji: '📚',
    sites: ['wikipedia.org', 'classroom.google.com', 'docs.google.com', 'khanacademy.org', 'coursera.org', 'claude.ai', 'deepl.com'],
    countOutsideBrowser: false,
  },
  {
    id: 'project',
    name: 'Project',
    emoji: '🚀',
    sites: ['github.com', 'stackoverflow.com', 'developer.mozilla.org', 'claude.ai', 'localhost', '127.0.0.1'],
    countOutsideBrowser: true,
  },
];

export function defaultSettings(): Settings {
  return {
    lang: detectLang(),
    petId: 'pip',
    presets: structuredClone(DEFAULT_PRESETS),
    graceSeconds: 30,
    idleMinutes: 5,
  };
}

export async function getSettings(): Promise<Settings> {
  const { settings } = await chrome.storage.local.get('settings');
  const merged: Settings = { ...defaultSettings(), ...(settings ?? {}) };
  // A language this version can't show (saved by a newer one) would leave the pages blank.
  if (!isLang(merged.lang)) merged.lang = detectLang();
  return merged;
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ settings });
}

export async function getSession(): Promise<Session | null> {
  const { session } = await chrome.storage.local.get('session');
  return session ?? null;
}

export async function saveSession(session: Session | null): Promise<void> {
  if (session) await chrome.storage.local.set({ session });
  else await chrome.storage.local.remove('session');
}

/** Daily totals for the last 14 days (see stats.ts): numbers only, never site names. */
export async function getTotals(): Promise<Totals> {
  const { totals } = await chrome.storage.local.get('totals');
  return (totals as Totals | undefined) ?? {};
}

export async function saveTotals(totals: Totals | null): Promise<void> {
  if (totals) await chrome.storage.local.set({ totals });
  else await chrome.storage.local.remove('totals');
}

/**
 * Drop days older than 14 from the totals and return the rest. Writes only when a day goes, so
 * opening the popup costs no write on most days. A failed write leaves them for the next check.
 */
export async function dropOldTotals(now: number): Promise<Totals> {
  const totals = await getTotals();
  const kept = recentTotals(totals, now);
  const left = Object.keys(kept).length;
  if (left < Object.keys(totals).length) await saveTotals(left ? kept : null).catch(() => undefined);
  return kept;
}

/**
 * The pets that ship inside the extension, in /pets/<dir>, in the order Settings shows them (the
 * same ten as the website and the other apps). `id` is the one in each pet.json, kept here too so
 * showing one pet reads one pet.json. Ids with "_" can't clash with imported pets (see importedPetId).
 */
export const BUILTIN_PETS: { id: string; dir: string; style: PetStyle }[] = [
  { id: 'pip', dir: 'pip', style: 'cozy' },
  { id: 'pop_miso', dir: 'miso', style: 'cozy' },
  { id: 'pop_ollie', dir: 'ollie', style: 'cozy' },
  { id: 'pop_boba', dir: 'boba', style: 'cozy' },
  { id: 'pop_kero', dir: 'kero', style: 'cozy' },
  { id: 'pop_bitty', dir: 'bitty', style: 'pixel' },
  { id: 'pop_byte', dir: 'byte', style: 'pixel' },
  { id: 'pop_nori', dir: 'nori', style: 'pixel' },
  { id: 'pop_kuma', dir: 'kuma', style: 'studio' },
  { id: 'pop_axo', dir: 'axo', style: 'studio' },
];

async function builtinPet({ dir, style }: (typeof BUILTIN_PETS)[number]): Promise<StoredPet> {
  const res = await fetch(chrome.runtime.getURL(`pets/${dir}/pet.json`));
  const manifest = (await res.json()) as PetManifest;
  return { manifest, sheetUrl: chrome.runtime.getURL(`pets/${dir}/${manifest.sheet}`), builtin: true, style };
}

function getBuiltinPets(): Promise<StoredPet[]> {
  return Promise.all(BUILTIN_PETS.map(builtinPet));
}

// Imported pets: a small index of their pet.json under "petIndex", and each picture under its own
// key, "pet:<id>". Showing the selected pet (on every pop-up) then reads one picture, not all of them.
// Versions before 0.3.0 kept every pet in one "customPets" list; it is moved over on first use.
//
// Every step that saves or moves a picture is ONE storage write. The browser saves a write whole or
// not at all, so a full storage or a browser closing halfway can't leave a pet half-moved, or in
// neither place. And only one pop_OUT page at a time changes these lists (see oneAtATime).
const INDEX = 'petIndex';
const OLD_LIST = 'customPets';
const sheetKey = (id: string) => `pet:${id}`;

/**
 * Runs `job` while no other pop_OUT page (the background, the popup, Settings) changes the pet
 * lists. Changing one means reading it, then writing it back changed. On the first pop-up after an
 * update, the background and the popup can both start moving the old list; a page that read before
 * the other wrote would then write back a list without the other's change, and a pet could end up
 * in no list at all (the same goes for a pet imported at that moment). The browser's Web Locks
 * give the lock to one page at a time, and free it when that page closes, so the pages take turns.
 * Every browser pop_OUT supports has them (Chrome 69, Firefox 96, Safari 15.4); without them the
 * job just runs, as before.
 *
 * A job must not call oneAtATime itself: it would wait for its own lock forever.
 */
async function oneAtATime<T>(job: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  return locks ? await locks.request('pop_OUT pet lists', job) : job();
}

/**
 * Move pets saved by older versions to one key each, one pet per write. Only inside oneAtATime.
 * Each write adds the picture under its own key AND takes it out of the old list, so it needs almost
 * no free space (adding the copy first needed room for the picture twice). Returns the pets still
 * waiting in the old list: none, unless storage refused a write. They are shown from there and
 * moved on a later try.
 */
async function moveOldList(): Promise<StoredPet[]> {
  const { [OLD_LIST]: saved } = await chrome.storage.local.get(OLD_LIST);
  let old = Array.isArray(saved) ? (saved as StoredPet[]) : [];
  try {
    while (old.length) {
      const [pet, ...rest] = old;
      const key = sheetKey(pet.manifest.id);
      // The index as it is now (each step adds to it), and whether this pet has its own key yet.
      const got = await chrome.storage.local.get([INDEX, key]);
      const index = (got[INDEX] as PetManifest[] | undefined) ?? [];
      // Already under its own key: moved before, or imported again since, which makes that copy
      // the newer one (an import with the same name always replaced the old pet). Keep it.
      const moved = typeof got[key] === 'string' && index.some((m) => m.id === pet.manifest.id);
      const write: Record<string, unknown> = { [OLD_LIST]: rest };
      if (!moved) Object.assign(write, { [key]: pet.sheetUrl, [INDEX]: [...index.filter((m) => m.id !== pet.manifest.id), pet.manifest] });
      await chrome.storage.local.set(write);
      old = rest;
    }
  } catch {
    // Storage refused a write (no room, or the browser is closing). That write changed nothing,
    // so every pet is still in exactly one place; the next pop-up or page tries again.
  }
  // The emptied list is left in place (a few bytes) rather than removed. A removal deletes whatever
  // list is stored at that moment without looking at it: if another page had just written its
  // list back, the pets in it would end up in no list at all. An empty list is read and left alone.
  return old;
}

/** The imported pets' index, and the pets that couldn't move out of the old list yet. */
async function readIndex(): Promise<{ index: PetManifest[]; waiting: StoredPet[] }> {
  // Nearly always there is nothing to move: one read, without waiting for the other pages.
  const got = await chrome.storage.local.get([INDEX, OLD_LIST]);
  const old = got[OLD_LIST];
  if (!Array.isArray(old) || !old.length) return { index: (got[INDEX] as PetManifest[] | undefined) ?? [], waiting: [] };
  return oneAtATime(readIndexAlone);
}

/** readIndex for a job already inside oneAtATime: moves the old list over first. */
async function readIndexAlone(): Promise<{ index: PetManifest[]; waiting: StoredPet[] }> {
  const waiting = await moveOldList().catch(() => []);
  const { [INDEX]: index } = await chrome.storage.local.get(INDEX);
  return { index: (index as PetManifest[] | undefined) ?? [], waiting };
}

/** Every pet, pictures included. Only Settings needs this. */
export async function getPets(): Promise<StoredPet[]> {
  const builtin = await getBuiltinPets();
  const { index, waiting } = await readIndex();
  const keys = index.map((m) => sheetKey(m.id));
  const got = await chrome.storage.local.get(keys);
  const custom: StoredPet[] = index
    .filter((m) => typeof got[sheetKey(m.id)] === 'string')
    .map((m) => ({ manifest: m, sheetUrl: got[sheetKey(m.id)] as string, builtin: false }));
  const notMoved = waiting.filter((p) => !custom.some((c) => c.manifest.id === p.manifest.id));
  return [...builtin, ...custom, ...notMoved];
}

/** The pet to show, reading only its own pet.json or picture. Falls back to Pip if it's gone. */
export async function getPet(id: string): Promise<StoredPet> {
  const def = BUILTIN_PETS.find((p) => p.id === id);
  if (def) return builtinPet(def);
  const { index, waiting } = await readIndex();
  const manifest = index.find((m) => m.id === id);
  if (manifest) {
    const key = sheetKey(id);
    const { [key]: sheetUrl } = await chrome.storage.local.get(key);
    if (typeof sheetUrl === 'string') return { manifest, sheetUrl, builtin: false };
  }
  // Not moved yet (see moveOldList): show it from the old list, like Settings does.
  const old = waiting.find((p) => p.manifest.id === id);
  if (old) return { manifest: old.manifest, sheetUrl: old.sheetUrl, builtin: false };
  return builtinPet(BUILTIN_PETS[0]);
}

export async function addCustomPet(pet: StoredPet): Promise<void> {
  const builtinIds = BUILTIN_PETS.map((p) => p.id);
  await oneAtATime(async () => {
    const { index, waiting } = await readIndexAlone();
    // Chosen here, alone: another import may have taken the id a moment ago.
    const saved = [...index, ...waiting.map((p) => p.manifest)];
    const manifest = { ...pet.manifest, id: importedPetId(pet.manifest, saved, builtinIds) };
    // Picture and index in one write: if storage is full it throws and nothing has changed, not
    // even a stray picture that no list shows but that still takes up room.
    await chrome.storage.local.set({
      [sheetKey(manifest.id)]: pet.sheetUrl,
      [INDEX]: [...index.filter((m) => m.id !== manifest.id), manifest],
    });
  });
}

export async function removeCustomPet(id: string): Promise<void> {
  await oneAtATime(async () => {
    const { index, waiting } = await readIndexAlone();
    // Out of the lists first (a pet that couldn't move out of the old list yet goes from there
    // too), then its picture: a list never names a picture that is gone.
    await chrome.storage.local.set({
      [INDEX]: index.filter((m) => m.id !== id),
      ...(waiting.some((p) => p.manifest.id === id) && { [OLD_LIST]: waiting.filter((p) => p.manifest.id !== id) }),
    });
    await chrome.storage.local.remove(sheetKey(id));
  });
}
