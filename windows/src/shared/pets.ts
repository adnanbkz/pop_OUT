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

export function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'pet'
  );
}

/** Ensure custom pet IDs never collide with built-in IDs ("pip", "pop_miso", "pop_ollie"). */
export function safeCustomPetId(rawId: string): string {
  const base = slug(rawId);
  if (BUILTIN_PET_IDS.includes(base)) return `${base}-custom`;
  return base;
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
    id: safeCustomPetId(m.id),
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
    return canvas.toDataURL('image/png');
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
