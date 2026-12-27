import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { readFileSync } from 'node:fs';
import { inForm } from '../../pets/growth.ts';
import { clipOf, framePosition, petsFromBook, PetPlayer, type Pet, type PetBook } from '../../pets/player.ts';
import { manifestFor, petFromStored } from '../src/shared/pets.ts';

const book = JSON.parse(readFileSync(new URL('../../pets/atlas/pets.json', import.meta.url), 'utf8')) as PetBook;
const pets = petsFromBook(book, 'art');
const mofle = pets.find((p) => p.id === 'mofle')!;
const imported = petFromStored({ manifest: manifestFor('Luna'), sheetUrl: 'data:image/png;base64,AA', builtin: false });

/** The size of a pet's picture, from its header: a PNG, or a WebP when it is a photo. */
function pictureSize(id: string): [number, number] {
  const photo = book.pets.find((p) => p.id === id)?.photo;
  const file = readFileSync(new URL(`../../pets/atlas/${id}.${photo ? 'webp' : 'png'}`, import.meta.url));
  if (photo) return [file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1];
  return [file.readUInt32BE(16), file.readUInt32BE(20)];
}

function stage(t: TestContext, rand: () => number = () => 0) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const el = { style: {} as Record<string, string> };
  const player = new PetPlayer(el as unknown as HTMLElement, rand);
  return { el, player, wait: (ms: number) => {
      // One by one, so that a timer started by another one also runs at its time.
      for (let i = 0; i < ms; i++) t.mock.timers.tick(1);
    }, at: () => el.style.backgroundPosition };
}
const spot = (pet: Pet, clip: string, column: number) => framePosition(pet.sheet, clipOf(pet, clip).row, column);

test('every pet has a drawing for everything the app asks it to do', () => {
  assert.equal(new Set(pets.map((p) => p.id)).size, pets.length);
  for (const pet of pets) {
    assert.deepEqual(pictureSize(pet.id), [book.columns, pet.sheet.rows].map((n) => n * book.cell * (pet.photo ? 3 : 1)), `${pet.id}: size of the picture`);
    for (const [name, clip] of Object.entries(pet.clips)) {
      assert.ok(clip.ms.length >= 1 && clip.ms.length <= book.columns, `${pet.id}.${name}`);
      assert.ok(clip.ms.every((ms) => ms >= 40 && ms <= 10_000), `${pet.id}.${name}`);
    }
    assert.ok(pet.signature && pet.clips[pet.signature] && !book.clips[pet.signature], `${pet.id} has a clip of its own`);
    for (const lang of ['en', 'es', 'fr', 'zh', 'ar'] as const) assert.ok(pet.species?.[lang] && pet.bio?.[lang], `${pet.id} in ${lang}`);
  }
});

test('Candy is a photo: a WebP that is smoothed, also when she grows', () => {
  const candy = pets.find((p) => p.id === 'candy')!;
  assert.deepEqual([candy.sheet.url, candy.sheet.pixelated], ['art/candy.webp', false]);
  assert.equal(inForm(candy, 3).sheet.url, 'art/evolved/candy-3.webp');
  assert.equal(inForm(mofle, 2).sheet.url, 'art/evolved/mofle-2.png');
});

test('an imported pet stands in with one of its five moods', () => {
  for (const clip of [...Object.keys(book.clips), 'signature', 'anything']) assert.ok(clipOf(imported, clip).ms.length, clip);
  assert.equal(clipOf(imported, 'upset'), imported.clips.annoyed);
  assert.equal(clipOf(imported, 'sleep'), imported.clips.idle);
  assert.equal(imported.sheet.pixelated, false);
});

test('a drawing is found by its row and column, also in a picture with only one', () => {
  assert.equal(framePosition({ url: '', columns: 5, rows: 3, pixelated: true }, 2, 1), '25% 100%');
  assert.equal(framePosition({ url: '', columns: 1, rows: 1, pixelated: true }, 0, 0), '0% 0%');
});

