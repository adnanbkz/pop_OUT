// The Settings page, in a real browser.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { k, popupFits, sleep, startBrowser, tooWide, unnamed, waitFor, type Browser } from './browser.ts';

let b: Browser;
before(async () => {
  b = await startBrowser();
});
after(() => b?.close());

const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    return el === document.body ? 'the page' : (el.dataset.k ?? el.getAttribute('aria-label') ?? el.textContent);
  });
const presetOf = async (id: string) => (await b.state()).settings.presets.find((p: { id: string }) => p.id === id);

// EXT-U5: on install, Settings opened straight into dense settings with no "start here".
test('Settings welcomes you on first run, until you dismiss it', async () => {
  let page = await b.settings();
  await page.waitForSelector('.welcome');
  assert.match((await page.textContent('.welcome')) ?? '', /Pin me to the toolbar/);
  await page.focus(k('got-it')); // with the keyboard
  await page.keyboard.press('Enter');
  assert.equal(await page.isVisible('.welcome'), false);
  // EXT-U1 (round 2): the keyboard moves on instead of falling back to the page.
  assert.equal(await focused(page), 'tab:pets');
  await page.close();
  page = await b.settings();
  await page.waitForSelector(k('pet-search'));
  assert.equal(await page.isVisible('.welcome'), false, 'gone for good');
  await page.close();
});

test('the four sections have an address of their own, and the Back button goes through them', async () => {
  await b.clean();
  const page = await b.settings('profiles');
  assert.equal(await page.title(), 'Profiles · pop_OUT');
  await page.click(k('tab:diary'));
  await waitFor('the diary', () => page.title(), (t) => t === 'Diary · pop_OUT');
  assert.equal(await page.getAttribute(k('tab:diary'), 'aria-current'), 'page');
  await page.goBack();
  await waitFor('the profiles', () => page.title(), (t) => t === 'Profiles · pop_OUT');
  await page.close();
});

test('every control in Settings and the popup has a name, and nothing sticks out in any language', async () => {
  const long = 'Entwicklungsumgebungskonfigurationsdateien für das Projekt';
  for (const lang of ['en', 'zh', 'es', 'ar', 'fr']) {
    await b.clean({ settings: { lang }, tasks: [{ id: 'a', text: long, day: '2020-01-01', status: 'open', focusedMs: 0, sessions: 0 }] });
    for (const view of ['pets', 'profiles', 'diary', 'settings']) {
      const page = await b.settings(view);
      await sleep(150);
      assert.deepEqual(await unnamed(page), [], `${lang} ${view}`);
      for (const width of [1200, 700, 380]) {
        await page.setViewportSize({ width, height: 800 });
        assert.deepEqual(await tooWide(page), [], `${lang} ${view} at ${width} px`);
      }
      await page.close();
    }
    const popup = await b.popup();
    assert.deepEqual(await unnamed(popup), [], `${lang} popup`);
    assert.deepEqual(await tooWide(popup), [], `${lang} popup`);
    await popupFits(popup, lang);
    await popup.close();
  }
});

