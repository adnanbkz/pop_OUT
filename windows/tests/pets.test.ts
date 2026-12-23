import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPrompt,
  BUILTIN_PET_IDS,
  importedPetId,
  manifestFor,
  MAX_FPS,
  normalizeSheet,
  PetImportError,
  safeCustomPetId,
  safeFps,
  spriteStyle,
  validateManifest,
} from '../src/shared/pets.ts';
import type { PetManifest, StoredPet } from '../src/shared/types.ts';

test('caps pet fps at MAX_FPS = 12 to protect CPU from malformed manifests', () => {
  assert.equal(safeFps(1000), MAX_FPS);
  assert.equal(safeFps(-5), 6);
  assert.equal(safeFps(6), 6);

  const m = validateManifest({
    ...manifestFor('Turbo'),
    fps: 999,
  });
  assert.equal(m.fps, 12);

  const css = spriteStyle({ ...manifestFor('Legacy'), fps: 500 }, 'data:image/png;base64,AA', 'happy', 96);
  // 4 frames / 12 fps = 0.333s
  assert.ok(css.includes('0.333s'), `Expected capped animation duration in: ${css}`);
});

test('prevents custom pet IDs from colliding with built-in pets', () => {
  assert.deepEqual(BUILTIN_PET_IDS, [
    'pip',
    'pop_miso',
    'pop_ollie',
    'pop_boba',
    'pop_kero',
    'pop_bitty',
    'pop_byte',
    'pop_nori',
    'pop_kuma',
    'pop_axo',
  ]);
  assert.equal(safeCustomPetId('pip'), 'pip-custom');
  assert.equal(safeCustomPetId('Pip'), 'pip-custom');
  assert.equal(safeCustomPetId('Miso'), 'miso'); // built-in is pop_miso so no clash!
  assert.equal(safeCustomPetId('Ollie'), 'ollie'); // built-in is pop_ollie so no clash!

  const pixCss = spriteStyle({ ...manifestFor('Bitty'), pixelated: true }, 'pets/bitty/sprites.png', 'idle', 96);
  assert.ok(pixCss.includes('image-rendering:pixelated'), `Expected pixelated CSS rule in: ${pixCss}`);
});

test('buildPrompt produces valid 1024x1280 grid instructions with JSON template', () => {
  const prompt = buildPrompt('Kitsune', 'orange fox');
  assert.ok(prompt.includes('1024 × 1280'));
  assert.ok(prompt.includes('"id": "kitsune"'));
});

/** Import like the Pets screen does: a picture, with or without a pet.json, into the saved list. */
function importPet(saved: StoredPet[], name: string, sheetUrl: string, json?: Partial<PetManifest>): StoredPet[] {
  const manifest = validateManifest(json ? { ...manifestFor(name), name, ...json } : manifestFor(name));
  manifest.id = importedPetId(manifest, saved);
  return [...saved.filter((p) => p.manifest.id !== manifest.id), { manifest, sheetUrl, builtin: false }];
}

const importAll = (names: string[]): StoredPet[] =>
  names.reduce<StoredPet[]>((saved, name) => importPet(saved, name, `sheet of ${name}`), []);

const savedPet = (id: string, name: string): StoredPet => ({
  manifest: { ...manifestFor(name), id },
  sheetUrl: `old sheet of ${name}`,
  builtin: false,
});

/** Every name keeps its own pet and picture, and importing them all again adds and mixes nothing. */
function assertAllKept(names: string[]): void {
  const once = importAll(names);
  assert.deepEqual(once.map((p) => p.manifest.name), names, 'one pet per name');
  assert.equal(new Set(once.map((p) => p.manifest.id.toLowerCase())).size, names.length, 'each with its own id');

  const again = names.reduce((saved, name) => importPet(saved, name, `new sheet of ${name}`), once);
  assert.deepEqual(
    again.map((p) => [p.manifest.id, p.manifest.name, p.sheetUrl]),
    once.map((p) => [p.manifest.id, p.manifest.name, `new sheet of ${p.manifest.name}`]),
    'importing a pet again updates that pet, under the same id',
  );
}

test('pets named in Chinese or Arabic do not replace each other', () => {
  assertAllKept(['小狐', '小猫']);
  assertAllKept(['قطة', 'ثعلب صغير']);
  assert.notEqual(safeCustomPetId('小狐'), safeCustomPetId('小猫'));
  assert.equal(safeCustomPetId('小狐'), safeCustomPetId(' 小狐 '), 'the id depends only on the name');
});

test('emoji-only names get their own ids', () => {
  assertAllKept(['🦊', '🐱', '🦊🦊', '❤️', '☀️']);
});

test('names whose ASCII letters are the same do not replace each other', () => {
  assertAllKept(['小狐 2', '小猫 2']);
  assertAllKept(['Luna 🌙', 'Luna ☀️', 'Luna']);
  assertAllKept(['Pip', 'Píp']);
});

test('accented names keep their readable id and survive next to the plain name', () => {
  assert.equal(safeCustomPetId('Café Mochi'), 'cafe-mochi');
  assertAllKept(['Cafe', 'Café']);
  // The same name typed on a Mac (letter and accent apart) is still the same pet.
  const saved = importPet(importAll(['Café']), 'Cafe\u0301', 'new sheet');
  assert.deepEqual(saved.map((p) => p.sheetUrl), ['new sheet']);
});

test('names that differ only in case are different pets, and so are their ids on Windows disks', () => {
  assertAllKept(['Luna', 'luna', 'LUNA']);
  assertAllKept(['Лиса', 'лиса']);
});