test('a clip plays once, drawing by drawing, and stays on the last one', (t) => {
  const { player, wait, at } = stage(t);
  const { ms } = clipOf(mofle, 'land');
  player.play(mofle, 'land');
  for (let i = 0; i < ms.length; i++) {
    assert.equal(at(), spot(mofle, 'land', i));
    wait(ms[i]);
  }
  assert.equal(at(), spot(mofle, 'land', ms.length - 1));
  wait(60_000);
  assert.equal(at(), spot(mofle, 'land', ms.length - 1));
});

test('left to itself it rests, does something small and rests again', (t) => {
  const { player, wait, at } = stage(t);
  const idle = clipOf(mofle, 'idle').ms.reduce((a, b) => a + b, 0);
  player.live(mofle, 'idle', 'calm');
  wait(idle);
  assert.equal(at(), spot(mofle, 'idle', 0));
  wait(8_999);
  assert.equal(player.playing, 'idle', 'on the desktop it stays still for a good while');
  wait(1);
  assert.equal(player.playing, 'blink');
  wait(clipOf(mofle, 'blink').ms.reduce((a, b) => a + b, 0));
  assert.equal(player.playing, 'idle');
  assert.equal(at(), spot(mofle, 'idle', 0));
});

test('asking again for what it is doing does not start it over', (t) => {
  const { player, wait, at } = stage(t);
  player.live(mofle, 'idle');
  wait(clipOf(mofle, 'idle').ms[0]);
  const now = at();
  assert.equal(now, spot(mofle, 'idle', 1));
  player.live(mofle, 'idle');
  assert.equal(at(), now);
  player.play(mofle, 'run');
  wait(clipOf(mofle, 'run').ms[0]);
  player.play(mofle, 'run');
  assert.equal(at(), spot(mofle, 'run', 1));
});

test('after "do this and go back" it goes on living as before', (t) => {
  const { player, wait } = stage(t);
  player.live(mofle, 'work', 'calm');
  player.play(mofle, 'pat', { back: true, times: 2 });
  assert.equal(player.playing, 'pat');
  wait(2 * clipOf(mofle, 'pat').ms.reduce((a, b) => a + b, 0));
  assert.equal(player.playing, 'work');
});

test('held, it does not move or keep a timer; let go, it carries on', (t) => {
  const { player, wait, at } = stage(t);
  player.live(mofle, 'idle');
  player.hold(true);
  const now = at();
  wait(60_000);
  assert.equal(at(), now);
  player.hold(false);
  wait(clipOf(mofle, 'idle').ms[0]);
  assert.notEqual(at(), now);
});

test('still: one telling drawing, for ever', (t) => {
  const { player, wait, at } = stage(t);
  player.play(mofle, 'cheer', { still: true });
  const middle = Math.floor(clipOf(mofle, 'cheer').ms.length / 2);
  assert.equal(at(), spot(mofle, 'cheer', middle));
  wait(60_000);
  assert.equal(at(), spot(mofle, 'cheer', middle));
  player.play(mofle, 'idle', { still: true });
  assert.equal(at(), spot(mofle, 'idle', 0));
});

test('another pet, or the same one drawn again, gets its own picture', (t) => {
  const { el, player } = stage(t);
  player.live(mofle);
  assert.equal(el.style.backgroundImage, 'url("art/mofle.png")');
  assert.equal(el.style.imageRendering, 'pixelated');
  player.live(imported);
  assert.match(el.style.backgroundImage, /base64,AA/);
  assert.equal(el.style.imageRendering, 'auto');
  player.live({ ...imported, sheet: { ...imported.sheet, url: 'data:image/png;base64,BB' } });
  assert.match(el.style.backgroundImage, /base64,BB/);
});

test('while it does something, what it goes back to can change', (t) => {
  const { player, wait } = stage(t);
  player.live(mofle, 'sit', 'calm');
  player.play(mofle, 'land', { back: true });
  player.backTo('idle');
  assert.equal(player.playing, 'land', 'not cut off');
  wait(3000);
  assert.equal(player.playing, 'idle');
});
