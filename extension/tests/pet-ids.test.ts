// The pets that ship inside the extension: all ten, each with a pet.json and a picture that fit.
// Regression for Codex's review of PR #4: importing "miso.png" gave the custom pet the id "miso",
// the same as the built-in Miso, so selecting one marked both and the pop-up drew the wrong sprite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { loadSource } from './helpers/load-source.ts';

const { customPetId, slug } = await loadSource<typeof import('../src/shared/pets.ts')>('src/shared/pets.ts');
const { BUILTIN_PETS } = await loadSource<typeof import('../src/shared/storage.ts')>('src/shared/storage.ts');

const petsDir = new URL('../pets/', import.meta.url);
const manifest = (dir: string) => JSON.parse(readFileSync(new URL(`${dir}/pet.json`, petsDir), 'utf8'));
const builtinIds = BUILTIN_PETS.map((p) => p.id);

/** Width, height and kind of a WebP file, read from its header. */
function webpInfo(bytes: Buffer): { kind: string; width: number; height: number } {
  assert.equal(bytes.toString('latin1', 0, 4), 'RIFF');
  assert.equal(bytes.toString('latin1', 8, 12), 'WEBP');
  const kind = bytes.toString('latin1', 12, 16);
  assert.equal(kind, 'VP8L', 'lossless, so every pixel is the artist\'s');
  const bits = bytes.readUInt32LE(21); // after the 0x2f signature: 14 bits width-1, 14 bits height-1
  return { kind, width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
}

// EXT-U3: the website promised ten pets in three styles; the extension had three.
test('all ten companions ship, the same as on the website and in the other apps', () => {
  assert.deepEqual(
    BUILTIN_PETS.map((p) => p.dir),
    ['pip', 'miso', 'ollie', 'boba', 'kero', 'bitty', 'byte', 'nori', 'kuma', 'axo'],
  );
  const folders = readdirSync(petsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  assert.deepEqual(folders.sort(), BUILTIN_PETS.map((p) => p.dir).sort(), 'no folder shipped unused, none missing');
});

test('each built-in pet has a matching pet.json and a lossless 4 × 5 sheet of 256 px cells', () => {
  for (const { id, dir, style } of BUILTIN_PETS) {
    const m = manifest(dir);
    assert.equal(m.id, id, `${dir}: the id in storage.ts is the one in pet.json`);
    assert.equal(m.sheet, 'sprites.webp');
    assert.ok(!existsSync(new URL(`${dir}/sprites.png`, petsDir)), `${dir}: no leftover PNG in the download`);
    const sheet = webpInfo(readFileSync(new URL(`${dir}/${m.sheet}`, petsDir)));
    assert.deepEqual([sheet.width, sheet.height], [m.frameWidth * m.frames, m.frameHeight * 5], dir);
    assert.deepEqual([m.frameWidth, m.frames], [256, 4], dir);
    assert.equal(m.pixelated === true, style === 'pixel', `${dir}: only the pixel-art pets are drawn pixelated`);
  }
});

test('built-in pet ids are unique', () => {
  assert.equal(new Set(builtinIds).size, builtinIds.length);
});

test('no slug of an imported name can equal a built-in id once customPetId is applied', () => {
  for (const name of ['Miso', 'miso.png', 'Ollie', 'Pip', 'pop miso', 'pop_miso', 'POP-OLLIE', 'Kuma', 'pop_axo', 'Nori.webp']) {
    const id = customPetId(slug(name.replace(/\.[a-z]+$/i, '')), builtinIds);
    assert.ok(!builtinIds.includes(id), `${name} -> ${id}`);
  }
});

test('customPetId only changes ids that clash', () => {
  assert.equal(customPetId('pip', builtinIds), 'pip-custom');
  assert.equal(customPetId('miso', builtinIds), 'miso');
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
