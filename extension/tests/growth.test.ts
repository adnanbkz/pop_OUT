// When a pet evolves (pets/growth.ts, the same file in the extension and the desktop app).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cleanGrowth, cleanTogether, forgetHours, grow, grownOf, growTogether, inForm, leavePet, nextStep, STEPS, type Growth } from '../../pets/growth.ts';
import { petsFromBook, type PetBook } from '../../pets/player.ts';

const HOUR = 3_600_000;
const ATLAS = new URL('../../pets/atlas/', import.meta.url);
const book = JSON.parse(readFileSync(new URL('pets.json', ATLAS), 'utf8')) as PetBook;

test('a pet evolves only with both things: days in a row and hours together', () => {
  assert.equal(grow({}, 'pip', 2 * HOUR, 2).evolved, false, 'hours without days');
  assert.equal(grow({}, 'pip', 2 * HOUR - 1, 3).evolved, false, 'days without hours');
  const { growth, evolved } = grow({}, 'pip', 2 * HOUR, 3);
  assert.equal(evolved, true);
  assert.deepEqual(growth, { pip: { ms: 2 * HOUR, form: 2 } });
});

test('an hour a day takes it to its last form in ten days, and each change is said once', () => {
  let growth: Growth = {};
  const changes: number[] = [];
  for (let day = 1; day <= 14; day++) {
    const next = grow(growth, 'pip', HOUR, day);
    growth = next.growth;
    if (next.evolved) changes.push(day);
  }
  assert.deepEqual(changes, [3, 10]);
  assert.equal(growth.pip.form, 3);
  assert.equal(nextStep(3), null);
});

test('a form is never lost, and each pet has its own', () => {
  const growth: Growth = { pip: { ms: 10 * HOUR, form: 3 } };
  const after = grow(growth, 'pip', HOUR, 1).growth;
  assert.equal(after.pip.form, 3);
  assert.deepEqual(grownOf(after, 'miso'), { ms: 0, form: 1 });
  assert.deepEqual(grownOf(after, 'constructor'), { ms: 0, form: 1 });
});

test('the days it asks for fit in the 14 the extension keeps, with two missed ones forgiven', () => {
  for (const step of STEPS) assert.ok(step.days <= 12, `form ${step.form}`);
});

test('deleting the diary takes the hours away and leaves the forms', () => {
  assert.deepEqual(forgetHours({ pip: { ms: 5, form: 1 }, miso: { ms: 9, form: 2 } }), { miso: { ms: 0, form: 2 } });
});

test('damaged data gives a pet that has not grown', () => {
  assert.deepEqual(cleanGrowth('x'), {});
  assert.deepEqual(cleanGrowth({ a: null, b: { ms: -4, form: 9 }, c: { ms: 'x', form: 2 }, d: { ms: 7 } }), {
    c: { ms: 0, form: 2 },
    d: { ms: 7, form: 1 },
  });
});

test('every pet has the picture of its two other forms, as big as the first', () => {
  const size = (file: string) => {
    const png = readFileSync(new URL(file, ATLAS));
    if (file.endsWith('.webp')) return [png.readUIntLE(24, 3), png.readUIntLE(27, 3)];
    return [png.readUInt32BE(16), png.readUInt32BE(20)];
  };
  for (const pet of petsFromBook(book, '.')) {
    assert.equal(inForm(pet, 1), pet);
    const kind = pet.photo ? 'webp' : 'png';
    for (const form of [2, 3] as const) {
      const { url } = inForm(pet, form).sheet;
      assert.equal(url, `./evolved/${pet.id}-${form}.${kind}`);
      const file = `../evolved/${pet.id}-${form}.${kind}`;
      assert.ok(existsSync(new URL(file, ATLAS)), file);
      assert.deepEqual(size(file), size(`${pet.id}.${kind}`), file);
    }
  }
});

test('a pet somebody brought has one form', () => {
  const mine = { ...petsFromBook(book, '.')[0], builtin: false };
  assert.equal(inForm(mine, 3), mine);
});

test('who changes pet halfway leaves each one its part of the session', () => {
  const MIN = 60_000;
  // Pip 20 min, Miso 10, one of their own 5, Pip again until the end.
  let together = leavePet(undefined, 7, 'pip', 20 * MIN);
  together = leavePet(together, 7, 'miso', 30 * MIN);
  together = leavePet(together, 7, 'mine', 35 * MIN);
  const end = { session: 7, pet: 'pip', focused: 50 * MIN, days: 1, ours: ['pip', 'miso'] };
  const parts = { pip: { ms: 35 * MIN, form: 1 }, miso: { ms: 10 * MIN, form: 1 } };
  assert.deepEqual(growTogether({}, together, end), { growth: parts, evolved: [] });
  assert.deepEqual(growTogether({}, together, { ...end, session: 8 }).growth, { pip: { ms: 50 * MIN, form: 1 } }, 'left from another session');
  assert.deepEqual(growTogether({ miso: { ms: 2 * HOUR, form: 1 } }, together, { ...end, days: 3 }).evolved, ['miso']);
  assert.equal(cleanTogether('x'), undefined);
  assert.deepEqual(cleanTogether({ session: 7, ms: { pip: 5, miso: 'a', boba: -1 } }), { session: 7, ms: { pip: 5 } });
});
