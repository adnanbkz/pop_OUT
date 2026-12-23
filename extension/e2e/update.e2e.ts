// What people already had, opened by this version in a real browser: the storage of the real 0.3.0
// (tests/fixtures/storage-0.3.0.json, see tests/update.test.ts) and the pets of 0.2.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { k, startBrowser, waitFor, YOUTUBE, type Browser } from './browser.ts';

let b: Browser;
before(async () => {
  b = await startBrowser();
});
after(() => b?.close());

const { store: old, now: then } = JSON.parse(readFileSync(new URL('../tests/fixtures/storage-0.3.0.json', import.meta.url), 'utf8')) as {
  now: number;
  store: Record<string, any>;
};

test('the storage of 0.3.0: the session goes on, the pet speaks, and every page opens', async () => {
  const { incognitoTipHidden: _, welcomed: __, ...rest } = structuredClone(old);
  const moved = Date.now() - then;
  for (const field of ['since', 'lastTick', 'startedAt', 'checkAt']) rest.session[field] += moved;
  await b.clean(rest);
  const popup = await b.popup();
  assert.equal(await popup.textContent('h1'), 'Tema 13');
  assert.equal(await popup.getAttribute('.home-pet .pet', 'aria-label'), 'Kuma');

  const page = await b.open(YOUTUBE);
  await page.bringToFront();
  await waitFor('off the task', b.state, (s) => s.session?.status === 'distracted');
  await b.nudgeNow();
  await b.bubbleOn(page);
  assert.equal((await b.state()).session.totalNudges, 2);

  const settings = await b.settings('profiles');
  const names = await settings.$$eval('.side-item b', (els) => els.map((e) => e.textContent));
  assert.deepEqual(names, ['Trabajo', 'Código', 'Oposición']);
  await settings.click(k('profile:mine-lx1'));
  await settings.waitForSelector(k('sites:boe.es'));
  await settings.click(k('tab:pets'));
  await settings.waitForSelector(k('pet:luna'));
  assert.equal(await settings.textContent('.pet-info h1'), 'Kuma');
  await settings.click(k('tab:diary'));
  await settings.waitForSelector('.week');
  await b.send({ type: 'stop' });
  assert.deepEqual(b.errors, []);
  for (const p of [popup, page, settings]) await p.close();
});

// People coming from 0.2 have their pets in one "customPets" list, moved to one key per pet on first
// use. The background, the popup and Settings can all start that at once; they take turns (the
// browser's Web Locks), and no pet is lost or shown as another.
test('pets saved by 0.2 move over when the background, the popup and Settings start together', async () => {
  const sheetUrl = `data:image/png;base64,${readFileSync(new URL('../../pets/atlas/kuma.png', import.meta.url)).toString('base64')}`;
  const rows = { idle: 0, happy: 1, alert: 2, annoyed: 3, celebrate: 4 };
  const oldPet = (id: string, name: string) => ({
    manifest: { format: 1, id, name, sheet: 'sprites.webp', frameWidth: 256, frameHeight: 256, frames: 4, fps: 6, rows },
    sheetUrl,
    builtin: false,
  });
  await b.clean({ customPets: [oldPet('oldie', 'Oldie'), oldPet('elder', 'Elder')], settings: { petId: 'elder', lang: 'en' } });
  assert.equal(await b.ctx.serviceWorkers()[0].evaluate(() => typeof navigator.locks?.request), 'function', 'the background can take its turn');

  const page = await b.open('https://www.youtube.com/watch?v=upgrade');
  await page.bringToFront();
  const [, settings, popup] = await Promise.all([b.send({ type: 'test-pop' }), b.settings('pets'), b.popup()]);
  const names = () => settings.$$eval('.face .cut', (els) => els.map((e) => e.textContent));
  const listed = await waitFor('Settings to list them', names, (n) => n.includes('Oldie') && n.includes('Elder'));
  assert.equal(listed.length, 122, 'once each');
  assert.equal(await popup.getAttribute('.home-pet .pet', 'aria-label'), 'Elder');
  const { store } = await b.state();
  assert.deepEqual(store.petIndex.map((m: { id: string }) => m.id), ['oldie', 'elder']);
  assert.deepEqual([typeof store['pet:oldie'], typeof store['pet:elder']], ['string', 'string']);
  assert.ok(!store.customPets?.length);
  assert.deepEqual(b.errors, []);
  for (const p of [page, settings, popup]) await p.close();
});
