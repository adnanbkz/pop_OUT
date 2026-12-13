// End-to-end test: the built Chrome extension (dist/chrome) in a real headless Chromium.
// Run with `npm run build && npm run test:e2e` (first time: `npx playwright install chromium`).
//
// No network: every web page is a tiny fake page served by Playwright itself.
// Traps this avoids:
// - The Settings tab that opens on install can interrupt the first navigation, so we wait for it.
// - Chromium reports the real computer's idle state, so a machine nobody is touching would read
//   as "Away". We set the idle threshold to 4 h and also stub the check in the background.
// - The background sleeps when it has nothing to do, so the test reads the session from an
//   extension page instead of waiting on the background.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type BrowserContext, type Page, type Worker } from 'playwright';

const EXT = fileURLToPath(new URL('../dist/chrome', import.meta.url));
const GITHUB = 'https://github.com/adnanbkz/pop_OUT';
const YOUTUBE = 'https://www.youtube.com/watch?v=1';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let ctx: BrowserContext;
let profile: string;
let extId: string;
/** An extension page kept in a background tab, used to read the extension's state. */
let probe: Page;
const pageErrors: string[] = [];

/** The real idle state of the machine running the test must not matter. */
async function stubIdle(sw: Worker): Promise<void> {
  await sw.evaluate(() => {
    chrome.idle.queryState = async () => 'active';
  });
}

async function state() {
  return probe.evaluate(async () => ({
    session: (await chrome.storage.local.get('session')).session ?? null,
    settings: (await chrome.storage.local.get('settings')).settings ?? null,
    badge: await chrome.action.getBadgeText({}),
    alarms: (await chrome.alarms.getAll()).map((a) => a.name).sort(),
  }));
}

/** Poll until `check` passes or the time runs out (the browser works on its own schedule). */
async function waitFor<T>(what: string, read: () => Promise<T>, check: (v: T) => boolean, ms = 10_000): Promise<T> {
  const end = Date.now() + ms;
  let value = await read();
  while (!check(value)) {
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}: ${JSON.stringify(value)}`);
    await sleep(250);
    value = await read();
  }
  return value;
}

async function open(url: string): Promise<Page> {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${url}: ${e.message}`));
  await page.goto(url);
  return page;
}

/** The page's accessibility tree, as a screen reader gets it (closed shadow roots included). */
async function axNodes(page: Page): Promise<{ role: string; name: string }[]> {
  const cdp = await ctx.newCDPSession(page);
  const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as {
    nodes: { ignored: boolean; role?: { value: string }; name?: { value: string } }[];
  };
  await cdp.detach();
  return nodes.filter((n) => !n.ignored).map((n) => ({ role: n.role?.value ?? '', name: n.name?.value ?? '' }));
}

before(async () => {
  profile = mkdtempSync(join(tmpdir(), 'pop-out-e2e-'));
  ctx = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1200, height: 800 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  const fakePage = (title: string) => `<!doctype html><title>${title}</title><h1>${title}</h1>`;
  await ctx.route(/^https?:\/\//, (route) => {
    const host = new URL(route.request().url()).hostname;
    if (/(^|\.)github\.com$/.test(host)) return route.fulfill({ contentType: 'text/html', body: fakePage('Fake GitHub') });
    if (/(^|\.)youtube\.com$/.test(host)) return route.fulfill({ contentType: 'text/html', body: fakePage('Fake YouTube') });
    // A page that forbids every image, like some banking sites: the pet must still be drawn.
    if (host === 'strict.example') {
      return route.fulfill({
        contentType: 'text/html',
        headers: { 'content-security-policy': "img-src 'none'" },
        body: fakePage('Strict page'),
      });
    }
    return route.abort(); // nothing else, ever
  });
  ctx.on('serviceworker', (sw) => void stubIdle(sw).catch(() => {}));
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  await stubIdle(sw);
  extId = new URL(sw.url()).host;
  // Wait for the Settings tab opened on install, then close it.
  const optionsUrl = `chrome-extension://${extId}/options/options.html`;
  const opened = await waitFor('the install tab', async () => ctx.pages().find((p) => p.url() === optionsUrl), Boolean);
  await opened!.close();
  probe = await open(`chrome-extension://${extId}/icons/icon-16.png`);
  await probe.evaluate(() => chrome.storage.local.set({ settings: { idleMinutes: 240 } }));
});

after(async () => {
  await ctx?.close();
  rmSync(profile, { recursive: true, force: true });
});

test('Settings warns about incognito, broken patterns and an empty preset list', async () => {
  const initial = await state();
  const opt = await open(`chrome-extension://${extId}/options/options.html`);
  await opt.waitForSelector('.preset');
  assert.equal(await opt.isVisible('#incognitoTip'), true, 'incognito tip shown when not allowed');
  assert.match((await opt.textContent('#incognitoTip')) ?? '', /incognito|incógnito/i);

  const sites = opt.locator('.preset textarea').first();
  await sites.fill('github.com\ndocs.*.com');
  const warning = opt.locator('.preset .warn').first();
  assert.equal(await warning.isVisible(), true);
  assert.match((await warning.textContent()) ?? '', /docs\.\*\.com/);
  await sites.fill('github.com\nlocalhost:3000');
  assert.equal(await warning.isVisible(), false);

  // Presets save themselves, but never as an empty list.
  while ((await opt.locator('.preset button.danger').count()) > 0) await opt.locator('.preset button.danger').first().click();
  await waitFor('the warning', () => opt.isVisible('#presetError'), Boolean);
  const saved = (await state()).settings?.presets;
  assert.ok(saved === undefined || saved.length >= 1, 'an empty preset list is never saved');
  await opt.close();
  await probe.evaluate((settings) => chrome.storage.local.set({ settings }), initial.settings);
});

