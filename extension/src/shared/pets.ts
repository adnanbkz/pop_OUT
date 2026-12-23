// Pet format helpers: the AI prompt, validation on import, and the CSS that
// animates a sprite sheet. Animation is pure CSS (steps()), so the browser
// does it on its own with zero JavaScript per frame.
import { t, tf, type Key } from './i18n';
import type { Lang, Mood, PetManifest } from './types';

export const MOODS: Mood[] = ['idle', 'happy', 'alert', 'annoyed', 'celebrate'];
export const FRAME = 256;
export const FRAMES = 4;
/** Fastest animation we allow. A pet.json can ask for any fps; we never redraw faster than this. */
export const MAX_FPS = 12;

/** Clamp a pet's fps to 1..MAX_FPS so a bad pet.json can't make the overlay redraw every millisecond. */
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

/**
 * Id for an imported pet that can't clash with a built-in one. Built-ins added after Pip use ids with
 * "_" (slug() never makes one), but Pip's id is plain "pip", so an import named "pip" gets "-custom".
 */
export function customPetId(id: string, builtinIds: string[]): string {
  return builtinIds.includes(id) ? `${id}-custom` : id;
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
export function importedPetId(manifest: PetManifest, saved: PetManifest[], builtinIds: string[]): string {
  const id = customPetId(manifest.id, builtinIds);
  const name = plainName(manifest.name);
  const ownId = `${id}-${nameCode(name)}`;
  const again = saved.find((m) => plainName(m.name) === name && (m.id === id || m.id.startsWith(ownId)));
  if (again) return again.id;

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

/** A problem with an imported pet, explained by a text key so Settings can show it in the user's language. */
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
  if (e instanceof SyntaxError) return t(lang, 'badPetJson'); // pet.json isn't valid JSON
  const detail = e instanceof Error ? e.message : String(e);
  // Chrome: "Resource::kQuotaBytes quota exceeded"; Firefox: "QuotaExceededError".
  if (/quota/i.test(detail) || (e instanceof Error && e.name === 'QuotaExceededError')) return t(lang, 'storageFull');
  // Anything else is unexpected: keep the detail, it helps a bug report.
  return `${t(lang, 'importFailed')} (${detail})`;
}

/** Imported pets are stored with cells this size: the bubble draws them at 96 px, sharp on 2× screens. */
export const STORED_FRAME = 192;
/** The largest picture stored for one pet, as a data: URL. All of pop_OUT's storage is about 10 MB. */
export const MAX_SHEET_CHARS = 1_500_000;

/**
 * Load an image file, check it fits the grid, and shrink it for storage: cells of at most
 * STORED_FRAME px, saved as WebP (a browser that can't write WebP gives PNG). A 1024×1280
 * PNG of about 1 MB becomes a few hundred KB; pixel art, kept lossless, far less.
 * Returns the picture and the manifest to store.
 */
export async function normalizeSheet(file: Blob, manifest: PetManifest): Promise<{ manifest: PetManifest; sheetUrl: string }> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new PetImportError('badImage');
  });
  const rows = Math.max(...Object.values(manifest.rows)) + 1;
  const wantW = manifest.frameWidth * manifest.frames;
  const wantH = manifest.frameHeight * rows;
  const ratio = bitmap.width / bitmap.height;
  const wantRatio = wantW / wantH;
  if (Math.abs(ratio - wantRatio) / wantRatio > 0.05) {
    throw new PetImportError('badSheetSize', { w: bitmap.width, h: bitmap.height, wantW, wantH, cols: manifest.frames, rows });
  }
  // Rescale to an exact grid so frames line up, never larger than the bubble needs.
  const scale = Math.min(1, STORED_FRAME / Math.max(manifest.frameWidth, manifest.frameHeight));
  const frameWidth = Math.max(1, Math.round(manifest.frameWidth * scale));
  const frameHeight = Math.max(1, Math.round(manifest.frameHeight * scale));
  const canvas = new OffscreenCanvas(frameWidth * manifest.frames, frameHeight * rows);
  const ctx = canvas.getContext('2d')!;
  // Pixel art is shrunk with hard edges, like it's drawn; anything else smoothly.
  ctx.imageSmoothingEnabled = !manifest.pixelated;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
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

/** Bytes to base64, in chunks so a large image doesn't overflow the call stack. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** The bytes and type inside a data: URL. Uses the browser's fast decoder where it has one. */
export function dataUrlBytes(url: string): { type: string; bytes: Uint8Array } {
  const type = /^data:([^;,]+)/.exec(url)?.[1] ?? 'image/png';
  const b64 = url.slice(url.indexOf(',') + 1);
  const fast = (Uint8Array as unknown as { fromBase64?: (text: string) => Uint8Array }).fromBase64;
  if (fast) return { type, bytes: fast(b64) };
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { type, bytes };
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
    MOODS.every((mood) => Number.isInteger(m.rows[mood]));
  if (!ok) throw new PetImportError('badPetJson');
  // pixelated only ever means true: any other value is dropped (undefined isn't stored).
  return { ...m, format: 1, id: slug(m.id), fps: safeFps(m.fps), pixelated: m.pixelated === true || undefined };
}

/**
 * Inline style for a <div> that plays one row of a sheet.
 * Needs the @keyframes from spriteKeyframes() in the page.
 */
export function spriteStyle(m: PetManifest, sheetUrl: string, mood: Mood, size: number): string {
  const row = m.rows[mood] ?? 0;
  const rows = Math.max(...Object.values(m.rows)) + 1;
  const dur = m.frames / safeFps(m.fps);
  return [
    `width:${size}px`,
    `height:${size}px`,
    `background-image:url("${sheetUrl}")`,
    `background-size:${size * m.frames}px ${size * rows}px`,
    `background-repeat:no-repeat`,
    `background-position:0 ${-row * size}px`,
    `--pop-w:${-size * m.frames}px`,
    `--pop-y:${-row * size}px`,
    `animation:pop-sprite ${dur}s steps(${m.frames}) infinite`,
    // Pixel art keeps its hard edges when it's scaled; smoothing would blur every pixel.
    ...(m.pixelated ? ['image-rendering:pixelated'] : []),
  ].join(';');
}

export const spriteKeyframes = `@keyframes pop-sprite{from{background-position-x:0}to{background-position-x:var(--pop-w)}}
@media (prefers-reduced-motion: reduce){[style*="pop-sprite"]{animation:none!important}}`;

