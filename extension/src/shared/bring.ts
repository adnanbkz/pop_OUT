// "Bring yours": the request for an image AI, and what is checked before a picture becomes a pet.
import { t, tf, type Key } from './i18n';
import { FRAME, FRAMES, manifestFor, MOODS, safeFps, slug } from './pets';
import type { Lang, PetManifest, StoredPet } from './types';

/** The exact prompt users paste into any image AI. Always in English: image models follow it best. */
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

/** A problem with an imported pet, explained by a text key so it is shown in the user's language. */
export class PetImportError extends Error {
  readonly key: Key;
  readonly vars: Record<string, string | number>;
  constructor(key: Key, vars: Record<string, string | number> = {}) {
    super(key);
    this.key = key;
    this.vars = vars;
  }
}

/** What to tell the user when an import fails: always in their language, never a raw browser error. */
export function importErrorText(e: unknown, lang: Lang): string {
  if (e instanceof PetImportError) return tf(lang, e.key, e.vars);
  if (e instanceof SyntaxError) return t(lang, 'importBadManifest'); // pet.json isn't valid JSON
  const detail = e instanceof Error ? e.message : String(e);
  // Chrome: "Resource::kQuotaBytes quota exceeded"; Firefox: "QuotaExceededError".
  if (/quota/i.test(detail) || (e instanceof Error && e.name === 'QuotaExceededError')) return t(lang, 'storageFull');
  // Anything else is unexpected: keep the detail, it helps a bug report.
  return `${t(lang, 'importFailed')} (${detail})`;
}

/** Drawings per row, and rows, a new pet may have. Pets saved before this limit keep theirs (clean.ts). */
export const MAX_GRID = 24;

const isSize = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n > 0;
const isRow = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < MAX_GRID;

/** pet.json comes from anywhere: every number in it is checked before it cuts or draws a picture. */
export function validateManifest(raw: unknown): PetManifest {
  const m = raw as PetManifest;
  const ok =
    m &&
    typeof m.id === 'string' &&
    typeof m.name === 'string' &&
    isSize(m.frameWidth) &&
    isSize(m.frameHeight) &&
    Number.isInteger(m.frames) &&
    m.frames > 0 &&
    m.frames <= MAX_GRID &&
    m.fps > 0 &&
    m.rows &&
    typeof m.rows === 'object' &&
    MOODS.every((mood) => isRow(m.rows[mood])) &&
    // Rows we don't know are part of the picture's height, so they must make sense too.
    Object.values(m.rows).every(isRow);
  if (!ok) throw new PetImportError('importBadManifest');
  // pixelated only ever means true: any other value is dropped (undefined isn't stored).
  return { ...m, format: 1, id: slug(m.id), fps: safeFps(m.fps), pixelated: m.pixelated === true || undefined };
}

/** Imported pets are stored with cells this size: they are drawn at up to 192 px. */
export const STORED_FRAME = 192;
/** The largest picture stored for one pet, as a data: URL. All of pop_OUT's storage is about 10 MB. */
export const MAX_SHEET_CHARS = 1_500_000;

/**
 * Load an image file, check it fits the grid, and shrink it for storage: cells of at most
 * STORED_FRAME px, saved as WebP (a browser that can't write WebP gives PNG). A 1024×1280
 * PNG of about 1 MB becomes a few hundred KB; pixel art, kept lossless, far less.
 */
export async function normalizeSheet(file: Blob, manifest: PetManifest): Promise<StoredPet> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new PetImportError('importUnreadable');
  });
  let canvas: OffscreenCanvas;
  // Rescale to an exact grid so frames line up, never larger than it is drawn.
  const scale = Math.min(1, STORED_FRAME / Math.max(manifest.frameWidth, manifest.frameHeight));
  const frameWidth = Math.max(1, Math.round(manifest.frameWidth * scale));
  const frameHeight = Math.max(1, Math.round(manifest.frameHeight * scale));
  try {
    const rows = Math.max(...Object.values(manifest.rows)) + 1;
    const ew = manifest.frameWidth * manifest.frames;
    const eh = manifest.frameHeight * rows;
    const wanted = ew / eh;
    if (Math.abs(bitmap.width / bitmap.height - wanted) / wanted > 0.05) {
      throw new PetImportError('importBadSize', { w: bitmap.width, h: bitmap.height, ew, eh, cols: manifest.frames, rows });
    }
    canvas = new OffscreenCanvas(frameWidth * manifest.frames, frameHeight * rows);
    const ctx = canvas.getContext('2d')!;
    // Pixel art is shrunk with hard edges, like it's drawn; anything else smoothly.
    ctx.imageSmoothingEnabled = !manifest.pixelated;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  } finally {
    // The decoded picture can take tens of MB: let it go now, also when the size was wrong.
    bitmap.close();
  }
  // Pixel art is saved lossless (Chrome writes lossless WebP at quality 1): lossy compression
  // smears its hard edges and, on flat colours like these, even makes the file bigger.
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality: manifest.pixelated ? 1 : 0.9 });
  const sheetUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  if (sheetUrl.length > MAX_SHEET_CHARS) throw new PetImportError('sheetTooBig');
  return { manifest: { ...manifest, frameWidth, frameHeight }, sheetUrl };
}