// EXT-U5: on install, Settings opened straight into dense settings with no "start here".
test('Settings welcomes you on first run, until you dismiss it', async () => {
  let opt = await open(`chrome-extension://${extId}/options/options.html`);
  await opt.waitForSelector('#welcome:not([hidden])');
  assert.match((await opt.textContent('#welcome')) ?? '', /Pin pop_OUT to the toolbar/);
  await opt.focus('#welcomeDone'); // with the keyboard
  await opt.keyboard.press('Enter');
  assert.equal(await opt.isVisible('#welcome'), false);
  // EXT-U1 (round 2): the keyboard moves on to the settings instead of falling back to the page.
  assert.equal(await opt.evaluate(() => document.activeElement?.id), 'generalTitle');
  await opt.close();
  opt = await open(`chrome-extension://${extId}/options/options.html`);
  await opt.waitForSelector('.preset');
  assert.equal(await opt.isVisible('#welcome'), false, 'gone for good');
  await opt.close();
});

// EXT-U6: shortcuts to open pop_OUT and to pause, listed with the keys the browser really uses.
test('Settings lists the keyboard shortcuts and where to change them', async () => {
  const initial = await state();
  const opt = await open(`chrome-extension://${extId}/options/options.html`);
  await opt.waitForSelector('#shortcuts:not([hidden])');
  const names = await opt.$$eval('#shortcutList dt', (dts) => dts.map((d) => d.textContent));
  assert.deepEqual(names, ['Open pop_OUT', 'Pause or resume the timer', "Move to your pet's buttons when it pops out"]);
  const keys = () => opt.$$eval('#shortcutList dd', (dds) => dds.map((d) => d.querySelector('kbd')?.textContent ?? ''));
  // The browser gives the extension every key it suggests, on each system (Alt+Shift+P was taken
  // by "Create new tab group" on Linux and Windows, so it stayed unset there). A Mac writes the
  // keys with its own symbols, and uses Control+Shift: Option+Shift types characters there.
  const mac = process.platform === 'darwin';
  assert.deepEqual(await keys(), mac ? ['⌃⇧O', '⌃⇧K', '⌃⇧G'] : ['Alt+Shift+O', 'Alt+Shift+K', 'Alt+Shift+G']);
  assert.equal(await opt.isVisible('#shortcutUnset'), false);
  assert.equal(await opt.isVisible('#changeShortcuts'), true);

  // If the browser or another extension already has a shortcut's keys, the browser leaves it
  // unset. Settings must say so plainly and say how to set it, not just leave a blank.
  await opt.evaluate(() => {
    const getAll = chrome.commands.getAll.bind(chrome.commands);
    Object.assign(chrome.commands, {
      getAll: async () => (await getAll()).map((c) => (c.name === 'focus-pet' ? { ...c, shortcut: '' } : c)),
    });
  });
  await opt.selectOption('#lang', 'es'); // draws the page again, in Spanish
  await waitFor('the Spanish shortcuts', () => opt.textContent('#shortcutList dt'), (text) => text === 'Abrir pop_OUT');
  assert.equal((await keys())[2], '', 'no key shown for it');
  assert.equal(await opt.textContent('#shortcutList dd:nth-of-type(3)'), 'sin asignar');
  const warningColour = (sel: string) => opt.$eval(sel, (e) => getComputedStyle(e).color);
  assert.equal(await warningColour('#shortcutList .unset'), await warningColour('#shortcutUnset'));
  assert.equal(await opt.isVisible('#shortcutUnset'), true);
  assert.match((await opt.textContent('#shortcutUnset')) ?? '', /«sin asignar».*otra extensión/);
  assert.equal(await opt.isVisible('#changeShortcuts'), true, 'and the way to set it');

  // Firefox reports the manifest's words. On a Mac, "MacCtrl+Shift+O" is shown as the keys to
  // press, the same as Chrome shows them there.
  await opt.evaluate(() => {
    Object.assign(chrome.runtime, { getPlatformInfo: async () => ({ os: 'mac', arch: 'arm', nacl_arch: 'arm' }) });
    Object.assign(chrome.commands, {
      getAll: async () => [
        { name: '_execute_action', shortcut: 'MacCtrl+Shift+O' },
        { name: 'toggle-pause', shortcut: 'MacCtrl+Shift+K' },
        { name: 'focus-pet', shortcut: 'MacCtrl+Shift+G' },
      ],
    });
  });
  await opt.selectOption('#lang', 'en'); // draws the page again
  await waitFor('the Mac keys', keys, (k) => k.join(' ') === '⌃⇧O ⌃⇧K ⌃⇧G');
  assert.equal(await opt.isVisible('#shortcutUnset'), false);
  await opt.close();
  await probe.evaluate((settings) => chrome.storage.local.set({ settings }), initial.settings);
});

// EXT-19: typed preset edits used to vanish when the language changed or the tab was closed.
test('preset edits save themselves and survive a language switch and closing the tab', async () => {
  const initial = await state();
  const opt = await open(`chrome-extension://${extId}/options/options.html`);
  await opt.waitForSelector('.preset');
  await opt.locator('.preset textarea').first().fill('mail.google.com\nexample.org');
  await opt.selectOption('#lang', 'es'); // straight away, before the 400 ms autosave
  await waitFor('the Spanish page', () => opt.textContent('#addPreset'), (text) => text === 'Añadir preset');
  assert.equal(await opt.locator('.preset textarea').first().inputValue(), 'mail.google.com\nexample.org', 'still on screen');
  assert.equal(await opt.locator('.preset .top input:not(.emoji)').first().inputValue(), 'Trabajo');
  let s = await state();
  assert.deepEqual(s.settings.presets[0].sites, ['mail.google.com', 'example.org'], 'and saved');
  assert.equal(s.settings.lang, 'es');

  await opt.locator('.preset textarea').nth(1).fill('wikipedia.org');
  await opt.close(); // within the 400 ms: leaving the page saves it
  s = await waitFor('the save on close', state, (v) => v.settings.presets[1].sites.join() === 'wikipedia.org', 3_000);
  assert.equal(s.settings.presets.length, 3);
  await probe.evaluate((settings) => chrome.storage.local.set({ settings }), initial.settings);
});

