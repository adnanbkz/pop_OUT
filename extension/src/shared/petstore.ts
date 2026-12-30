// Where the pets come from: ours, inside the extension, and the ones people import, in storage.
//
// Imported pets: a small index of their pet.json under "petIndex", and each picture under its own
// key, "pet:<id>". Showing the selected pet (on every pop-up) then reads one picture, not all of them.
// Versions before 0.3.0 kept every pet in one "customPets" list; it is moved over on first use.
//
// Every step that saves or moves a picture is ONE storage write. The browser saves a write whole or
// not at all, so a full storage or a browser closing halfway can't leave a pet half-moved, or in
// neither place. And only one pop_OUT page at a time changes these lists (see oneAtATime).
import { Closet } from '../../../pets/closet.ts';
import { grownOf, inForm } from '../../../pets/growth.ts';
import { petsFromBook, type Pet, type PetBook } from '../../../pets/player.ts';
import { outfitOf } from '../../../pets/purse.ts';
import { cleanManifest } from './clean';
import { ownFile, ownJson } from './files';
import { FIRST_PET, freePetId, importedPetId, petFromStored } from './pets';
import { getGrowth, getPurse } from './storage';
import type { PetManifest, StoredPet } from './types';

const INDEX = 'petIndex';
const OLD_LIST = 'customPets';
/** Where a pet's picture is. */
const keyOf = (m: Pick<PetManifest, 'id' | 'savedAs'>) => `pet:${m.savedAs ?? m.id}`;
const listOf = (saved: unknown): PetManifest[] => (Array.isArray(saved) ? saved.filter((m) => typeof m?.id === 'string') : []);

let ours: Promise<Pet[]> | undefined;

/** The pets that ship inside the extension, read once. The addresses of their pictures start with "/art". */
export function ourPets(): Promise<Pet[]> {
  ours ??= ownJson<PetBook>('art/pets.json').then((book) => petsFromBook(book, '/art'));
  // Not kept if it failed, so the next one tries again.
  ours.catch(() => (ours = undefined));
  return ours;
}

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
      const key = keyOf(pet.manifest);
      // The index as it is now (each step adds to it), and whether this pet has its own key yet.
      const got = await chrome.storage.local.get([INDEX, key]);
      const index = listOf(got[INDEX]);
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
  if (!Array.isArray(old) || !old.length) return { index: listOf(got[INDEX]), waiting: [] };
  return oneAtATime(readIndexAlone);
}

/** readIndex for a job already inside oneAtATime: moves the old list over first. */
async function readIndexAlone(): Promise<{ index: PetManifest[]; waiting: StoredPet[] }> {
  const waiting = await moveOldList().catch(() => []);
  const { [INDEX]: index } = await chrome.storage.local.get(INDEX);
  return { index: listOf(index), waiting };
}

/** A saved pet as the player knows it, or null when nothing in it can be drawn. */
function drawable(raw: unknown, sheetUrl: unknown): Pet | null {
  const manifest = cleanManifest(raw);
  return manifest && typeof sheetUrl === 'string' ? petFromStored({ manifest, sheetUrl }) : null;
}

/** The imported pets, pictures included. Only Settings needs them all. */
export async function customPets(): Promise<Pet[]> {
  const { index, waiting } = await readIndex();
  const got = await chrome.storage.local.get(index.map(keyOf));
  const pets = index.map((m) => drawable(m, got[keyOf(m)])).filter((p) => p !== null);
  const notMoved = waiting.map((p) => drawable(p.manifest, p.sheetUrl)).filter((p) => p !== null);
  return [...pets, ...notMoved.filter((p) => !pets.some((c) => c.id === p.id))];
}

/** Where the clothes are put on. The addresses of the pictures start with "/". */
export const closet = new Closet(
  () => ownJson('art/heads.json'),
  async (url) => (await ownFile(url.slice(1))).blob(),
);

