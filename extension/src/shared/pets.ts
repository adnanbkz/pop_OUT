// The pets people import: one picture with a row for each of five moods. pop_OUT's own pets are in
// pets/atlas and need none of this (see pets/player.ts).
import type { Clip, Pet } from '../../../pets/player.ts';
import type { Mood, PetManifest, StoredPet } from './types';

export const MOODS: Mood[] = ['idle', 'happy', 'alert', 'annoyed', 'celebrate'];
export const FRAME = 256;
export const FRAMES = 4;
/** Fastest animation we allow. A pet.json can ask for any fps; we never redraw faster than this. */
export const MAX_FPS = 12;

/** The pet of somebody who has not chosen one. */
export const FIRST_PET = 'mofle';

/** Up to version 0.3 our pets had these ids; people who chose one keep it, in its new drawing. */
export const OLD_IDS: Record<string, string> = {
  pop_miso: 'miso',
  pop_ollie: 'ollie',
  pop_boba: 'boba',
  pop_kero: 'kero',
  pop_bitty: 'bitty',
  pop_byte: 'byte',
  pop_nori: 'nori',
  pop_kuma: 'kuma',
  pop_axo: 'axo',
};

/** Clamp a pet's fps to 1..MAX_FPS so a bad pet.json can't make the pet redraw every millisecond. */
export function safeFps(fps: number): number {
  return Number.isFinite(fps) ? Math.min(MAX_FPS, Math.max(1, fps)) : 6;
}

/**
 * An id made from a name: "Café Mochi" → "cafe-mochi". Letters of every script are kept
 * ("小狐", "قطة"): with only a-z, every pet named in Chinese or Arabic got the id "pet", and
 * importing a second one replaced the first.
 */
export function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Latin accents: "é" → "e"
      .normalize('NFC')
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '') || 'pet'
  );
}

/** Id for an imported pet that can't be one of ours ("miso", or "pip" since version 0.1). */
export function customPetId(id: string, ourIds: string[]): string {
  return ourIds.includes(id) || Object.hasOwn(OLD_IDS, id) ? `${id}-custom` : id;
}

/** The same name typed on another system can store its accents differently; compare it in one form. */
function plainName(name: string): string {
  return name.trim().normalize('NFC');
}

/** A short code that is always the same for the same name (FNV-1a). It tells names apart; it hides nothing. */
function nameCode(name: string): string {
  const text = plainName(name);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(36);
}

/**
 * The id to save an imported pet under, given the pets already saved. The same pet again (same id
 * and name) keeps the id it has, so it is updated in place. When a different pet has the id ("Café"
 * after "Cafe", "🦊" after "🐼"), a code made from the name is added, so nobody's pet is replaced.
 */
export function importedPetId(manifest: PetManifest, saved: PetManifest[], ourIds: string[]): string {
  const id = customPetId(manifest.id, ourIds);
  const name = plainName(manifest.name);
  const again = saved.find((m) => plainName(m.name) === name && (m.id === id || m.id.startsWith(`${id}-${nameCode(name)}`)));
  return again?.id ?? freePetId(manifest, saved, ourIds);
}

/**
 * A name that nobody chose, taken from the file of the picture. The image AIs call every file the same, and
 * a pet with the name of another takes its place: here it gets a number, "sprites 2", and both stay.
 */
export function unusedName(name: string, saved: { name: string }[]): string {
  const taken = new Set(saved.map((pet) => plainName(pet.name)));
  let free = name;
  for (let n = 2; taken.has(plainName(free)); n++) free = `${name} ${n}`;
  return free;
}

/** An id that none of the saved pets has, for a pet that is not one of them, whatever its name is. */
export function freePetId(manifest: PetManifest, saved: PetManifest[], ourIds: string[]): string {
  const id = customPetId(manifest.id, ourIds);
  const ownId = `${id}-${nameCode(manifest.name)}`;
  const taken = new Set(saved.map((m) => m.id));
  if (!taken.has(id)) return id;
  let free = ownId;
  for (let n = 2; taken.has(free); n++) free = `${ownId}-${n}`;
  return free;
}

export function manifestFor(name: string): PetManifest {
  return {
    format: 1,
    id: slug(name),
    name,
    sheet: 'sprites.png',
    frameWidth: FRAME,
    frameHeight: FRAME,
    frames: FRAMES,
    fps: 6,
    rows: { idle: 0, happy: 1, alert: 2, annoyed: 3, celebrate: 4 },
  };
}

/** An imported pet in the shape the player knows. Its five moods stand in for our clips. */
export function petFromStored({ manifest: m, sheetUrl }: StoredPet): Pet {
  const ms = new Array<number>(Math.max(1, Math.floor(m.frames))).fill(Math.round(1000 / safeFps(m.fps)));
  const clips = Object.fromEntries(MOODS.map((mood) => [mood, { row: m.rows[mood], ms, loop: true } satisfies Clip]));
  const rows = Math.max(...Object.values(m.rows)) + 1;
  return {
    id: m.id,
    name: m.name,
    builtin: false,
    sheet: { url: sheetUrl, columns: m.frames, rows, pixelated: m.pixelated === true },
    clips,
  };
}
