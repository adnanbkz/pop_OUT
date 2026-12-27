// Our pets and the ids of the imported ones.
// Regression for Codex's review of PR #4: importing "miso.png" gave the custom pet the id "miso",
// the same as the built-in Miso, so selecting one marked both and the pop-up drew the wrong sprite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { petsFromBook } from '../../pets/player.ts';
import { loadSource } from './helpers/load-source.ts';

const { customPetId, FIRST_PET, OLD_IDS, slug } = await loadSource<typeof import('../src/shared/pets.ts')>('src/shared/pets.ts');

const atlas = new URL('../../pets/atlas/', import.meta.url);
const pets = petsFromBook(JSON.parse(readFileSync(new URL('pets.json', atlas), 'utf8')), '/art');
const builtinIds = pets.map((p) => p.id);

test('the ten pets of older versions are still here, and the first one too', () => {
  for (const id of ['pip', ...Object.values(OLD_IDS)]) assert.ok(builtinIds.includes(id), id);
  assert.ok(builtinIds.includes(FIRST_PET));
});

test('every pet has a picture that fits its clips, and no picture is left over', () => {
  assert.equal(new Set(builtinIds).size, builtinIds.length, 'ids are unique');
  for (const { id, sheet, clips, photo } of pets) {
    const file = readFileSync(new URL(sheet.url.replace('/art/', ''), atlas));
    // A photo is a WebP with cells three times bigger.
    const [width, height] = photo
      ? [file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1]
      : [file.readUInt32BE(16), file.readUInt32BE(20)];
    const cell = photo ? 144 : 48;
    assert.deepEqual([width / sheet.columns, height / sheet.rows], [cell, cell], id);
    for (const [name, clip] of Object.entries(clips)) {
      assert.ok(clip.row < sheet.rows && clip.ms.length <= sheet.columns, `${id}: ${name}`);
    }
  }
  const pictures = readdirSync(atlas).filter((f) => /\.(png|webp)$/.test(f) && !/^(place-|icons|faces)/.test(f));
  assert.deepEqual(pictures.map((f) => f.replace(/\.\w+$/, '')).sort(), [...builtinIds].sort());
});

test('no slug of an imported name can equal a built-in id once customPetId is applied', () => {
  for (const name of ['Miso', 'miso.png', 'Ollie', 'Pip', 'pop miso', 'pop_miso', 'POP-OLLIE', 'Kuma', 'pop_axo', 'Nori.webp']) {
    const id = customPetId(slug(name.replace(/\.[a-z]+$/i, '')), builtinIds);
    assert.ok(!builtinIds.includes(id), `${name} -> ${id}`);
  }
});

test('customPetId only changes ids that clash', () => {
  assert.equal(customPetId('pip', builtinIds), 'pip-custom');
  assert.equal(customPetId('miso', builtinIds), 'miso-custom');
  assert.equal(customPetId('zorrito', builtinIds), 'zorrito');
});

// EXT-U7: with the app in Chinese or Arabic, pets get names in those scripts. slug() kept only
// a-z and 0-9, so "小狐" and "小猫" were both "pet", and importing the second replaced the first.
test('pets named in any script get their own id', () => {
  assert.equal(slug('小狐'), '小狐');
  assert.notEqual(slug('小猫'), slug('小狐'));
  assert.equal(slug('قطة صغيرة'), 'قطة-صغيرة');
  assert.equal(slug('Café Mochi'), 'cafe-mochi', 'Latin names as before');
  assert.equal(slug('Kuma 2'), 'kuma-2');
  assert.equal(slug('🦊 🦊'), 'pet', 'no letters at all');
  assert.ok(!slug('pop_miso').includes('_'), 'still never an underscore, which built-in ids use');
});
