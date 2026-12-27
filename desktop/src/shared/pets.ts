// The pets people import: one picture with a row for each of five moods, and an optional pet.json.
// The app's own pets are in pets/atlas and need none of this (see pets/player.ts).
import type { Clip, Pet } from '../../../pets/player.ts';
import { t } from './i18n.ts';
import type { Lang, Mood, PersistedState, PetManifest, StoredPet } from './types';

export const MOODS: Mood[] = ['idle', 'happy', 'alert', 'annoyed', 'celebrate'];
export const FRAME = 256;
export const FRAMES = 4;
export const MAX_FPS = 12;

/** Our first ten pets had these ids; people who chose one keep it, in its new drawing. */
const OLD_IDS: Record<string, string> = {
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

/** The pet of somebody who has not chosen one. It is not the first of the shelf. */
export const FIRST_PET = 'mofle';

/** Ids an imported pet may not have: ours, old and new (reservePetIds adds those of pets.json). */
const ours = new Set(['pip', ...Object.keys(OLD_IDS), ...Object.values(OLD_IDS)]);

export function reservePetIds(ids: string[]): void {
  for (const id of ids) ours.add(id);
}

export function safeFps(fps: unknown): number {
  const n = Number(fps);
  if (!Number.isFinite(n) || n <= 0) return 6;
  return Math.min(MAX_FPS, Math.max(1, n));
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

/** The a-z and 0-9 of a name, joined with "-". Empty when it has none. */
function asciiSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * An id made from a name: "Café Mochi" → "cafe-mochi". A name with no a-z or 0-9 ("小狐", "قطة",
 * "🦊") gets a code instead: when they all became "pet", each import replaced the one before.
 */
export function slug(name: string): string {
  return asciiSlug(name) || `pet-${nameCode(name)}`;
}

const MAX_ID_LENGTH = 64;
/** Windows keeps these names for devices, so no file can ever be called after such an id. */
const DEVICE_NAME = /^(con|prn|aux|nul|com\d|lpt\d)$/;

/** `id` plus the code of `name`, cut to fit MAX_ID_LENGTH (a code has at most 7 characters). */
function withNameCode(id: string, name: string): string {
  return `${id.slice(0, MAX_ID_LENGTH - 8).replace(/-$/, '')}-${nameCode(name)}`;
}

/** A tidy id for an imported pet that is never a built-in pet's ("pip") or a Windows device name. */
export function safeCustomPetId(rawId: string): string {
  const full = slug(rawId);
  const base = full.length > MAX_ID_LENGTH ? withNameCode(full, full) : full;
  return ours.has(base) || DEVICE_NAME.test(base) ? `${base}-custom` : base;
}

/**
 * Older versions gave the id "pet" to every name without a-z or 0-9; there, only the name tells pets
 * apart. Any other name had its own id, so then "pet" is the pet's real id and stays.
 */
function idFromManifest(id: string, name: string): string {
  const safe = safeCustomPetId(id);
  return safe === 'pet' && !asciiSlug(name) ? slug(name) : safe;
}

/** `id` if it is free. If not, with a code made from the name, and then with a number too. */
function freeId(id: string, name: string, taken: Set<string>): string {
  if (!taken.has(id)) return id;
  const ownId = withNameCode(id, name);
  let free = ownId;
  for (let n = 2; taken.has(free); n++) free = `${ownId}-${n}`;
  return free;
}

/**
 * The id to save an imported pet under, given the pets already saved. The same pet again (same id
 * and name) keeps the id it has, even one from an older version, so it is updated in place. When
 * a different pet has the id ("Café" after "Cafe"), a code is added, so nobody's pet is replaced.
 * Call it right before saving: another import may have finished in the meantime.
 */
export function importedPetId(manifest: PetManifest, saved: StoredPet[]): string {
  const { id } = manifest;
  const name = plainName(manifest.name);
  const ownId = withNameCode(id, name);
  const again = saved.find(
    ({ manifest: m }) =>
      plainName(m.name) === name && (idFromManifest(m.id, m.name) === id || m.id.startsWith(ownId)),
  );
  return again ? again.manifest.id : freeId(id, name, new Set(saved.map((p) => p.manifest.id)));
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

/**
 * Saved pets, each with an id of its own. The first pet with an id keeps it (it is the one shown
 * under it), and a different one gets another. Only a copy, the same in everything, is left out.
 */
export function withOwnIds(pets: StoredPet[]): StoredPet[] {
  const taken = new Set(pets.map((p) => p.manifest.id));
  return pets.flatMap((p, i) => {
    const { id, name } = p.manifest;
    const before = pets.slice(0, i).filter((q) => q.manifest.id === id);
    if (!before.length) return p;
    if (before.some((q) => JSON.stringify(q) === JSON.stringify(p))) return [];
    const free = freeId(id, name, taken);
    taken.add(free);
    return { ...p, manifest: { ...p.manifest, id: free } };
  });
}

/** A pet import problem; the app shows it in the user's language (see importErrorText). */
export class PetImportError extends Error {
  readonly code: 'badManifest' | 'badSize' | 'unreadable';
  readonly params: Record<string, number>;

  constructor(code: PetImportError['code'], params: Record<string, number> = {}) {
    super(code);
    this.name = 'PetImportError';
    this.code = code;
    this.params = params;
  }
}

/** What to tell the user when an import fails, in their language. */
export function importErrorText(lang: Lang, err: unknown): string {
  if (err instanceof PetImportError) {
    const key =
      err.code === 'badManifest' ? 'importBadManifest' : err.code === 'badSize' ? 'importBadSize' : 'importUnreadable';
    return t(lang, key, err.params);
  }
  // pet.json that isn't JSON at all.
  if (err instanceof SyntaxError) return t(lang, 'importBadManifest');
  return err instanceof Error ? err.message : String(err);
}

export function manifestFor(name: string): PetManifest {
  return {
    format: 1,
    id: safeCustomPetId(name),
    name: name.trim() || 'My Pet',
    sheet: 'sprites.png',
    frameWidth: FRAME,
    frameHeight: FRAME,
    frames: FRAMES,
    fps: 6,
    rows: { idle: 0, happy: 1, alert: 2, annoyed: 3, celebrate: 4 },
  };
}

/** Drawings per row a new pet may have. */
const MAX_FRAMES = 24;

export function validateManifest(raw: unknown, maxFrames = MAX_FRAMES): PetManifest {
  const m = raw as PetManifest;
  const ok =
    m &&
    typeof m.id === 'string' &&
    typeof m.name === 'string' &&
    m.frameWidth > 0 &&
    m.frameHeight > 0 &&
    Number.isInteger(m.frames) &&
    m.frames > 0 &&
    m.frames <= maxFrames &&
    m.fps > 0 &&
    m.rows &&
    MOODS.every((mood) => Number.isInteger(m.rows[mood]) && m.rows[mood] >= 0);
  if (!ok) {
    throw new PetImportError('badManifest');
  }
  return {
    ...m,
    format: 1,
    id: idFromManifest(m.id, m.name),
    fps: safeFps(m.fps),
  };
}

export function buildPrompt(name: string, description: string): string {
  const w = FRAME * FRAMES;
  const h = FRAME * MOODS.length;
  return `Create a 2D sprite sheet of a single character for a small desktop pet app.

CHARACTER: "${name}" — ${description.trim() || 'a cute small mascot'}.

STRICT LAYOUT (very important, the app cuts the image automatically):
- One PNG image, exactly ${w} × ${h} pixels, fully TRANSPARENT background (no white, no checkerboard, no scenery).
- A grid of ${FRAMES} columns × ${MOODS.length} rows. Every cell is exactly ${FRAME} × ${FRAME} px.
- No borders, lines, labels, numbers or text anywhere in the image.
- Same character, same size, same colours and same art style in every cell.
- Keep the character centred in each cell, feet near the bottom, with ~16 px of empty margin on every side. Nothing may cross into a neighbouring cell.
- Each row is a short looping animation: the ${FRAMES} cells from left to right are consecutive frames, so changes between frames must be small and smooth.

ROWS (top to bottom):
1. IDLE — calm, gentle breathing / blinking.
2. HAPPY — smiling, small bounce.
3. ALERT — surprised, eyes wide, one hand raised like "hey!".
4. ANNOYED — frowning, arms crossed or tapping foot, a little impatient (cute, never aggressive).
5. CELEBRATE — jumping with joy, arms up, maybe small sparkles close to the body.

STYLE: clean flat 2D cartoon, bold readable silhouette, works at small size (96 px), soft outline.

If you can output files, also give me this file named pet.json next to the image (named sprites.png):
${JSON.stringify(manifestFor(name), null, 2)}`;
}

export async function normalizeSheet(file: Blob, manifest: PetManifest): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new PetImportError('unreadable');
  });
  try {
    const rows = Math.max(...Object.values(manifest.rows)) + 1;
    const wantW = manifest.frameWidth * manifest.frames;
    const wantH = manifest.frameHeight * rows;
    const ratio = bitmap.width / bitmap.height;
    const wantRatio = wantW / wantH;
    if (Math.abs(ratio - wantRatio) / wantRatio > 0.05) {
      throw new PetImportError('badSize', {
        w: bitmap.width,
        h: bitmap.height,
        ew: wantW,
        eh: wantH,
        cols: manifest.frames,
        rows,
      });
    }
    const canvas = document.createElement('canvas');
    canvas.width = wantW;
    canvas.height = wantH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new PetImportError('unreadable');
    ctx.drawImage(bitmap, 0, 0, wantW, wantH);
    const sheetUrl = canvas.toDataURL('image/png');
    // A canvas beyond the web view's size limit gives "data:," and no error: a blank pet.
    if (!sheetUrl.startsWith('data:image/')) throw new PetImportError('unreadable');
    return sheetUrl;
  } finally {
    bitmap.close();
  }
}