test('the popup falls back to the first preset when the last one was deleted', async () => {
  await probe.evaluate(() => chrome.storage.local.set({ lastPreset: 'deleted-preset' }));
  const popup = await open(`chrome-extension://${extId}/popup/popup.html`);
  await popup.waitForSelector('#setup:not([hidden])');
  assert.equal(await popup.$eval('#preset', (s) => (s as HTMLSelectElement).value), 'work');
  assert.equal(await popup.isEnabled('#startBtn'), true);
  assert.equal(await popup.isVisible('#incognitoTip'), true);
  await popup.click('#incognitoHide');
  assert.equal(await popup.isVisible('#incognitoTip'), false);
  await popup.close();
});

// EXT-12: the preset name and emoji fields and both file pickers had no name for screen readers.
test('every control in Settings and the popup has a name', async () => {
  const unnamed = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLInputElement>('input, select, textarea')]
        .filter((el) => !el.labels?.length && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby'))
        .map((el) => el.id || el.outerHTML.slice(0, 80)),
    );
  const opt = await open(`chrome-extension://${extId}/options/options.html`);
  await opt.waitForSelector('.preset');
  await opt.click('#addPreset'); // a new card gets names too
  assert.deepEqual(await unnamed(opt), []);
  assert.equal(await opt.getAttribute('.preset .top input', 'aria-label'), 'Icon (emoji)');
  await opt.close();
  const popup = await open(`chrome-extension://${extId}/popup/popup.html`);
  await popup.waitForSelector('#setup:not([hidden])');
  assert.deepEqual(await unnamed(popup), []);
  await popup.close();
});

// EXT-15: pets/* used to be readable by every website, which could then tell pop_OUT was installed.
test('websites cannot detect pop_OUT, and the pet still draws on a strict page', async () => {
  const page = await open('https://strict.example/');
  const probeResult = await page.evaluate(async (id) => {
    const fetched = await fetch(`chrome-extension://${id}/pets/pip/pet.json`).then(
      () => 'loaded',
      () => 'blocked',
    );
    const image = await new Promise((done) => {
      const img = new Image();
      img.onload = () => done('loaded');
      img.onerror = () => done('blocked');
      img.src = `chrome-extension://${id}/pets/pip/sprites.webp`;
    });
    return { fetched, image };
  }, extId);
  assert.deepEqual(probeResult, { fetched: 'blocked', image: 'blocked' });

  await page.bringToFront();
  const petArea = { x: 1200 - 20 - 96, y: 800 - 20 - 96, width: 96, height: 96 };
  const before = await page.screenshot({ clip: petArea });
  await probe.evaluate(() => chrome.runtime.sendMessage({ type: 'test-pop' }));
  await waitFor('the pet', () => page.evaluate(() => !!document.querySelector('pop-out-pet')), Boolean);
  await sleep(1_000); // the pop-in animation and the picture decoding
  const after = await page.screenshot({ clip: petArea });
  assert.equal(before.equals(after), false, 'something was drawn where the pet goes');
  await page.keyboard.press('Escape');
  await page.close();
});

// EXT-09: the nudge used to be silent for screen readers and last in the page's tab order.
test('screen readers hear the nudge, and the keyboard reaches it without losing its place', async () => {
  const page = await open('https://www.youtube.com/watch?v=a11y');
  await page.bringToFront();
  await page.evaluate(() => {
    const field = document.createElement('input');
    field.id = 'comment';
    document.body.append(field);
    field.focus();
  });
  await probe.evaluate(() => chrome.runtime.sendMessage({ type: 'test-pop' }));
  await waitFor('the pet', () => page.evaluate(() => !!document.querySelector('pop-out-pet')), Boolean);
  await sleep(500); // the spoken text goes in just after the bubble appears
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'comment', 'the bubble does not take the focus');

  const nodes = await axNodes(page);
  const dialog = nodes.find((n) => n.role === 'alertdialog');
  assert.ok(dialog && dialog.name.length > 10, `an alert dialog named by the message: ${JSON.stringify(dialog)}`);
  const buttons = nodes.filter((n) => n.role === 'button').map((n) => n.name);
  assert.ok(buttons.includes("I'm on it") && buttons.includes('5 min break'), buttons.join(', '));
  assert.equal(nodes.filter((n) => n.role === 'StaticText' && n.name === dialog.name).length, 1, 'the message is read once');

  // The shortcut's message (the browser's own key handling can't be driven from a test).
  const sw = ctx.serviceWorkers()[0];
  await sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    await chrome.tabs.sendMessage(tab.id!, { type: 'focus-pet' });
  });
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'POP-OUT-PET', 'focus moved to the bubble');
  await page.keyboard.press('Enter'); // "I'm on it"
  await waitFor('the bubble to close', () => page.evaluate(() => !document.querySelector('pop-out-pet')), Boolean);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'comment', 'focus went back to the field');
  await page.close();
});

