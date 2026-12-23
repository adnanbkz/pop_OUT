// EXT-14: every imported pet used to live in one "customPets" list, read in full (about 9 MB
// with 7 pets) on every pop-up. Now each picture has its own key and only the selected one is read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bootBackground, FakeBrowser, setBrowserLanguages } from './helpers/fake-browser.ts';
import { loadAsPage, loadSource } from './helpers/load-source.ts';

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
  setBrowserLanguages();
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
  assert.deepEqual(fake.store.customPets, [], 'the old list is empty');
  assert.equal(fake.store['pet:alpha'], picture('A'));
  assert.deepEqual((fake.store.petIndex as { id: string }[]).map((m) => m.id), ['alpha', 'bravo']);
});

const customOnes = (pets: { manifest: { id: string }; sheetUrl: string; builtin: boolean }[]) =>
  pets.filter((p) => !p.builtin).map((p) => [p.manifest.id, p.sheetUrl]);

/** Every write fails, like a disk that is full or a browser that is closing, until it returns true. */
function refuseWrites(fake: FakeBrowser): { allow: () => void } {
  const local = fake.chrome.storage.local;
  const set = local.set;
  let refusing = true;
  local.set = async (obj: Record<string, unknown>) => {
    if (refusing) throw new Error('Resource::kQuotaBytes quota exceeded');
    return set(obj);
  };
  return { allow: () => (refusing = false) };
}

// Codex review on PR #18: moving a picture used to copy it first and shorten the old list after,
// so for a moment storage needed room for it twice. With less room than one picture the move
// failed, and the selected pet turned into Pip on every pop-up while Settings still listed it.
test('upgrading with less free space than one picture moves every pet and keeps the chosen one', async () => {
  const fake = useFake();
  fake.store.customPets = [pet('alpha'), pet('bravo')];
  fake.quotaBytes = fake.bytesInUse() + 100; // 100 bytes free; one picture is 100 KB
  const shown = await storage.getPet('bravo');
  assert.equal(shown.manifest.id, 'bravo', 'not Pip');
  assert.equal(shown.sheetUrl, picture('B'));
  assert.deepEqual(fake.store.customPets, [], 'the old list is empty');
  assert.equal(fake.store['pet:alpha'], picture('A'));
  assert.equal(fake.store['pet:bravo'], picture('B'));
  assert.deepEqual((fake.store.petIndex as { id: string }[]).map((m) => m.id), ['alpha', 'bravo']);
  assert.ok(fake.bytesInUse() <= fake.quotaBytes);
});

test('if storage refuses every write, old pets still show everywhere, and move once it accepts', async () => {
  const fake = useFake();
  fake.store.customPets = [pet('alpha'), pet('bravo')];
  const before = structuredClone(fake.store);
  const writes = refuseWrites(fake);
  assert.equal((await storage.getPet('bravo')).sheetUrl, picture('B'), 'the pop-up and the popup still show it');
  assert.equal((await storage.getPet('alpha')).sheetUrl, picture('A'));
  assert.deepEqual(customOnes(await storage.getPets()), [['alpha', picture('A')], ['bravo', picture('B')]], 'Settings lists each once');
  assert.deepEqual(fake.store, before, 'nothing half-moved');

  writes.allow(); // the next pop-up tries again
  assert.equal((await storage.getPet('bravo')).sheetUrl, picture('B'));
  assert.deepEqual(fake.store.customPets, []);
  assert.deepEqual((fake.store.petIndex as { id: string }[]).map((m) => m.id), ['alpha', 'bravo']);
});

test('a browser closed in the middle of the move loses no pet and never shows Pip instead', async () => {
  const fake = useFake();
  fake.store.customPets = [pet('alpha'), pet('bravo'), pet('charlie')];
  const local = fake.chrome.storage.local;
  const set = local.set;
  let writes = 0;
  local.set = async (obj: Record<string, unknown>) => {
    if (++writes > 1) throw new Error('the browser is closing');
    return set(obj);
  };
  await storage.getPet('alpha'); // the first write goes through, then the browser closes
  for (const [id, letter] of [['alpha', 'A'], ['bravo', 'B'], ['charlie', 'C']]) {
    assert.equal((await storage.getPet(id)).sheetUrl, picture(letter), `${id} still shows`);
    assert.equal(
      Object.keys(fake.store).filter((k) => k === `pet:${id}`).length +
        ((fake.store.customPets as { manifest: { id: string } }[]).filter((p) => p.manifest.id === id).length),
      1,
      `${id} is stored exactly once`,
    );
  }
  assert.deepEqual(customOnes(await storage.getPets()).map(([id]) => id), ['alpha', 'bravo', 'charlie']);

  local.set = set; // the browser starts again
  await storage.getPets();
  assert.deepEqual(fake.store.customPets, [], 'the move finished');
  assert.deepEqual((fake.store.petIndex as { id: string }[]).map((m) => m.id), ['alpha', 'bravo', 'charlie']);
});

