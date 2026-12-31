// Puts clothes on a pet. The result is one more picture with the same drawings in the same places, so
// whatever shows a pet shows it dressed without knowing: the window, the pet on the desktop, a web page.
//
// Where the head and the eyes are in each drawing comes from pets/wardrobe/heads.json, which petgen writes.
// Form 3 sprites have a baked-in crown or halo at the top of the head; hats stay anchored to the head
// (so tall pets keep their hat inside the frame), so narrow hats may show its tips beside them.
import type { Pet, Sheet } from './player.ts';
import { around, glasses, SLOTS, squares, wearOf, type Slot, type WearId } from './wardrobe.ts';

export type Outfit = Partial<Record<Slot, WearId>>;

/** Half the width and the height of the head, how far the eyes are from the middle, and four digits a drawing. */
export type Heads = Record<string, [rx: number, ry: number, gap: number, frames: string]>;

const CELL = 48;
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
/** The last digit (`_`) marks a missing coordinate: a hidden head or eyes. */
const MISSING = DIGITS.length - 1;

export interface Head {
  x: number;
  y: number;
  eyes: { x: number; y: number };
}

/** Where the head is, by row and column of the pet's picture. */
export function headsOf(pet: Pet, frames: string): Head[][] {
  const at = (i: number) => DIGITS.indexOf(frames[i]);
  let i = 0;
  const rows: Head[][] = [];
  for (const clip of Object.values(pet.clips).sort((a, b) => a.row - b.row)) {
    rows[clip.row] = clip.ms.map(() => {
      const head = { x: at(i), y: at(i + 1), eyes: { x: at(i + 2), y: at(i + 3) } };
      i += 4;
      return head;
    });
  }
  return rows;
}

/** The squares of what a pet wears in one drawing, from the corner of that drawing. The last ones go on top. */
export function worn(outfit: Outfit, [rx, ry, gap]: Heads[string], head: Head): Array<[number, number, string]> {
  if (head.x < 0 || head.y < 0 || head.x >= CELL || head.y >= MISSING) return [];
  // The hat goes last: its edge covers the glasses, as it should.
  return (['neck', 'face', 'head'] as const).flatMap((slot) => {
    const wear = wearOf(outfit[slot]);
    if (!wear) return [];
    let { art } = wear;
    let y: number;
    if (slot === 'head') {
      // Let the tip clip at y < 0 instead of pushing the hat down onto the face, and keep its
      // bottom above visible eyes (eyes reach up to 3 px above head.eyes.y when wide or rounded).
      y = Math.round(head.y - ry) + 2 - (wear.sits ?? art.length);
      if (head.eyes.y >= 0 && head.eyes.y < MISSING) y = Math.min(y, head.eyes.y - 3 - art.length);
    } else if (slot === 'face') {
      if (head.eyes.x < 0 || head.eyes.y < 0 || head.eyes.x >= CELL || head.eyes.y >= CELL) return [];
      art = glasses(art, gap);
      y = head.eyes.y - Math.ceil(art.length / 2);
    } else {
      if (wear.repeats !== undefined) art = around(art, wear.repeats, Math.round(rx * 1.7));
      // Pets that are all head have no neck: there it goes under the mouth.
      const below = Math.round(head.y + ry * 0.72);
      y = head.eyes.y >= 0 && head.eyes.y < MISSING ? Math.min(below, head.eyes.y + 9) : below;
    }
    const x = (slot === 'face' ? head.eyes.x : head.x) - Math.round(art[0].length / 2);
    return squares(art).map(([dx, dy, color]): [number, number, string] => [x + dx, y + dy, color]);
  });
}

export const isDressed = (outfit: Outfit | undefined): outfit is Outfit => !!outfit && SLOTS.some((slot) => outfit[slot]);

/** The name of a dressed picture: the same pet, in the same form, with the same clothes. */
export const dressKey = (pet: Pet, outfit: Outfit): string => [pet.sheet.url, ...SLOTS.map((slot) => outfit[slot] ?? '')].join('|');

/** The pet with its clothes on. `picture` is the one of `pet.sheet`, already read. */
export async function dress(pet: Pet, outfit: Outfit, heads: Heads, picture: ImageBitmap): Promise<Pet> {
  const own = Object.hasOwn(heads, pet.id) ? heads[pet.id] : undefined;
  if (!own) return pet;
  const canvas = new OffscreenCanvas(picture.width, picture.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
  ctx.drawImage(picture, 0, 0);
  const { data } = ctx.getImageData(0, 0, picture.width, picture.height);
  const peek = pet.clips.peek?.row;
  headsOf(pet, own[3]).forEach((drawings, row) =>
    drawings.forEach((head, column) => {
      // Outside peek, a head below the frame means the pet has dived or hidden.
      if (head.x < 0 || head.y < 0 || head.x >= CELL || head.y >= MISSING || (head.y >= CELL && row !== peek)) return;
      const [left, top] = [column * CELL, row * CELL];
      // A pet that peeks over an edge is cut there, and so is what it wears.
      const floor = lowest(data, picture.width, left, top);
      for (const [x, y, color] of worn(outfit, own, head)) {
        if (x < 0 || x >= CELL || y < 0 || y > floor) continue;
        ctx.fillStyle = color;
        ctx.fillRect(left + x, top + y, 1, 1);
      }
    }),
  );
  const url = await asDataUrl(await canvas.convertToBlob({ type: 'image/png' }));
  return { ...pet, sheet: { ...pet.sheet, url } satisfies Sheet };
}

function lowest(data: Uint8ClampedArray, wide: number, left: number, top: number): number {
  for (let y = CELL - 1; y >= 0; y--) {
    for (let x = 0; x < CELL; x++) if (data[((top + y) * wide + left + x) * 4 + 3]) return y;
  }
  return -1;
}

/** Not a FileReader: the background of the extension has none in Chrome. */
async function asDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(text)}`;
}