// EXT-14: the Kuma sheet (a 949 KB PNG) used to take 1.3 MB of storage; the 8th import filled it.
test('an imported 1024×1280 sheet is stored as a small WebP with 192 px cells', async () => {
  const opt = await open(`chrome-extension://${extId}/options/options.html`);
  await opt.waitForSelector('.petCard');
  // A sprite-like sheet with shading and texture, about 1.4 MB as PNG, made on the spot.
  const png = await opt.evaluate(async () => {
    const c = new OffscreenCanvas(1024, 1280);
    const g = c.getContext('2d')!;
    let seed = 1;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let r = 0; r < 5; r++) {
      for (let f = 0; f < 4; f++) {
        const x = f * 256 + 128;
        const y = r * 256 + 140 + f * 3;
        const shade = g.createRadialGradient(x - 30, y - 30, 10, x, y, 100);
        shade.addColorStop(0, `hsl(${r * 60} 80% 75%)`);
        shade.addColorStop(1, `hsl(${r * 60 + 30} 70% 35%)`);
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
  });
  const input = Buffer.from(png, 'base64');
  assert.ok(input.length > 1_000_000, `a big input (${input.length} bytes)`);
  await opt.setInputFiles('#petSheet', { name: 'Blobby.png', mimeType: 'image/png', buffer: input });
  await opt.click('#importBtn');
  await waitFor('the import', () => opt.textContent('#importMsg'), (text) => !!text);
  assert.equal(await opt.textContent('#importMsg'), 'Pet added!');

  const stored = await probe.evaluate(async () => ({
    sheet: (await chrome.storage.local.get('pet:blobby'))['pet:blobby'] as string,
    bytes: await chrome.storage.local.getBytesInUse('pet:blobby'),
    index: (await chrome.storage.local.get('petIndex')).petIndex,
    oldList: (await chrome.storage.local.get('customPets')).customPets,
  }));
  assert.match(stored.sheet, /^data:image\/webp;base64,/);
  assert.ok(stored.bytes < 400_000, `stored ${stored.bytes} bytes`);
  assert.equal(stored.index[0].frameWidth, 192);
  assert.equal(stored.oldList, undefined);

  // Clean up through the page, which also checks Remove deletes the picture.
  await opt.locator('.petCard', { hasText: 'Blobby' }).locator('button.danger').focus(); // with the keyboard
  await opt.keyboard.press('Enter');
  await waitFor('the removal', () => probe.evaluate(() => chrome.storage.local.getBytesInUse('pet:blobby')), (n) => n === 0);
  // EXT-U3 (round 2): the card left with its button; the keyboard goes to the top of the list.
  const focused = () => opt.evaluate(() => (document.activeElement === document.body ? 'the page' : document.activeElement?.textContent));
  await waitFor('the focus back on the style chip', focused, (v) => v === 'All');
  await opt.close();
});

// EXT-U3: imported pixel art was saved as lossy WebP, which smeared its hard edges.
test('an imported pixel-art pet is stored lossless: every pixel as drawn', async () => {
  const opt = await open(`chrome-extension://${extId}/options/options.html`);
  await opt.waitForSelector('.petCard');
  // Pixel art made on the spot: 16 px blocks of flat colour, with transparent gaps.
  const png = await opt.evaluate(async () => {
    const c = new OffscreenCanvas(1024, 1280);
    const g = c.getContext('2d')!;
    const palette = ['#1b1b3a', '#f2c14e', '#f78154', '#4d9078', '#b4436c', '#ffffff'];
    for (let y = 0; y < 1280; y += 16) {
      for (let x = 0; x < 1024; x += 16) {
        const n = (x * 7 + y * 13 + ((x * y) >> 9)) % 9;
        if (n >= palette.length) continue; // transparent
        g.fillStyle = palette[n];
        g.fillRect(x, y, 16, 16);
      }
    }
    const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary);
  });
  const manifest = {
    format: 1, id: 'pixie', name: 'Pixie', sheet: 'sprites.png', frameWidth: 256, frameHeight: 256, frames: 4, fps: 6,
    rows: { idle: 0, happy: 1, alert: 2, annoyed: 3, celebrate: 4 }, pixelated: true,
  };
  await opt.setInputFiles('#petSheet', { name: 'sprites.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await opt.setInputFiles('#petJson', { name: 'pet.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(manifest)) });
  await opt.click('#importBtn');
  await waitFor('the import', () => opt.textContent('#importMsg'), (text) => !!text);
  assert.equal(await opt.textContent('#importMsg'), 'Pet added!');

  const sheet = await probe.evaluate(async () => (await chrome.storage.local.get('pet:pixie'))['pet:pixie'] as string);
  assert.match(sheet, /^data:image\/webp;base64,/);
  // The stored picture against the same hard-edged shrink to 192 px cells, pixel by pixel.
  const result = await opt.evaluate(async ({ png, sheet }) => {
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
      if ([0, 1, 2, 3].some((k) => want[i + k] !== got[i + k])) off++;
    }
    return { off, bytes: stored.size };
  }, { png, sheet });
  assert.equal(result.off, 0, 'no pixel changed');
  assert.ok(result.bytes < 60_000, `small too: ${result.bytes} bytes`);

  await opt.locator('.petCard', { hasText: 'Pixie' }).locator('button.danger').click();
  await waitFor('the removal', () => probe.evaluate(() => chrome.storage.local.getBytesInUse('pet:pixie')), (n) => n === 0);
  await opt.close();
});

// People upgrading from v0.2 have their imported pets in one "customPets" list, moved to one key per
// pet on first use. The background, the popup and Settings can all start that at once; they take
// turns (the browser's Web Locks), and no pet is lost or shown as Pip.
test('pets saved by v0.2 move over when the background, the popup and Settings start together', async () => {
  const initial = await state();
  const sheetUrl = `data:image/webp;base64,${readFileSync(new URL('../pets/pip/sprites.webp', import.meta.url)).toString('base64')}`;
  const rows = { idle: 0, happy: 1, alert: 2, annoyed: 3, celebrate: 4 };
  const oldPet = (id: string, name: string) => ({
    manifest: { format: 1, id, name, sheet: 'sprites.webp', frameWidth: 256, frameHeight: 256, frames: 4, fps: 6, rows },
    sheetUrl,
    builtin: false,
  });
  await probe.evaluate(
    (saved) => chrome.storage.local.set(saved),
    { customPets: [oldPet('oldie', 'Oldie'), oldPet('elder', 'Elder')], settings: { ...initial.settings, petId: 'elder' } },
  );
  const sw = ctx.serviceWorkers()[0];
  assert.equal(await sw.evaluate(() => typeof navigator.locks?.request), 'function', 'the background can take its turn');

  const page = await open('https://www.youtube.com/watch?v=upgrade');
  await page.bringToFront();
  const [, opt, popup] = await Promise.all([
    probe.evaluate(() => chrome.runtime.sendMessage({ type: 'test-pop' })), // the background shows the pet
    open(`chrome-extension://${extId}/options/options.html`),
    open(`chrome-extension://${extId}/popup/popup.html`),
  ]);
  const names = () => opt.$$eval('.petCard .name', (els) => els.map((e) => e.textContent));
  const listed = await waitFor('Settings to list them', names, (n) => n.includes('Oldie') && n.includes('Elder'));
  assert.equal(listed.filter((n) => n === 'Oldie' || n === 'Elder').length, 2, 'once each');
  await waitFor("the popup's pet", () => popup.getAttribute('#pet', 'style'), (style) => !!style?.includes('data:image/webp'));
  const stored = await probe.evaluate(async () => {
    const got = await chrome.storage.local.get(['customPets', 'petIndex', 'pet:oldie', 'pet:elder']);
    return {
      oldList: got.customPets,
      index: (got.petIndex as { id: string }[]).map((m) => m.id),
      pictures: [typeof got['pet:oldie'], typeof got['pet:elder']],
    };
  });
  assert.deepEqual(stored, { oldList: [], index: ['oldie', 'elder'], pictures: ['string', 'string'] });

  await Promise.all([page.close(), opt.close(), popup.close()]);
  await probe.evaluate(async (settings) => {
    await chrome.storage.local.remove(['customPets', 'petIndex', 'pet:oldie', 'pet:elder']);
    await chrome.storage.local.set({ settings });
  }, initial.settings);
});

// EXT-U3: ten companions in three styles, like the website and the other apps.
test('Settings shows all ten pets, filtered by style, pixel art kept sharp', async () => {
  const opt = await open(`chrome-extension://${extId}/options/options.html`);
  await opt.waitForSelector('.petCard');
  const names = () => opt.$$eval('.petCard .name', (els) => els.map((e) => e.textContent));
  assert.deepEqual(await names(), ['Pip', 'Miso', 'Ollie', 'Boba', 'Kero', 'Bitty', 'Byte', 'Nori', 'Kuma', 'Axo']);
  // Every sheet decodes in the browser at its full size (they ship as lossless WebP).
  const sizes = await opt.evaluate(async () => {
    const urls = [...document.querySelectorAll<HTMLElement>('.petCard > div')].map((d) => /url\("(.+?)"\)/.exec(d.style.backgroundImage)![1]);
    return Promise.all(urls.map(async (u) => {
      const bmp = await createImageBitmap(await (await fetch(u)).blob());
      return `${bmp.width}×${bmp.height}`;
    }));
  });
  assert.deepEqual(new Set(sizes), new Set(['1024×1280']));

  await opt.getByRole('button', { name: 'Pixel 16-bit' }).click();
  await waitFor('the pixel pets', names, (v) => v.join() === 'Bitty,Byte,Nori');
  assert.equal(await opt.getAttribute('#petStyles button[aria-pressed="true"]', 'aria-pressed'), 'true');
  const rendering = await opt.$$eval('.petCard > div', (els) => els.map((e) => getComputedStyle(e).imageRendering));
  assert.deepEqual(rendering, ['pixelated', 'pixelated', 'pixelated']);
  await opt.getByRole('button', { name: 'Studio 2D' }).click();
  await waitFor('the studio pets', names, (v) => v.join() === 'Kuma,Axo');
  await opt.close();
});

// EXT-U3 (round 2): a style chip or a "Use" button drew the list again with itself in it, so the
// button pressed was gone and the keyboard fell back to the page: the next Tab started over.
test('the keyboard stays on the style chip or pet button it pressed', async () => {
  const opt = await open(`chrome-extension://${extId}/options/options.html`);
  await opt.waitForSelector('.petCard');
  const names = () => opt.$$eval('.petCard .name', (els) => els.map((e) => e.textContent).join());
  const focused = () =>
    opt.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      return el === document.body ? 'the page' : (el.getAttribute('aria-label') ?? el.textContent);
    });

  await opt.getByRole('button', { name: 'Cozy' }).focus();
  await opt.keyboard.press('Enter');
  await waitFor('the cozy pets', names, (v) => v === 'Pip,Miso,Ollie,Boba,Kero');
  assert.equal(await focused(), 'Cozy');
  await opt.keyboard.press('Tab');
  await opt.keyboard.press('Space');
  await waitFor('the pixel pets', names, (v) => v === 'Bitty,Byte,Nori');
  assert.equal(await focused(), 'Pixel 16-bit');
  assert.deepEqual(
    await opt.$$eval('#petStyles button', (els) => els.map((e) => e.getAttribute('aria-pressed'))),
    ['false', 'false', 'true', 'false'],
  );
  await opt.keyboard.press('Tab'); // Studio 2D
  await opt.keyboard.press('Tab'); // the first pet
  assert.equal(await focused(), 'Use Bitty', 'Tab goes on from the chip, not from the top');

  // The button turns into "In use" and keeps the focus: still a button, but it does nothing.
  await opt.keyboard.press('Enter');
  await waitFor('Bitty in use', focused, (v) => v === 'In use Bitty');
  assert.equal(await opt.getAttribute('.petCard.active button', 'aria-disabled'), 'true');
  await opt.keyboard.press('Enter');
  assert.equal(await focused(), 'In use Bitty');

  // Back to Pip for the tests that follow.
  await opt.getByRole('button', { name: 'All' }).click();
  await opt.getByRole('button', { name: 'Use Pip' }).click();
  await waitFor('Pip in use', () => state(), (v) => v.settings?.petId === 'pip');
  await opt.close();
});

