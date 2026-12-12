// EXT-14: every imported pet used to live in one "customPets" list, read in full (about 9 MB
// with 7 pets) on every pop-up. Now each picture has its own key and only the selected one is read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bootBackground, FakeBrowser } from './helpers/fake-browser.ts';
import { loadSource } from './helpers/load-source.ts';

const storage = await loadSource<typeof import('../src/shared/storage.ts')>('src/shared/storage.ts');
const { manifestFor } = await loadSource<typeof import('../src/shared/pets.ts')>('src/shared/pets.ts');

const extensionDir = new URL('../', import.meta.url);
const picture = (letter: string) => `data:image/webp;base64,${letter.repeat(100_000)}`;
const pet = (name: string) => ({ manifest: manifestFor(name), sheetUrl: picture(name[0].toUpperCase()), builtin: false });

/** A fake browser whose storage the storage.ts functions use directly. */
function useFake(): FakeBrowser {
  const fake = new FakeBrowser();
  const g = globalThis as any;
  g.chrome = fake.chrome;
  g.navigator ??= { language: 'en' };
  g.fetch = async (url: string) => ({
    json: async () => JSON.parse(readFileSync(new URL(url.replace('ext://', ''), extensionDir), 'utf8')),
  });
  return fake;
}

test('showing the selected pet reads only its own picture', async () => {
  const fake = useFake();
  for (const name of ['alpha', 'bravo', 'charlie']) await storage.addCustomPet(pet(name));
  fake.log.reads = [];
  const shown = await storage.getPet('bravo');
  assert.equal(shown.sheetUrl, picture('B'));
  assert.equal(shown.builtin, false);
  assert.ok(fake.log.reads.includes('pet:bravo'));
  assert.deepEqual(fake.log.reads.filter((k) => k.startsWith('pet:') && k !== 'pet:bravo'), [], 'no other picture');
});

test('pets saved by older versions move to one key each, and nothing is lost', async () => {
  const fake = useFake();
  fake.store.customPets = [pet('alpha'), pet('bravo')];
  const all = await storage.getPets();
  assert.deepEqual(
    all.filter((p) => !p.builtin).map((p) => [p.manifest.id, p.sheetUrl]),
    [['alpha', picture('A')], ['bravo', picture('B')]],
  );
  assert.equal(fake.store.customPets, undefined, 'the old list is gone');
  assert.equal(fake.store['pet:alpha'], picture('A'));
  assert.deepEqual((fake.store.petIndex as { id: string }[]).map((m) => m.id), ['alpha', 'bravo']);
});

test('removing a pet deletes its picture', async () => {
  const fake = useFake();
  await storage.addCustomPet(pet('alpha'));
  await storage.addCustomPet(pet('bravo'));
  await storage.removeCustomPet('alpha');
  assert.equal(fake.store['pet:alpha'], undefined);
  assert.deepEqual((fake.store.petIndex as { id: string }[]).map((m) => m.id), ['bravo']);
  assert.equal((await storage.getPet('alpha')).manifest.id, 'pip', 'a deleted pet falls back to Pip');
});

test('a pop-up with an imported pet reads the settings and that one picture', async () => {
  const fake = await bootBackground({ url: 'https://www.youtube.com/' });
  fake.store.petIndex = [manifestFor('alpha'), manifestFor('bravo')];
  fake.store['pet:alpha'] = picture('A');
  fake.store['pet:bravo'] = picture('B');
  fake.store.settings = { petId: 'bravo' };
  fake.log.reads = [];
  await fake.send({ type: 'test-pop' });
  await fake.settle();
  assert.equal(fake.log.injected.at(-1)?.sheetUrl, picture('B'));
  assert.equal(fake.log.reads.includes('pet:alpha'), false);
});

// EXT-U3: ten built-in pets now. Showing one must still read just its own pet.json.
test('the selected built-in pet is read on its own, with its style', async () => {
  useFake();
  const fetched: string[] = [];
  const g = globalThis as any;
  const plain = g.fetch;
  g.fetch = async (url: string) => (fetched.push(url), plain(url));
  const kuma = await storage.getPet('pop_kuma');
  assert.equal(kuma.manifest.name, 'Kuma');
  assert.equal(kuma.style, 'studio');
  assert.equal(kuma.sheetUrl, 'ext://pets/kuma/sprites.webp');
  assert.deepEqual(fetched, ['ext://pets/kuma/pet.json']);

  const all = await storage.getPets();
  assert.equal(all.length, 10);
  assert.deepEqual(
    all.filter((p) => p.style === 'pixel').map((p) => [p.manifest.name, p.manifest.pixelated]),
    [['Bitty', true], ['Byte', true], ['Nori', true]],
  );
});

// EXT-U7: settings saved with a language this version doesn't have (a newer version, a
// hand-edited profile) used to break every page. They now get the browser's language.
test('a saved language this version does not know is replaced by a supported one', async () => {
  const fake = useFake();
  await fake.chrome.storage.local.set({ settings: { lang: 'de', graceSeconds: 45 } });
  const settings = await storage.getSettings();
  const { detectLang } = await loadSource<typeof import('../src/shared/i18n.ts')>('src/shared/i18n.ts');
  assert.equal(settings.lang, detectLang(), "the browser's language, whatever this computer uses");
  assert.equal(settings.graceSeconds, 45, 'the rest is kept');
  await fake.chrome.storage.local.set({ settings: { lang: 'ar' } });
  assert.equal((await storage.getSettings()).lang, 'ar');
});
