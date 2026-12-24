import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPrompt,
  importedPetId,
  manifestFor,
  MAX_FPS,
  normalizeSheet,
  PetImportError,
  safeCustomPetId,
  petFromStored,
  reservePetIds,
  safeFps,
  unusedName,
  withCurrentPets,
  validateManifest,
} from '../src/shared/pets.ts';
import { cleanState } from '../src/shared/clean.ts';
import { defaultState } from './state.ts';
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

  const legacy = { ...manifestFor('Legacy'), fps: 500 };
  const pet = petFromStored({ manifest: legacy, sheetUrl: 'data:image/png;base64,AA', builtin: false });
  assert.deepEqual(pet.clips.happy, { row: 1, ms: [83, 83, 83, 83], loop: true }, 'a drawing never takes less than 1/12 s');
});

test('an imported pet never gets the id of one of ours, old or new', () => {
  reservePetIds(['mofle']);
  assert.equal(safeCustomPetId('Mofle'), 'mofle-custom');
  assert.equal(safeCustomPetId('pip'), 'pip-custom', 'the pet of the first version');
  assert.equal(safeCustomPetId('Miso'), 'miso-custom');
  assert.equal(safeCustomPetId('Pippa'), 'pippa');
});

test('whoever chose one of the first ten pets keeps it, in its new drawing', () => {
  const ours = ['mofle', 'miso', 'pip', 'kero'];
  const with_ = (petId: string) => withCurrentPets(defaultState({ petId }), ours).settings.petId;
  assert.equal(with_('pop_miso'), 'miso');
  assert.equal(with_('pip'), 'pip');
  assert.equal(with_('kero'), 'kero');
  assert.equal(with_('gone'), 'mofle', 'a pet that is not there any more');
});

test('an imported pet whose name we use now is still there and still chosen', () => {
  const state = defaultState({ petId: 'otto' });
  state.customPets = [savedPet('otto', 'Otto'), savedPet('nube', 'Nube')];
  const next = withCurrentPets(state, ['mofle', 'otto']);
  const [otto, nube] = next.customPets.map((p) => p.manifest);
  assert.notEqual(otto.id, 'otto');
  assert.equal(otto.name, 'Otto');
  assert.equal(next.settings.petId, otto.id);
  assert.equal(nube.id, 'nube');
  assert.deepEqual(withCurrentPets(next, ['mofle', 'otto']), next, 'the next start changes nothing');
});

test('two imported pets never end up with the same id, and the chosen one keeps its own picture', () => {
  // 0.3.0 took both: the pet.json of one said "miso-custom", and "miso" was not ours yet.
  const ours = ['mofle', 'miso'];
  const picture = (id: string, more: Partial<PetManifest> = {}): StoredPet => ({
    manifest: { ...manifestFor('Miso'), id, ...more },
    sheetUrl: `data:image/png;base64,${id}`,
    builtin: false,
  });
  // The third one already has the id the first would get next.
  const code = importedPetId(picture('miso-custom').manifest, [picture('miso-custom', { name: 'Other' })]);
  const pets = [picture('miso'), picture('miso-custom'), picture(code, { name: 'Another' })];
  for (const saved of [pets, [...pets].reverse()]) {
    for (const chosen of saved) {
      let state = defaultState({ petId: chosen.manifest.id });
      state.customPets = saved;
      // Three starts: what one saves is what the next one reads.
      for (let start = 1; start <= 3; start++) {
        state = withCurrentPets(cleanState(JSON.parse(JSON.stringify(state)), defaultState(), 0), ours);
        assert.deepEqual(state.customPets.map((p) => p.sheetUrl), saved.map((p) => p.sheetUrl), `start ${start}: nobody is lost`);
        const ids = state.customPets.map((p) => p.manifest.id);
        assert.equal(new Set([...ids, ...ours]).size, ids.length + ours.length, `start ${start}: ${ids}`);
        const shown = state.customPets.find((p) => p.manifest.id === state.settings.petId);
        assert.equal(shown?.sheetUrl, chosen.sheetUrl, `start ${start}: still the chosen one`);
      }
    }
  }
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

test('two pets whose name is only that of their file are two pets', () => {
  // The image AIs call every file the same. The second one took the place of the first.
  const one = importPet([], 'sprites', 'a fox');
  const both = importPet(one, unusedName('sprites', one.map((p) => p.manifest)), 'a cat');
  const three = importPet(both, unusedName('sprites', both.map((p) => p.manifest)), 'a frog');
  assert.deepEqual(three.map((p) => [p.manifest.name, p.sheetUrl]), [['sprites', 'a fox'], ['sprites 2', 'a cat'], ['sprites 3', 'a frog']]);
  assert.equal(new Set(three.map((p) => p.manifest.id)).size, 3);
  assert.equal(unusedName('Miso', []), 'Miso');
  // One with a name somebody wrote is still brought up to date in its place.
  assert.deepEqual(importPet(three, 'sprites', 'a better fox').map((p) => p.sheetUrl).sort(), ['a better fox', 'a cat', 'a frog']);
});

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
