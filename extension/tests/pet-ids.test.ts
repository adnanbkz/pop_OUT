// Regression for Codex's review of PR #4: importing "miso.png" gave the custom pet the id "miso",
// the same as the built-in Miso, so selecting one marked both and the pop-up drew the wrong sprite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSource } from './helpers/load-source.ts';

const { customPetId, slug } = await loadSource<typeof import('../src/shared/pets.ts')>('src/shared/pets.ts');

const builtinIds = ['pip', 'miso', 'ollie'].map(
  (dir) => JSON.parse(readFileSync(new URL(`../pets/${dir}/pet.json`, import.meta.url), 'utf8')).id as string,
);

test('built-in pet ids are unique', () => {
  assert.equal(new Set(builtinIds).size, builtinIds.length);
});

test('no slug of an imported name can equal a built-in id once customPetId is applied', () => {
  for (const name of ['Miso', 'miso.png', 'Ollie', 'Pip', 'pop miso', 'pop_miso', 'POP-OLLIE']) {
    const id = customPetId(slug(name.replace(/\.[a-z]+$/i, '')), builtinIds);
    assert.ok(!builtinIds.includes(id), `${name} -> ${id}`);
  }
});

test('customPetId only changes ids that clash', () => {
  assert.equal(customPetId('pip', builtinIds), 'pip-custom');
  assert.equal(customPetId('miso', builtinIds), 'miso');
});