// EXT-13: the built-in presets used to read "Work / Study / Project" in the Spanish popup.
test('the Spanish popup names the built-in presets in Spanish', async () => {
  await probe.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...settings, lang: 'es' } });
  });
  const popup = await open(`chrome-extension://${extId}/popup/popup.html`);
  await popup.waitForSelector('#setup:not([hidden])');
  const names = await popup.$$eval('#preset option', (options) => options.map((o) => o.textContent));
  assert.deepEqual(names, ['💼 Trabajo', '📚 Estudio', '🚀 Proyecto']);
  assert.equal(await popup.textContent('#startBtn'), 'Empezar');
  await popup.close();
  await probe.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...settings, lang: 'en' } });
  });
});

// EXT-U4 (round 2): Settings says totals are kept 14 days; opening the popup makes sure of it.
test('opening the popup drops daily totals older than 14 days', async () => {
  const day = { focusedMs: 60_000, sessions: 1, goals: 1, nudges: 0, comebacks: 0 };
  await probe.evaluate((day) => chrome.storage.local.set({ totals: { '2020-01-01': day } }), day);
  const popup = await open(`chrome-extension://${extId}/popup/popup.html`);
  await popup.waitForSelector('#setup:not([hidden])');
  await waitFor('the old day gone', () => probe.evaluate(async () => (await chrome.storage.local.get('totals')).totals), (v) => v === undefined);
  assert.equal(await popup.isVisible('#week'), false, 'no bars for a day long gone');
  await popup.close();
});

