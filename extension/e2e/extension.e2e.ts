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
import { mkdtempSync, rmSync } from 'node:fs';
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

  const initial = await state();
  while ((await opt.locator('.preset button.danger').count()) > 0) await opt.locator('.preset button.danger').first().click();
  await opt.click('#savePresets');
  assert.equal(await opt.isVisible('#presetError'), true, 'refuses to save no presets');
  assert.deepEqual((await state()).settings, initial.settings, 'nothing was saved');
  await opt.close();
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
      img.src = `chrome-extension://${id}/pets/pip/sprites.png`;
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

test('a session: focus, nudge, welcome back, pause, resume, goal on time, stop', async () => {
  const work = await open(GITHUB);
  const fun = await open(YOUTUBE);
  const popup = await open(`chrome-extension://${extId}/popup/popup.html`);
  await popup.waitForSelector('#setup:not([hidden])');
  await popup.fill('#task', 'Fix the login bug');
  await popup.selectOption('#preset', 'project');
  await popup.fill('#goal', '1');
  await popup.click('#setup button[type=submit]');
  await popup.waitForSelector('#running:not([hidden])');

  await work.bringToFront();
  let s = await waitFor('focus on github', state, (v) => v.session?.status === 'focus');
  assert.deepEqual(s.alarms, ['check'], 'only the check alarm while focused');

  await fun.bringToFront();
  s = await waitFor('distracted on youtube', state, (v) => v.session?.status === 'distracted');
  assert.deepEqual(s.alarms, ['nudge']);
  await waitFor('the pet on youtube', () => fun.evaluate(() => !!document.querySelector('pop-out-pet')), Boolean, 45_000);

  await work.bringToFront();
  s = await waitFor('focus again', state, (v) => v.session?.status === 'focus');
  assert.equal(s.session.totalNudges, 1);
  await waitFor('welcome back', () => work.evaluate(() => !!document.querySelector('pop-out-pet')), Boolean);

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
  await popup.click('#newBtn');
  s = await waitFor('stopped', state, (v) => v.session === null);
  assert.equal(s.badge, '');
  assert.deepEqual(pageErrors, []);
});