test('very long names get a short id each, even when only the end differs', () => {
  const long = 'fluffy dragon '.repeat(400);
  assertAllKept([`${long}a`, `${long}b`, '狐'.repeat(5000), '狐'.repeat(5001)]);
  for (const pet of importAll([`${long}a`, `${long}A`, `${long}b`])) {
    assert.ok(pet.manifest.id.length <= 80, `${pet.manifest.id.length} characters`);
    assert.match(pet.manifest.id, /^fluffy-dragon-/);
  }
});

test('an id is never a name Windows reserves for devices', () => {
  for (const name of ['con', 'NUL', 'Aux', 'prn', 'COM1', 'lpt9']) {
    assert.equal(safeCustomPetId(name), `${name.toLowerCase()}-custom`);
  }
  assert.equal(safeCustomPetId('Connie'), 'connie');
  assertAllKept(['con', 'CON', 'nul']);
});

test('an id that is already safe does not change when it is checked again', () => {
  const names = ['小狐', '🦊', 'pip', 'nul', 'Café Mochi', 'x'.repeat(500), 'a b '.repeat(60), '', '---'];
  for (const name of names) {
    const id = safeCustomPetId(name);
    assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.equal(safeCustomPetId(id), id);
    assert.equal(validateManifest(manifestFor(name)).id, manifestFor(name).id);
  }
});

test('a pet.json written by an older version, with the id "pet", takes its id from the name', () => {
  let saved = importPet([], '小狐', 'fox', { id: 'pet' });
  saved = importPet(saved, '小猫', 'cat', { id: 'pet' });
  assert.deepEqual(saved.map((p) => p.sheetUrl), ['fox', 'cat']);
  assert.equal(validateManifest({ ...manifestFor('Pet'), id: 'pet' }).id, 'pet');
});

test('a pet.json whose own id is "pet" never lands on another pet with the same name', () => {
  // "Luna" always had an id of its own, so here "pet" is what the pet.json says, not the old fallback.
  const picture = importPet([], 'Luna', 'from a picture');
  const both = importPet(picture, 'Luna', 'from a pet.json', { id: 'pet' });
  assert.deepEqual(both.map((p) => [p.manifest.id, p.sheetUrl]), [
    ['luna', 'from a picture'],
    ['pet', 'from a pet.json'],
  ]);

  // Each one is updated on its own, whichever was saved first.
  for (const saved of [both, [...both].reverse()]) {
    const sheets = (pets: StoredPet[]) => Object.fromEntries(pets.map((p) => [p.manifest.id, p.sheetUrl]));
    assert.deepEqual(sheets(importPet(saved, 'Luna', 'new')), { luna: 'new', pet: 'from a pet.json' });
    assert.deepEqual(sheets(importPet(saved, 'Luna', 'new', { id: 'pet' })), { luna: 'from a picture', pet: 'new' });
  }

  // Two pets that both say "pet" are told apart by their names.
  const two = importPet(importPet([], 'Luna', 'moon', { id: 'pet' }), 'Max', 'dog', { id: 'pet' });
  assert.deepEqual(two.map((p) => p.sheetUrl), ['moon', 'dog']);
});

test('pets saved by an older version keep their id when the same pet is imported again', () => {
  const long = 'dragon-'.repeat(30) + 'x';
  const old = [savedPet('pet', '小狐'), savedPet('con', 'con'), savedPet(long, long), savedPet('luna', 'Luna')];
  let saved = old;
  for (const { manifest } of old) saved = importPet(saved, manifest.name, 'new');
  assert.deepEqual(
    saved.map((p) => [p.manifest.id, p.sheetUrl]),
    old.map((p) => [p.manifest.id, 'new']),
  );
  // Another Chinese name must not land on the old "pet".
  assert.equal(importPet(old, '小猫', 'cat').length, old.length + 1);
});

test('removing one pet does not make the next import of another one a copy', () => {
  const [, accented] = importAll(['Cafe', 'Café']);
  const saved = importPet([accented], 'Café', 'new');
  assert.deepEqual(saved.map((p) => p.manifest.id), [accented.manifest.id]);
});

test('a free id is found even when the pet.json of other pets already took the usual ones', () => {
  const second = importAll(['Cafe', 'Café'])[1].manifest.id;
  const taken = [savedPet('cafe', 'Cafe'), savedPet(second, 'Other'), savedPet(`${second}-2`, 'Another')];
  const once = importPet(taken, 'Café', 'mine');
  assert.equal(once.length, 4);
  const twice = importPet(once, 'Café', 'mine again');
  assert.deepEqual(twice.map((p) => p.sheetUrl).slice(3), ['mine again']);
  assert.equal(twice.length, 4);
});

test('a picture too big to draw is refused instead of saved blank over the old one', async () => {
  const g = globalThis as Record<string, unknown>;
  const before = { createImageBitmap: g.createImageBitmap, document: g.document };
  // What the web view gives for a canvas beyond its size limit: no error, just an empty image.
  g.createImageBitmap = async () => ({ width: 1024, height: 1280, close() {} });
  g.document = { createElement: () => ({ getContext: () => ({ drawImage() {} }), toDataURL: () => 'data:,' }) };
  try {
    const manifest = { ...manifestFor('Giant'), frameWidth: 20_000, frameHeight: 20_000 };
    await assert.rejects(
      normalizeSheet(new Blob(), manifest),
      (err: unknown) => err instanceof PetImportError && err.code === 'unreadable',
    );
  } finally {
    Object.assign(g, before);
  }
});
