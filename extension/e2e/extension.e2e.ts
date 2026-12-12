// End-to-end test: the built Chrome extension (dist/chrome) in a real headless Chromium.
// Run with `npm run build && npm run test:e2e` (first time: `npx playwright install chromium`).
//
// No network: every web page is a tiny fake page served by Playwright itself.
// Two traps this avoids: the Settings tab that opens on install can interrupt the first
// navigation, so we wait for it; and Chromium reports the real computer's idle state, so a
// machine nobody is touching would read as "Away". We stub that in the background.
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
const pageErrors: string[] = [];

async function worker(): Promise<Worker> {
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  // The real idle state of the machine running the test must not matter.
  await sw.evaluate(() => {
    chrome.idle.queryState = async () => 'active';
  });
  return sw;
}

async function state() {
  return (await worker()).evaluate(async () => ({
    session: (await chrome.storage.local.get('session')).session ?? null,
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
    return route.abort(); // nothing else, ever
  });
  const sw = await worker();
  extId = new URL(sw.url()).host;
  // Wait for the Settings tab opened on install, then close it.
  const optionsUrl = `chrome-extension://${extId}/options/options.html`;
  const opened = await waitFor('the install tab', async () => ctx.pages().find((p) => p.url() === optionsUrl), Boolean);
  await opened!.close();
});

after(async () => {
  await ctx?.close();
  rmSync(profile, { recursive: true, force: true });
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