// The old list keeps the copy it had; a pet imported again with the same name is the newer one.
test('a pet still waiting in the old list never replaces a newer import with the same name', async () => {
  const fake = useFake();
  fake.store.customPets = [pet('alpha'), { ...pet('bravo'), sheetUrl: 'data:image/webp;base64,OLD' }];
  fake.store.petIndex = [manifestFor('bravo')];
  fake.store['pet:bravo'] = picture('B');
  assert.equal((await storage.getPet('bravo')).sheetUrl, picture('B'));
  assert.equal(fake.store['pet:bravo'], picture('B'));
  assert.deepEqual(fake.store.customPets, []);
  assert.deepEqual((fake.store.petIndex as { id: string }[]).map((m) => m.id).sort(), ['alpha', 'bravo']);
});

type Local = FakeBrowser['chrome']['storage']['local'];

/**
 * One more pop_OUT page (the background, the popup, Settings) with its own copy of storage.ts. It
 * shares the fake browser's storage and Node's Web Locks with the other pages, like a real page.
 * `local` replaces some of its storage calls, to make that page slow or close it.
 */
function openPage(fake: FakeBrowser, local: Partial<Local> = {}): Promise<typeof storage> {
  const chrome = fake.chrome;
  return loadAsPage('src/shared/storage.ts', {
    ...chrome,
    storage: { ...chrome.storage, local: { ...chrome.storage.local, ...local } },
  });
}

/** Let the pages run until `ready` says so (they only wait on promises). */
async function until(ready: () => boolean | Promise<boolean>): Promise<void> {
  for (let i = 0; i < 1000 && !(await ready()); i++) await new Promise((r) => setImmediate(r));
  assert.ok(await ready(), 'the pages got there');
}

const listed = async (page: typeof storage) => customOnes(await page.getPets()).map(([id]) => id);

// The first pop-up after an update can come while the popup is open: two pages move the old list
// at once. One read the index before the other wrote, so its write put back a stale copy; if it
// landed between the other's last step and its removal of the old list, "yankee" was in no list,
// its picture still taking room, and showed as Pip. Found by the verifier of PR #18.
test('two pages moving the old list at once lose no pet, even if one closes halfway', { timeout: 10_000 }, async () => {
  const fake = useFake();
  fake.store.customPets = [pet('xray'), pet('yankee')];
  const real = fake.chrome.storage.local as Local;
  // The popup is slow: its first write lands only when the test says so. Then it is closed.
  let land: (() => Promise<void>) | undefined;
  let popupOpen = true;
  const closed = () => Promise.reject(new Error('the page is closed'));
  const popup = await openPage(fake, {
    get: (keys) => (popupOpen ? real.get(keys) : closed()),
    set: (obj) =>
      popupOpen
        ? new Promise((done, fail) => (land = () => real.set(obj).then(done, fail).finally(() => (popupOpen = false))))
        : closed(),
  });
  // The background lets the popup's write land at the worst moment: just before removing the old list.
  const background = await openPage(fake, { remove: async (keys) => (await land?.(), real.remove(keys)) });

  const shown = background.getPet('yankee');
  const popupShown = popup.getPet('xray').catch(() => 'closed');
  assert.equal((await shown).manifest.id, 'yankee');
  await land?.(); // if it hasn't landed yet, it lands now, after the background is done
  popupOpen = false;
  await popupShown;

  const later = await openPage(fake); // the next pop-up, or Settings
  assert.equal((await later.getPet('yankee')).sheetUrl, picture('Y'), 'yankee, not Pip');
  assert.equal((await later.getPet('xray')).sheetUrl, picture('X'));
  assert.deepEqual(await listed(later), ['xray', 'yankee'], 'Settings lists both, once each');
});

