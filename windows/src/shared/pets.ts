// Pet format v1 helpers shared with pop_OUT browser extension.
// Includes MAX_FPS = 12 cap and built-in ID collision protection (pip, pop_miso, pop_ollie).
import { t } from './i18n.ts';
import type { Lang, Mood, PetArtStyle, PetManifest, StoredPet } from './types';

export const MOODS: Mood[] = ['idle', 'happy', 'alert', 'annoyed', 'celebrate'];
export const FRAME = 256;
export const FRAMES = 4;
export const MAX_FPS = 12;

export const BUILTIN_PET_DEFS: Array<{
  id: string;
  folder: string;
  name: string;
  style: Exclude<PetArtStyle, 'custom'>;
  pixelated?: boolean;
}> = [
  // Cozy Vector
  { id: 'pip', folder: 'pip', name: 'Pip', style: 'cozy' },
  { id: 'pop_miso', folder: 'miso', name: 'Miso', style: 'cozy' },
  { id: 'pop_ollie', folder: 'ollie', name: 'Ollie', style: 'cozy' },
  { id: 'pop_boba', folder: 'boba', name: 'Boba', style: 'cozy' },
  { id: 'pop_kero', folder: 'kero', name: 'Kero', style: 'cozy' },
  // Pixel 16-bit
  { id: 'pop_bitty', folder: 'bitty', name: 'Bitty', style: 'pixel', pixelated: true },
  { id: 'pop_byte', folder: 'byte', name: 'Byte', style: 'pixel', pixelated: true },
  { id: 'pop_nori', folder: 'nori', name: 'Nori', style: 'pixel', pixelated: true },
  // Studio 2D Illustration
  { id: 'pop_kuma', folder: 'kuma', name: 'Kuma', style: 'studio' },
  { id: 'pop_axo', folder: 'axo', name: 'Axo', style: 'studio' },
];

export const BUILTIN_PET_IDS = BUILTIN_PET_DEFS.map((d) => d.id);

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
  return BUILTIN_PET_IDS.includes(base) || DEVICE_NAME.test(base) ? `${base}-custom` : base;
}

/**
 * Older versions gave the id "pet" to every name without a-z or 0-9; there, only the name tells pets
 * apart. Any other name had its own id, so then "pet" is the pet's real id and stays.
 */
function idFromManifest(id: string, name: string): string {
  const safe = safeCustomPetId(id);
  return safe === 'pet' && !asciiSlug(name) ? slug(name) : safe;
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
  if (again) return again.manifest.id;

  const taken = new Set(saved.map((p) => p.manifest.id));
  if (!taken.has(id)) return id;
  let free = ownId;
  for (let n = 2; taken.has(free); n++) free = `${ownId}-${n}`;
  return free;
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

export function validateManifest(raw: unknown): PetManifest {
  const m = raw as PetManifest;
  const ok =
    m &&
    typeof m.id === 'string' &&
    typeof m.name === 'string' &&
    m.frameWidth > 0 &&
    m.frameHeight > 0 &&
    m.frames > 0 &&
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

/** Pure CSS sprite animation style (capped at MAX_FPS = 12). Zero JS per frame. */
export function spriteStyle(m: PetManifest, sheetUrl: string, mood: Mood, size: number): string {
  const row = m.rows[mood] ?? 0;
  const rows = Math.max(...Object.values(m.rows)) + 1;
  const fps = safeFps(m.fps);
  const dur = Number((m.frames / fps).toFixed(3));
  const rules = [
    `width:${size}px`,
    `height:${size}px`,
    `background-image:url("${sheetUrl}")`,
    `background-size:${size * m.frames}px ${size * rows}px`,
    `background-repeat:no-repeat`,
    `background-position:0 ${-row * size}px`,
    `--pop-w:${-size * m.frames}px`,
    `animation:pop-sprite ${dur}s steps(${m.frames}) infinite`,
  ];
  if (m.pixelated) rules.push('image-rendering:pixelated');
  return rules.join(';');
}

export const spriteKeyframes = `@keyframes pop-sprite{from{background-position-x:0}to{background-position-x:var(--pop-w)}}
@media (prefers-reduced-motion: reduce){.pet-sprite{animation:none!important}}`;

export async function loadBuiltinPets(): Promise<StoredPet[]> {
  return Promise.all(
    BUILTIN_PET_DEFS.map(async (def) => {
      try {
        const res = await fetch(`pets/${def.folder}/pet.json`);
        const manifest = (await res.json()) as PetManifest;
        return {
          manifest: {
            ...manifest,
            id: def.id,
            fps: safeFps(manifest.fps),
            pixelated: def.pixelated ?? manifest.pixelated,
          },
          sheetUrl: `pets/${def.folder}/${manifest.sheet}`,
          builtin: true,
          style: def.style,
        };
      } catch {
        return {
          manifest: {
            format: 1,
            id: def.id,
            name: def.name,
            sheet: 'sprites.png',
            frameWidth: FRAME,
            frameHeight: FRAME,
            frames: FRAMES,
            fps: 6,
            pixelated: def.pixelated,
            rows: { idle: 0, happy: 1, alert: 2, annoyed: 3, celebrate: 4 },
          },
          sheetUrl: `pets/${def.folder}/sprites.png`,
          builtin: true,
          style: def.style,
        };
      }
    }),
  );
}