// EXT-U6: shortcuts to open pop_OUT and to pause, listed with the keys the browser really uses.
// The second click of a double one is dropped only when it falls on something else (see session.e2e.ts).
test('a switch clicked twice by its words goes on and off, also when the words change with it', async () => {
  await b.clean({ settings: { lang: 'en', theme: 'paper' }, welcomed: true });
  const page = await b.settings('settings');
  const words = page.locator('label.line', { has: page.locator(k('auto')) }).locator('b');
  const press = async (count: number) => {
    const at = (await words.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down({ clickCount: count });
    await page.mouse.up({ clickCount: count });
  };
  const theme = async () => (await b.state()).settings.theme;
  await press(1);
  await waitFor('on', theme, (t) => t === 'auto');
  await words.evaluate((el) => (el.textContent = 'Other words'));
  // The keyboard on something else in between is not a click of the mouse.
  await page.focus(k('tab:settings'));
  await page.keyboard.press('Enter');
  await press(2);
  await waitFor('off again', theme, (t) => t !== 'auto');
  await page.close();
});

test('Settings lists the keyboard shortcuts and where to change them', async () => {
  await b.clean();
  const page = await b.settings('settings');
  await page.waitForSelector('.keys dt');
  const names = await page.$$eval('.keys dt', (dts) => dts.map((d) => d.textContent));
  assert.deepEqual(names, ['Open pop_OUT', 'Pause or carry on', 'Move to the buttons of your pet’s bubble']);
  // Chrome writes them in the language of the computer.
  const keys = async () => (await page.$$eval('.keys dd', (dds) => dds.map((d) => d.querySelector('kbd')?.textContent ?? ''))).map((v) => v.replace('Mayús', 'Shift'));
  // The browser gives the extension every key it suggests, on each system (Alt+Shift+P was taken
  // by "Create new tab group" on Linux and Windows, so it stayed unset there). A Mac writes the
  // keys with its own symbols, and uses Control+Shift: Option+Shift types characters there.
  const mac = process.platform === 'darwin';
  assert.deepEqual(await keys(), mac ? ['⌃⇧O', '⌃⇧K', '⌃⇧J'] : ['Alt+Shift+O', 'Alt+Shift+K', 'Alt+Shift+J']);
  assert.equal(await page.isVisible(k('keys')), true);

  // If the browser or another extension already has a shortcut's keys, the browser leaves it
  // unset. Settings must say so plainly and say how to set it, not just leave a blank.
  await page.evaluate(() => {
    const getAll = chrome.commands.getAll.bind(chrome.commands);
    Object.assign(chrome.commands, {
      getAll: async () => (await getAll()).map((c) => (c.name === 'focus-pet' ? { ...c, shortcut: '' } : c)),
    });
  });
  await page.getByRole('button', { name: 'Español' }).click(); // draws the page again, in Spanish
  await waitFor('the Spanish shortcuts', () => page.locator('.keys dt').first().textContent(), (text) => text === 'Abrir pop_OUT');
  assert.equal((await keys())[2], '', 'no key shown for it');
  assert.match((await page.locator('.keys dd').nth(2).textContent()) ?? '', /sin asignar/);
  assert.match((await page.textContent('#view')) ?? '', /«sin asignar».*otra extensión/);
  assert.equal(await page.isVisible(k('keys')), true, 'and the way to set it');

  // Firefox reports the manifest's words. On a Mac, "MacCtrl+Shift+O" is shown as the keys to
  // press, the same as Chrome shows them there.
  await page.evaluate(() => {
    Object.assign(chrome.runtime, { getPlatformInfo: async () => ({ os: 'mac', arch: 'arm', nacl_arch: 'arm' }) });
    Object.assign(chrome.commands, {
      getAll: async () => [
        { name: '_execute_action', shortcut: 'MacCtrl+Shift+O' },
        { name: 'toggle-pause', shortcut: 'MacCtrl+Shift+K' },
        { name: 'focus-pet', shortcut: 'MacCtrl+Shift+J' },
      ],
    });
  });
  await page.getByRole('button', { name: 'English' }).click(); // draws the page again
  await waitFor('the Mac keys', keys, (v) => v.join(' ') === '⌃⇧O ⌃⇧K ⌃⇧J');
  assert.doesNotMatch((await page.textContent('#view')) ?? '', /not set/);
  await page.close();
});

// EXT-19: what was typed used to vanish when the language changed or the tab was closed.
test('the lists of a profile save themselves, warn about a broken entry and never lose what is typed', async () => {
  await b.clean();
  const page = await b.settings('profiles');
  const good = page.locator('[data-side="sites"]');
  const field = page.locator(k('sites-new'));
  await field.fill('docs.*.com');
  await field.press('Enter');
  await page.waitForSelector('[data-side="sites"] [role="alert"]');
  assert.match((await good.locator('[role="alert"]').textContent()) ?? '', /docs\.\*\.com/);
  assert.equal(await field.inputValue(), 'docs.*.com', 'still there, to correct it');
  await field.fill('https://example.org/course/');
  await field.press('Enter');
  await waitFor('the new site', () => presetOf('work'), (p) => p?.sites.includes('example.org/course'));
  assert.equal(await good.locator('[role="alert"]').count(), 0);
  assert.equal(await focused(page), 'sites-new', 'ready for the next one');

  // Half typed, and the page is drawn again because the language changed elsewhere.
  await field.pressSequentially('wikip');
  await b.set({ settings: { ...(await b.state()).settings, lang: 'es' } });
  await waitFor('the Spanish page', () => page.title(), (t) => t === 'Perfiles · pop_OUT');
  assert.equal(await field.inputValue(), 'wikip');
  assert.equal(await focused(page), 'sites-new');

  // A site can only be on one of the two lists.
  const bad = page.locator(k('blocked-new'));
  await bad.fill('example.org/course');
  await bad.press('Enter');
  const preset = await waitFor('the site on the other list', () => presetOf('work'), (p) => p?.blocked.includes('example.org/course'));
  assert.ok(!preset.sites.includes('example.org/course'));
  await page.close();
});

test('a deleted profile is forgotten everywhere, and the last one stays', async () => {
  await b.clean({
    lastPreset: 'secret-plan-1',
    settings: {
      presets: [
        { id: 'work', name: 'Work', emoji: '', sites: ['github.com'], blocked: [], askUnlisted: true, countOutsideBrowser: false },
        { id: 'secret-plan-1', name: 'Secret plan', emoji: '', sites: [], blocked: [], askUnlisted: true, countOutsideBrowser: false },
      ],
    },
    tasks: [{ id: 'a', text: 'Write', day: '2026-01-01', status: 'open', focusedMs: 0, sessions: 1, presetId: 'secret-plan-1', goalMin: 25 }],
  });
  const page = await b.settings('profiles');
  await page.click(k('profile:secret-plan-1'));
  await page.click(k('delete'));
  await page.locator('dialog').getByRole('button', { name: 'Delete' }).click();
  const { store } = await waitFor('it to be gone', () => b.state(), (s) => !JSON.stringify(s.store).includes('secret'));
  assert.equal(store.tasks[0].text, 'Write', 'the task itself stays');
  assert.equal(store.tasks[0].goalMin, 25);
  await waitFor('the last one can not be deleted', () => page.isDisabled(k('delete')), Boolean);
  await page.close();
});

test('the popup falls back to the first profile when the last one was deleted', async () => {
  await b.clean({ lastPreset: 'deleted-preset' });
  const popup = await b.popup();
  assert.equal(await popup.inputValue(k('profile')), 'work');
  assert.equal(await popup.isEnabled(k('start')), true);
  await popup.close();
});

test('the pets: all of them at once from one small picture, groups, search and the keyboard', async () => {
  await b.clean();
  const pictures = new Set<string>();
  const note = (request: { url(): string }) => {
    if (/\/art\/.*\.png$/.test(request.url())) pictures.add(request.url().split('/').pop() as string);
  };
  b.ctx.on('request', note);
  const page = await b.settings('pets');
  const names = () => page.$$eval('.face .cut', (els) => els.map((e) => e.textContent));
  await waitFor('the shelf', names, (n) => n.length === 123);
  await sleep(500);
  b.ctx.off('request', note);
  // Of the pet it shows, its three forms; of the other 119, nothing but their place in faces.png.
  const asked = ['faces.png', 'icons.png', 'pip-2.png', 'pip-3.png', 'pip.png', 'place-paper.png'];
  assert.deepEqual([...pictures].sort(), asked, 'not 120 pictures');
  assert.equal(await page.locator('.forms > .all > *').count(), 3, 'its three forms');

  // The keyboard stays on what it pressed, though the page is drawn again.
  await page.getByRole('button', { name: 'Sea', exact: true }).focus();
  await page.keyboard.press('Enter');
  const sea = await waitFor('the sea pets', names, (n) => n.length < 60);
  assert.ok(sea.length > 5);
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Sea');
  await page.getByRole('button', { name: 'All', exact: true }).click();

  await page.fill(k('pet-search'), 'KÚM');
  await waitFor('one pet', names, (n) => n.join() === 'Kuma');
  await page.focus(k('pet:kuma'));
  await page.keyboard.press('Enter');
  assert.equal(await focused(page), 'pet:kuma');
  assert.equal(await page.textContent('.pet-info h1'), 'Kuma');
  assert.notEqual((await b.state()).settings?.petId, 'kuma', 'looking is not choosing');
  await page.click(k('choose'));
  await waitFor('Kuma chosen', () => b.state(), (s) => s.settings?.petId === 'kuma');
  await page.waitForSelector('.with-you');
  for (const what of ['pat', 'trick']) await page.click(k(what));
  await page.fill(k('pet-search'), 'nothing like this');
  await waitFor('no pets', names, (n) => n.length === 0);
  assert.ok(await page.textContent('.faces .muted'), 'and it says so');
  await page.close();
});

test('the food, the clothes and a game: what is bought is seen on the pet, and a session closes the games', async () => {
  await b.clean({ purse: { coins: 100, owned: [], outfits: {}, fed: {} } });
  const page = await b.settings('pets');
  await page.click(k('feed'));
  await page.click(k('food:rice'));
  await waitFor('it is paid', () => b.state(), (s) => s.store.purse?.coins === 90);
  await page.getByRole('button', { name: 'Clothes', exact: true }).click();
  await page.click(k('wear:beanie'));
  await waitFor('it is worn', () => b.state(), (s) => s.store.purse?.outfits.pip?.head === 'beanie');
  const look = () => page.locator('.pet-card .pet').evaluate((el) => (el as HTMLElement).style.backgroundImage);
  await waitFor('it is seen', look, (picture) => picture.startsWith('url("data:image/png'));
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  for (const game of ['sudoku', 'checkers', 'chess', 'rare']) {
    await page.click(k(`game:${game}`));
    assert.deepEqual([await unnamed(page), await tooWide(page)], [[], []], game);
    await page.click(k('games'));
  }
  await b.send({ type: 'start', presetId: 'work', task: 'x', goalMin: 25 });
  await page.waitForSelector('.play-wait');
  assert.equal(await page.locator(k('game:chess')).count(), 0);
  await b.send({ type: 'stop' });
  await page.waitForSelector(k('game:chess'));
  await page.close();
});

/** A picture made on the spot: 4 columns and 5 rows of 256 px, as an image AI gives it. */
async function sheetOf(page: Page, kind: 'painted' | 'pixels'): Promise<Buffer> {
  const png = await page.evaluate(async (kind) => {
    const c = new OffscreenCanvas(1024, 1280);
    const g = c.getContext('2d')!;
    let seed = 1;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    if (kind === 'pixels') {
      // 16 px blocks of flat colour, with transparent gaps.
      const palette = ['#1b1b3a', '#f2c14e', '#f78154', '#4d9078', '#b4436c', '#ffffff'];
      for (let y = 0; y < 1280; y += 16) {
        for (let x = 0; x < 1024; x += 16) {
          const n = (x * 7 + y * 13 + ((x * y) >> 9)) % 9;
          if (n >= palette.length) continue; // transparent
          g.fillStyle = palette[n];
          g.fillRect(x, y, 16, 16);
        }
      }
    } else {
      for (let at = 0; at < 20; at++) {
        const x = (at % 4) * 256 + 128;
        const y = Math.floor(at / 4) * 256 + 140;
        const shade = g.createRadialGradient(x - 30, y - 30, 10, x, y, 100);
        shade.addColorStop(0, `hsl(${at * 15} 80% 75%)`);
        shade.addColorStop(1, `hsl(${at * 15 + 30} 70% 35%)`);
        g.fillStyle = shade;
        g.beginPath();
        g.ellipse(x, y, 95, 100, 0, 0, Math.PI * 2);
        g.fill();
        for (let i = 0; i < 2500; i++) {
          const a = rnd() * Math.PI * 2;
          const d = rnd() * 90;
          g.fillStyle = `rgba(${(rnd() * 255) | 0},${(rnd() * 255) | 0},${(rnd() * 255) | 0},0.35)`;
          g.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, 3, 3);
        }
      }
    }
    const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary);
  }, kind);
  return Buffer.from(png, 'base64');
}