// Settings importing a pet while the background moves the old list: the background read the index
// before the import, then wrote it back without the new pet, whose picture stayed in no list.
test('a pet imported while another page moves the old list is kept', { timeout: 10_000 }, async () => {
  const fake = useFake();
  fake.store.customPets = [pet('xray'), pet('yankee')];
  const real = fake.chrome.storage.local as Local;
  // The background is slow: its first write waits until the test lets it through.
  let letThrough: (() => void) | undefined;
  const background = await openPage(fake, {
    set: async (obj) => {
      if (!letThrough) await new Promise<void>((r) => (letThrough = r));
      return real.set(obj);
    },
  });
  let imported = false;
  const settings = await openPage(fake, {
    set: async (obj) => {
      await real.set(obj);
      if ('pet:zulu' in obj) imported = true;
    },
  });

  const moving = background.getPet('yankee');
  await until(() => !!letThrough); // the background has read the index and is about to write
  const importing = settings.addCustomPet(pet('zulu'));
  // Its write goes once the import is saved, or once Settings waits for its turn (the fix).
  await until(async () => imported || !!(await navigator.locks.query()).pending?.length);
  letThrough!();
  await Promise.all([moving, importing]);

  assert.deepEqual(await listed(await openPage(fake)), ['xray', 'yankee', 'zulu']);
  assert.equal(fake.store['pet:zulu'], picture('Z'));
});

test('without Web Locks in the browser, pets still move and imports still save', async () => {
  const fake = useFake();
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!;
  Object.defineProperty(globalThis, 'navigator', { value: { language: 'en' }, configurable: true });
  try {
    fake.store.customPets = [pet('alpha')];
    await storage.addCustomPet(pet('bravo'));
    assert.deepEqual(customOnes(await storage.getPets()).map(([id]) => id), ['alpha', 'bravo']);
    await storage.removeCustomPet('alpha');
    assert.deepEqual(customOnes(await storage.getPets()).map(([id]) => id), ['bravo']);
  } finally {
    Object.defineProperty(globalThis, 'navigator', saved);
  }
});

test('an import that does not fit changes nothing, not even a stray picture', async () => {
  const fake = useFake();
  await storage.addCustomPet(pet('alpha'));
  const before = structuredClone(fake.store);
  // Room for the picture under its key, but not for its index entry too.
  fake.quotaBytes = fake.bytesInUse() + Buffer.byteLength('pet:bravo') + JSON.stringify(picture('B')).length;
  await assert.rejects(storage.addCustomPet(pet('bravo')), /quota/i);
  assert.deepEqual(fake.store, before);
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

// "Café" and "Cafe" make the same id, and so do all names made only of emoji: importing the second
// one threw the first away.
test('a new pet never replaces another one whose name makes the same id', async () => {
  useFake();
  const names = ['Cafe', 'Café', '🦊', '🐼', 'pip'];
  for (const name of names) await storage.addCustomPet(pet(name));
  const mine = async () => (await storage.getPets()).filter((p) => !p.builtin);
  assert.deepEqual((await mine()).map((p) => p.manifest.name), names);
  assert.equal(new Set((await mine()).map((p) => p.manifest.id)).size, names.length);

  // The same pet again is an update, in the place it had, whatever id it got the first time.
  const before = (await mine()).find((p) => p.manifest.name === 'Café')!;
  const accentApart = 'Cafe\u0301';
  await storage.addCustomPet({ ...pet(accentApart), sheetUrl: picture('Z') });
  const after = (await mine()).filter((p) => p.manifest.id === before.manifest.id);
  assert.equal((await mine()).length, names.length);
  assert.equal(after[0].sheetUrl, picture('Z'));
});

test('two imports at the same moment do not take the same id', async () => {
  useFake();
  await Promise.all(['Cafe', 'Café', 'CAFÉ'].map((name) => storage.addCustomPet(pet(name))));
  const mine = (await storage.getPets()).filter((p) => !p.builtin);
  assert.deepEqual(mine.map((p) => p.manifest.name).sort(), ['CAFÉ', 'Cafe', 'Café'].sort());
});
