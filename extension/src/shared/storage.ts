// Thin wrapper around chrome.storage.local (on-device only, never synced).
import { detectLang, isLang } from './i18n';
import { customPetId } from './pets';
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
 * showing one pet reads one pet.json. Ids with "_" can't clash with imported pets (see customPetId).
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
// Versions up to 0.3.0 kept every pet in one "customPets" list; it is moved over on first use.
const INDEX = 'petIndex';
const OLD_LIST = 'customPets';
const sheetKey = (id: string) => `pet:${id}`;

/** Move pets saved by older versions to one key each, one pet at a time so storage never holds two full copies. */
async function moveOldList(): Promise<void> {
  const got = await chrome.storage.local.get([OLD_LIST, INDEX]);
  let old = (got[OLD_LIST] as StoredPet[] | undefined) ?? null;
  if (!old) return;
  let index = (got[INDEX] as PetManifest[] | undefined) ?? [];
  while (old.length) {
    const [pet, ...rest] = old;
    index = [...index.filter((m) => m.id !== pet.manifest.id), pet.manifest];
    await chrome.storage.local.set({ [sheetKey(pet.manifest.id)]: pet.sheetUrl, [INDEX]: index });
    old = rest;
    if (old.length) await chrome.storage.local.set({ [OLD_LIST]: old });
    else await chrome.storage.local.remove(OLD_LIST);
  }
}

async function readIndex(): Promise<PetManifest[]> {
  // If storage is too full to move them, the old list stays and is read as before (see getPets).
  await moveOldList().catch(() => undefined);
  const { [INDEX]: index } = await chrome.storage.local.get(INDEX);
  return (index as PetManifest[] | undefined) ?? [];
}

/** Every pet, pictures included. Only Settings needs this. */
export async function getPets(): Promise<StoredPet[]> {
  const builtin = await getBuiltinPets();
  const index = await readIndex();
  const keys = index.map((m) => sheetKey(m.id));
  const got = await chrome.storage.local.get([...keys, OLD_LIST]);
  const custom: StoredPet[] = index
    .filter((m) => typeof got[sheetKey(m.id)] === 'string')
    .map((m) => ({ manifest: m, sheetUrl: got[sheetKey(m.id)] as string, builtin: false }));
  const leftovers = ((got[OLD_LIST] as StoredPet[] | undefined) ?? []).filter((p) => !index.some((m) => m.id === p.manifest.id));
  return [...builtin, ...custom, ...leftovers];
}

/** The pet to show, reading only its own pet.json or picture. Falls back to Pip if it's gone. */
export async function getPet(id: string): Promise<StoredPet> {
  const def = BUILTIN_PETS.find((p) => p.id === id);
  if (def) return builtinPet(def);
  const manifest = (await readIndex()).find((m) => m.id === id);
  if (manifest) {
    const key = sheetKey(id);
    const { [key]: sheetUrl } = await chrome.storage.local.get(key);
    if (typeof sheetUrl === 'string') return { manifest, sheetUrl, builtin: false };
  }
  return builtinPet(BUILTIN_PETS[0]);
}

export async function addCustomPet(pet: StoredPet): Promise<void> {
  const builtinIds = BUILTIN_PETS.map((p) => p.id);
  const manifest = { ...pet.manifest, id: customPetId(pet.manifest.id, builtinIds) };
  const index = await readIndex();
  // The picture first: if storage is full this throws and nothing else has changed.
  await chrome.storage.local.set({ [sheetKey(manifest.id)]: pet.sheetUrl });
  await chrome.storage.local.set({ [INDEX]: [...index.filter((m) => m.id !== manifest.id), manifest] });
}

export async function removeCustomPet(id: string): Promise<void> {
  const index = await readIndex();
  await chrome.storage.local.set({ [INDEX]: index.filter((m) => m.id !== id) });
  await chrome.storage.local.remove(sheetKey(id));
  // A pet still in the old list (storage was too full to move it) is removed from there too.
  const { [OLD_LIST]: old } = await chrome.storage.local.get(OLD_LIST);
  if (Array.isArray(old)) await chrome.storage.local.set({ [OLD_LIST]: (old as StoredPet[]).filter((p) => p.manifest.id !== id) });
}