/** Draw a nudge in the active tab right away, as the background would after the grace period. */
async function nudgeNow(extra: Record<string, unknown>): Promise<void> {
  await ctx.serviceWorkers()[0].evaluate(async (more) => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    await chrome.scripting.executeScript({ target: { tabId: tab.id! }, files: ['overlay.js'] });
    const manifest = await (await fetch('/pets/pip/pet.json')).json();
    const pet = { manifest, sheetUrl: 'data:image/png;base64,', builtin: true }; // no picture needed here
    const labels = { first: "I'm on it", break5: '5 min break', allow: more.allowHost ? `Allow ${more.allowHost} this session` : '' };
    await chrome.tabs.sendMessage(tab.id!, { type: 'pop', text: 'Hey! Back to work?', mood: 'alert', pet, lang: 'en', offerBreak: true, autoHide: 0, labels, ...more });
  }, extra);
}

async function focusPet(): Promise<void> {
  await ctx.serviceWorkers()[0].evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    await chrome.tabs.sendMessage(tab.id!, { type: 'focus-pet' });
  });
}

// EXT-U1: a site the preset forgot used to mean a nudge every 2 minutes until you found Settings.
test('off track: the bubble allows the site for this session, the popup adds one to the preset', async () => {
  const initial = await state();
  const popup = await open(`chrome-extension://${extId}/popup/popup.html`);
  const fun = await open('https://www.youtube.com/watch?v=allow');
  await fun.bringToFront();
  await probe.evaluate(() => chrome.runtime.sendMessage({ type: 'start', presetId: 'project', task: 'Allow test', goalMin: 25 }));
  await waitFor('distracted on youtube', state, (v) => v.session?.status === 'distracted');

  await nudgeNow({ allowHost: 'youtube.com' });
  await waitFor('the bubble', () => fun.evaluate(() => !!document.querySelector('pop-out-pet')), Boolean);
  const buttons = (await axNodes(fun)).filter((n) => n.role === 'button').map((n) => n.name);
  assert.ok(buttons.includes('Allow youtube.com this session'), buttons.join(', '));
  await focusPet(); // keyboard only: the shortcut, then Tab to the third button
  await fun.keyboard.press('Tab');
  await fun.keyboard.press('Tab');
  await fun.keyboard.press('Enter');
  let s = await waitFor('focus on the allowed site', state, (v) => v.session?.status === 'focus');
  assert.deepEqual(s.session.allowed, ['youtube.com']);
  assert.doesNotMatch(JSON.stringify(s.settings), /youtube/, 'the preset itself is unchanged');

  const other = await open('https://strict.example/');
  await other.bringToFront();
  await waitFor('distracted on strict.example', state, (v) => v.session?.status === 'distracted');
  await waitFor('the popup button', () => popup.textContent('#addSite'), (text) => text === 'Add strict.example to Project');
  assert.equal(await popup.textContent('#reason'), "strict.example isn't in Project", 'EXT-U5: the reason under the status');
  await popup.focus('#addSite'); // with the keyboard
  await popup.keyboard.press('Enter');
  s = await waitFor('focus on the added site', state, (v) => v.session?.status === 'focus');
  assert.ok(s.settings.presets.find((p: { id: string }) => p.id === 'project').sites.includes('strict.example'));
  assert.deepEqual(s.session.allowed, ['youtube.com'], 'saved in the preset, not as a session extra');
  await waitFor('the button to go', () => popup.isVisible('#addSite'), (shown) => !shown);
  // EXT-U1 (round 2): the button hid itself, but the keyboard stays in the popup.
  assert.equal(await popup.evaluate(() => document.activeElement?.id), 'pauseBtn');

  await probe.evaluate(() => chrome.runtime.sendMessage({ type: 'stop' }));
  await probe.evaluate((settings) => chrome.storage.local.set({ settings }), initial.settings);
  for (const page of [popup, fun, other]) await page.close();
});