/** An imported pet in the shape the player knows. Its five moods stand in for our clips. */
export function petFromStored({ manifest: m, sheetUrl }: StoredPet): Pet {
  const ms = new Array<number>(m.frames).fill(Math.round(1000 / safeFps(m.fps)));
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

/**
 * Brings the pets of an older version up to date: the old ids of ours, and an imported pet whose
 * id one of our new pets has now ("luna") gets another one, so it is still there and still chosen.
 * Not with importedPetId: these are all different pets, even two with the same name.
 */
export function withCurrentPets(state: PersistedState, ourIds: string[]): PersistedState {
  reservePetIds(ourIds);
  let { petId } = state.settings;
  const taken = new Set(state.customPets.map((p) => p.manifest.id));
  const customPets = state.customPets.map((p) => {
    if (!ourIds.includes(p.manifest.id)) return p;
    const id = freeId(safeCustomPetId(p.manifest.id), p.manifest.name, taken);
    taken.add(id);
    if (petId === p.manifest.id) petId = id;
    return { ...p, manifest: { ...p.manifest, id } };
  });
  petId = OLD_IDS[petId] ?? petId;
  if (!ourIds.includes(petId) && !customPets.some((p) => p.manifest.id === petId)) petId = ourIds[0] ?? petId;
  return { ...state, customPets, settings: { ...state.settings, petId } };
}