const ROWS = { idle: 0, happy: 1, alert: 2, annoyed: 3, celebrate: 4 };

// EXT-14: the Kuma sheet (a 949 KB PNG) used to take 1.3 MB of storage; the 8th import filled it.
test('a pet you bring is stored as a small WebP with 192 px cells, lives here, and leaves for good', async () => {
  await b.clean();
  const page = await b.settings('pets');
  const buffer = await sheetOf(page, 'painted');
  assert.ok(buffer.length > 1_000_000, `a big input (${buffer.length} bytes)`);
  await page.click(k('bring'));
  await page.click(k('bring-it'));
  assert.ok(await waitFor('what is missing', () => page.locator('dialog [role="status"]').last().textContent(), Boolean));
  await page.locator('dialog input[type="file"]').first().setInputFiles({ name: 'Blobby.png', mimeType: 'image/png', buffer });
  await page.click(k('bring-it'));
  await waitFor('Blobby', () => page.textContent('.pet-info h1'), (t) => t === 'Blobby');
  assert.equal((await b.state()).settings.petId, 'blobby', 'it comes with you');

  const stored = await b.probe.evaluate(async () => ({
    sheet: (await chrome.storage.local.get('pet:blobby'))['pet:blobby'] as string,
    bytes: await chrome.storage.local.getBytesInUse('pet:blobby'),
    index: (await chrome.storage.local.get('petIndex')).petIndex as { frameWidth: number }[],
  }));
  assert.match(stored.sheet, /^data:image\/webp;base64,/);
  assert.ok(stored.bytes < 400_000, `stored ${stored.bytes} bytes`);
  assert.equal(stored.index[0].frameWidth, 192);

  await page.focus(k('remove'));
  await page.keyboard.press('Enter');
  assert.match((await page.textContent('dialog')) ?? '', /Blobby/, 'it asks first');
  await page.locator('dialog').getByRole('button', { name: 'Remove' }).click();
  await waitFor('the picture to go', () => b.probe.evaluate(() => chrome.storage.local.getBytesInUse('pet:blobby')), (n) => n === 0);
  await waitFor('the first pet again', () => page.textContent('.pet-info h1'), (t) => t === 'Pip');
  await page.close();
});