/** Where the pet's bubble is and how it is laid out (its shadow root is closed, so through CDP). */
async function bubbleLayout(page: Page): Promise<{ left: number; right: number; direction: string; pointedCorner: string }> {
  type DomNode = { nodeId: number; attributes?: string[]; children?: DomNode[]; shadowRoots?: DomNode[] };
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = (await cdp.send('DOM.getDocument', { depth: -1, pierce: true })) as { root: DomNode };
  const find = (n: DomNode): DomNode | undefined => {
    const a = n.attributes ?? [];
    for (let i = 0; i < a.length; i += 2) if (a[i] === 'class' && a[i + 1] === 'bubble') return n;
    for (const kid of [...(n.children ?? []), ...(n.shadowRoots ?? [])]) {
      const found = find(kid);
      if (found) return found;
    }
    return undefined;
  };
  const bubble = find(root);
  assert.ok(bubble, 'the bubble is on the page');
  const { model } = (await cdp.send('DOM.getBoxModel', { nodeId: bubble.nodeId })) as { model: { border: number[] } };
  const { computedStyle } = (await cdp.send('CSS.getComputedStyleForNode', { nodeId: bubble.nodeId })) as {
    computedStyle: { name: string; value: string }[];
  };
  await cdp.detach();
  const css = (name: string) => computedStyle.find((p) => p.name === name)?.value ?? '';
  const pointedCorner = css('border-bottom-left-radius') === '4px' ? 'bottom-left' : css('border-bottom-right-radius') === '4px' ? 'bottom-right' : 'none';
  return { left: model.border[0], right: model.border[2], direction: css('direction'), pointedCorner };
}

// EXT-U7: Chinese, Arabic and French, like the other apps, with Arabic laid out right to left.
test('Arabic: Settings, the popup and the pet are laid out right to left', async () => {
  const initial = await state();
  const opt = await open(`chrome-extension://${extId}/options/options.html`);
  await opt.waitForSelector('.preset');
  assert.deepEqual(
    await opt.$$eval('#lang option', (options) => options.map((o) => `${(o as HTMLOptionElement).value} ${o.textContent} ${o.lang}`)),
    ['en English en', 'zh 简体中文 zh', 'es Español es', 'ar العربية ar', 'fr Français fr'],
  );
  await opt.selectOption('#lang', 'ar');
  await waitFor('the Arabic page', () => opt.evaluate(() => `${document.documentElement.lang} ${document.documentElement.dir}`), (v) => v === 'ar rtl');
  assert.equal(await opt.textContent('#addPreset'), 'وضع جديد');
  const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;
  assert.ok((await box(opt, '#heroPet')).x > (await box(opt, 'h1')).x, 'the pet heads the page from the right');
  assert.equal(await opt.$eval('.preset textarea', (el) => getComputedStyle(el).direction), 'ltr', 'site lists stay left to right');
  assert.equal(await opt.$eval('#promptPreview', (el) => getComputedStyle(el).direction), 'ltr', 'so does the English prompt');
  await opt.close();

  const popup = await open(`chrome-extension://${extId}/popup/popup.html`);
  await popup.waitForSelector('#setup:not([hidden])');
  assert.equal(await popup.evaluate(() => document.documentElement.dir), 'rtl');
  assert.equal(await popup.textContent('#startBtn'), 'ابدأ التركيز');
  assert.deepEqual(await popup.$$eval('#preset option', (options) => options.map((o) => o.textContent)), ['💼 عمل', '📚 دراسة', '🚀 مشروع']);
  assert.ok((await box(popup, '#pet')).x > (await box(popup, 'h1')).x, 'the pet is on the right');
  await popup.close();

  // The bubble goes to the bottom-left corner in Arabic, its pointed corner towards the pet.
  const page = await open('https://www.youtube.com/watch?v=rtl');
  await page.bringToFront();
  await nudgeNow({
    lang: 'ar',
    text: 'مهلاً! ألم تكن تعمل على "Essay"؟',
    labels: { first: 'عُدت إلى مهمتي', break5: 'استراحة 5 د', allow: '' },
  });
  await waitFor('the bubble', () => page.evaluate(() => !!document.querySelector('pop-out-pet')), Boolean);
  let layout = await bubbleLayout(page);
  assert.equal(layout.direction, 'rtl');
  assert.ok(layout.right < 600, `on the left: ${JSON.stringify(layout)}`);
  assert.equal(layout.pointedCorner, 'bottom-left');
  const buttons = (await axNodes(page)).filter((n) => n.role === 'button').map((n) => n.name);
  assert.deepEqual(buttons, ['عُدت إلى مهمتي', 'استراحة 5 د']);
  await page.keyboard.press('Escape');
  await waitFor('the bubble to close', () => page.evaluate(() => !document.querySelector('pop-out-pet')), Boolean);

  // An English bubble on a right-to-left website stays left to right, in its usual corner.
  await page.evaluate(() => (document.documentElement.dir = 'rtl'));
  await nudgeNow({});
  await waitFor('the bubble', () => page.evaluate(() => !!document.querySelector('pop-out-pet')), Boolean);
  layout = await bubbleLayout(page);
  assert.equal(layout.direction, 'ltr', 'not taken from the page');
  assert.ok(layout.left > 600, `on the right: ${JSON.stringify(layout)}`);
  assert.equal(layout.pointedCorner, 'bottom-right');
  await page.keyboard.press('Escape');
  await page.close();
  await probe.evaluate((settings) => chrome.storage.local.set({ settings }), initial.settings);
});