/** Whether a pet with this id exists right now (ours, or an imported one). Reads no pictures. */
export async function hasPet(id: string): Promise<boolean> {
  if ((await ourPets()).some((p) => p.id === id)) return true;
  const { index, waiting } = await readIndex();
  return index.some((m) => m.id === id) || waiting.some((p) => p.manifest.id === id);
}

async function dress(pet: Pet): Promise<Pet> {
  const [growth, purse] = await Promise.all([getGrowth(), getPurse()]);
  return closet.of(inForm(pet, grownOf(growth, pet.id).form), outfitOf(purse, pet.id));
}

/** The pet to show, in the form it has reached and with its clothes on, reading only its own picture. Falls back to the first of ours if it's gone. */
export async function getPet(id: string): Promise<Pet> {
  const all = await ourPets();
  const own = all.find((p) => p.id === id);
  if (own) return dress(own);
  const { index, waiting } = await readIndex();
  const manifest = index.find((m) => m.id === id);
  const key = keyOf(manifest ?? { id });
  const saved = manifest && drawable(manifest, (await chrome.storage.local.get(key))[key]);
  // Not moved yet (see moveOldList): show it from the old list, like Settings does.
  const old = waiting.find((p) => p.manifest.id === id);
  const custom = saved || (old && drawable(old.manifest, old.sheetUrl));
  if (custom) return custom;
  return dress(all.find((p) => p.id === FIRST_PET) ?? all[0]);
}

/** Saves an imported pet and says which id it got. */
export async function addCustomPet(pet: StoredPet): Promise<string> {
  const ourIds = (await ourPets()).map((p) => p.id);
  return oneAtATime(async () => {
    const { index, waiting } = await readIndexAlone();
    // Chosen here, alone: another import may have taken the id a moment ago.
    const saved = [...index, ...waiting.map((p) => p.manifest)];
    const manifest = { ...pet.manifest, id: importedPetId(pet.manifest, saved, ourIds), savedAs: undefined };
    const before = index.find((m) => m.id === manifest.id);
    // Picture and index in one write: if storage is full it throws and nothing has changed, not
    // even a stray picture that no list shows but that still takes up room.
    await chrome.storage.local.set({
      [keyOf(manifest)]: pet.sheetUrl,
      [INDEX]: [...index.filter((m) => m !== before), manifest],
    });
    if (before && keyOf(before) !== keyOf(manifest)) await chrome.storage.local.remove(keyOf(before));
    return manifest.id;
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
    await chrome.storage.local.remove(index.filter((m) => m.id === id).map(keyOf));
  });
}

/**
 * After an update some of our new pets may have the id of an imported one ("luna"). The imported one
 * gets another id, so it is still there and, if it was the chosen one, still chosen. Its picture
 * stays where it is (see savedAs): copying it could need more room than there is. `petId` is the one
 * in settings exactly as it was saved. Returns the id to choose now, when it changed.
 */
export async function renameClashingPets(petId: unknown): Promise<string | undefined> {
  const ourIds = (await ourPets()).map((p) => p.id);
  return oneAtATime(async () => {
    const { index, waiting } = await readIndexAlone();
    let all = [...index, ...waiting.map((p) => p.manifest)];
    let chosen: string | undefined;
    const rename = (old: PetManifest, savedAs?: string): PetManifest => {
      if (!ourIds.includes(old.id)) return old;
      const others = all.filter((m) => m !== old);
      const now = { ...old, id: freePetId(old, others, ourIds), ...(savedAs && { savedAs }) };
      all = [...others, now];
      if (petId === old.id) chosen = now.id;
      return now;
    };
    const names = index.map((m) => rename(m, m.savedAs ?? m.id));
    const old = waiting.map((p) => ({ ...p, manifest: rename(p.manifest) }));
    if (names.some((m, i) => m !== index[i])) await chrome.storage.local.set({ [INDEX]: names });
    if (old.some((p, i) => p.manifest !== waiting[i].manifest)) await chrome.storage.local.set({ [OLD_LIST]: old });
    return chosen;
  });
}