// EXT-U3: imported pixel art was saved as lossy WebP, which smeared its hard edges.
test('a pixel-art pet is stored lossless: every pixel as drawn', async () => {
  await b.clean();
  const page = await b.settings('pets');
  const buffer = await sheetOf(page, 'pixels');
  const manifest = { format: 1, id: 'pixie', name: 'Pixie', sheet: 'sprites.png', frameWidth: 256, frameHeight: 256, frames: 4, fps: 6, rows: ROWS, pixelated: true };
  await page.click(k('bring'));
  const files = page.locator('dialog input[type="file"]');
  await files.first().setInputFiles({ name: 'sprites.png', mimeType: 'image/png', buffer });
  await files.nth(1).setInputFiles({ name: 'pet.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(manifest)) });
  await page.click(k('bring-it'));
  await waitFor('Pixie', () => page.textContent('.pet-info h1'), (t) => t === 'Pixie');
  const sheet = (await b.state()).store['pet:pixie'] as string;
  assert.match(sheet, /^data:image\/webp;base64,/);
  // The stored picture against the same hard-edged shrink to 192 px cells, pixel by pixel.
  const result = await page.evaluate(
    async ({ png, sheet }) => {
      const W = 768;
      const H = 960;
      const pixels = async (blob: Blob) => {
        const c = new OffscreenCanvas(W, H);
        const g = c.getContext('2d')!;
        g.imageSmoothingEnabled = false;
        g.drawImage(await createImageBitmap(blob), 0, 0, W, H);
        return g.getImageData(0, 0, W, H).data;
      };
      const want = await pixels(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const stored = await (await fetch(sheet)).blob();
      const got = await pixels(stored);
      let off = 0;
      for (let i = 0; i < want.length; i += 4) {
        if (want[i + 3] === 0 && got[i + 3] === 0) continue; // empty either way
        if ([0, 1, 2, 3].some((n) => want[i + n] !== got[i + n])) off++;
      }
      return { off, bytes: stored.size };
    },
    { png: buffer.toString('base64'), sheet },
  );
  assert.equal(result.off, 0, 'no pixel changed');
  assert.ok(result.bytes < 60_000, `small too: ${result.bytes} bytes`);
  await page.close();
});

test('the diary can be deleted, and the settings stay', async () => {
  const today = new Date();
  const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  await b.clean({
    settings: { petId: 'kuma' },
    totals: { [key]: { focusedMs: 40 * 60_000, sessions: 2, goals: 1, nudges: 1, comebacks: 1 }, '2020-01-01': { focusedMs: 60_000, sessions: 1, goals: 1, nudges: 0, comebacks: 0 } },
    tasks: [{ id: 'a', text: 'Secret done thing', day: key, status: 'done', doneAt: Date.now(), focusedMs: 60_000, sessions: 1 }],
  });
  const popup = await b.popup();
  // EXT-U4 (round 2): Settings says totals are kept 14 days; opening the popup makes sure of it.
  await waitFor('the old day gone', async () => (await b.state()).store.totals, (t) => !!t && !t['2020-01-01'] && !!t[key]);
  await popup.click(k('tab:navDiary'));
  assert.match((await popup.getAttribute('.week', 'aria-label')) ?? '', /: 40 min/);
  const page = await b.settings('diary');
  await page.click(k('forget'));
  await page.locator('dialog').getByRole('button', { name: 'Delete my diary' }).click();
  const { store } = await waitFor('the diary gone', () => b.state(), (s) => !s.store.totals);
  assert.doesNotMatch(JSON.stringify(store), /Secret done thing/);
  assert.equal(store.settings.petId, 'kuma');
  await waitFor('the popup', () => popup.getAttribute('.week', 'aria-label'), (t) => !/: 40 min/.test(t ?? ''));
  await popup.close();
  await page.close();
  assert.deepEqual(b.errors, []);
});