test('a session: focus, nudge, welcome back, pause, resume, goal on time, stop', async () => {
  const work = await open(GITHUB);
  const fun = await open(YOUTUBE);
  const popup = await open(`chrome-extension://${extId}/popup/popup.html`);
  await popup.waitForSelector('#setup:not([hidden])');
  // EXT-20: the task field has the focus, so you can type and press Enter straight away.
  assert.equal(await popup.evaluate(() => document.activeElement?.id), 'task');
  await popup.keyboard.type('Fix the login bug'); // no click first
  assert.equal(await popup.inputValue('#task'), 'Fix the login bug');
  await popup.selectOption('#preset', 'project');
  await popup.fill('#goal', '1');
  await popup.keyboard.press('Enter');
  await popup.waitForSelector('#running:not([hidden])');

  await work.bringToFront();
  let s = await waitFor('focus on github', state, (v) => v.session?.status === 'focus');
  assert.deepEqual(s.alarms, ['check'], 'only the check alarm while focused');

  await fun.bringToFront();
  s = await waitFor('distracted on youtube', state, (v) => v.session?.status === 'distracted');
  assert.deepEqual(s.alarms, ['nudge']);
  await waitFor('the pet on youtube', () => fun.evaluate(() => !!document.querySelector('pop-out-pet')), Boolean, 45_000);

  // EXT-U2: the nudge's first button switches back to the tab you were working in.
  const buttons = (await axNodes(fun)).filter((n) => n.role === 'button').map((n) => n.name);
  assert.deepEqual(buttons, ['Take me back', '5 min break', 'Allow youtube.com this session']);
  await focusPet();
  await fun.keyboard.press('Enter');
  s = await waitFor('focus again', state, (v) => v.session?.status === 'focus');
  assert.equal(await work.evaluate(() => document.visibilityState), 'visible', 'the GitHub tab is in front');
  assert.equal(s.session.totalNudges, 1);
  await waitFor('welcome back', () => work.evaluate(() => !!document.querySelector('pop-out-pet')), Boolean);
  await sleep(300);
  const status = (await axNodes(work)).find((n) => n.role === 'status');
  assert.ok(status, 'welcome back is a polite status for screen readers');

  await popup.click('#pauseBtn');
  s = await waitFor('paused', state, (v) => v.session?.status === 'paused');
  assert.deepEqual(s.alarms, [], 'nothing scheduled while paused');
  await popup.click('#pauseBtn');
  await work.bringToFront();
  s = await waitFor('resumed', state, (v) => v.session?.status === 'focus');

  // The goal is due when the check alarm says; it must not wait for a once-a-minute tick.
  const due = s.session.checkAt as number;
  s = await waitFor('the goal', state, (v) => v.session?.done === true, due - Date.now() + 10_000);
  assert.ok(Date.now() - due < 8_000, `reached ${Date.now() - due} ms after it was due`);
  assert.equal(s.badge, '✓');
  assert.deepEqual(s.alarms, []);

  await popup.bringToFront();
  // EXT-U4: the done screen sums the session up, and the week's bars include it.
  await popup.waitForSelector('#done:not([hidden])');
  // The pause button had the focus (clicked above): it moves to "New session", not to the page.
  assert.equal(await popup.evaluate(() => document.activeElement?.id), 'newBtn');
  assert.deepEqual(
    await popup.$$eval('.summary dd', (dds) => dds.map((d) => d.textContent)),
    ['1 min', '1', '1'],
    'focused, nudges, comebacks',
  );
  assert.equal(await popup.isVisible('#week'), true);
  assert.match((await popup.textContent('#weekTitle')) ?? '', /^Last 7 days: \d+ min$/);
  assert.equal(await popup.$$eval('#weekBars .bar', (bars) => bars.length), 7);
  assert.match((await popup.getAttribute('#weekBars', 'aria-label')) ?? '', /: 1 min$/, 'today, read last');
  const totals = await probe.evaluate(async () => (await chrome.storage.local.get('totals')).totals);
  assert.doesNotMatch(JSON.stringify(totals), /github|youtube|login/i, 'numbers only');

  await popup.click('#newBtn');
  s = await waitFor('stopped', state, (v) => v.session === null);
  assert.equal(s.badge, '');
  await popup.waitForSelector('#setup:not([hidden])');
  assert.equal(await popup.evaluate(() => document.activeElement?.id), 'task', 'ready for the next task');
  assert.equal(await popup.isVisible('#week'), true, 'the week stays in view between sessions');

  // Settings can delete the totals.
  const opt = await open(`chrome-extension://${extId}/options/options.html`);
  await opt.click('#clearTotals');
  await waitFor('the totals gone', () => probe.evaluate(async () => (await chrome.storage.local.get('totals')).totals), (v) => v === undefined);
  await waitFor('the week gone', () => popup.isVisible('#week'), (shown) => !shown);
  await opt.close();
  assert.deepEqual(pageErrors, []);
});
