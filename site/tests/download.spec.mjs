// The download section recognises the visitor's system (SIT-U1), locally: the browser's own user
// agent is read, nothing is stored or sent, and the page still makes no external requests.
import { test, expect } from '@playwright/test';
import { SITE, readI18n, setLang, watch } from './helpers.mjs';

const UA = {
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15',
  chromeos: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  android: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1',
};

// Pretend to be another system: the user agent string, plus the newer userAgentData and touch info.
async function as(page, { ua, platform, touch = 0, share = false }) {
  await page.setExtraHTTPHeaders({ 'User-Agent': ua });
  await page.addInitScript(({ ua, platform, touch, share }) => {
    Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => ua });
    Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => (platform === undefined ? undefined : { platform }) });
    Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => touch });
    if (share) {
      window.__shared = [];
      Navigator.prototype.share = (data) => {
        window.__shared.push(data);
        return Promise.resolve();
      };
    } else {
      delete Navigator.prototype.share;
    }
  }, { ua, platform, touch, share });
}

const recommended = (page) => page.$$eval('.platform-tile.recommended', (els) => els.map((el) => el.dataset.platform));

for (const [name, ua, tile] of [
  ['Windows', UA.windows, 'windows'],
  ['Linux', UA.linux, 'linux'],
  ['ChromeOS', UA.chromeos, 'browser'],
]) {
  test(`${name}: its tile is marked, no extra note`, async ({ page }) => {
    await as(page, { ua });
    await page.goto(SITE);
    expect(await recommended(page)).toEqual([tile]);
    const t = await readI18n(page);
    await expect(page.locator('.platform-tile.recommended .plat-pick')).toHaveText(t.en.dlForYou);
    await expect(page.locator('.platform-tile:not(.recommended) .plat-pick').first()).toBeHidden();
    await expect(page.locator('#platformHint')).toBeHidden();
    // The first button of the page says the same, and the marked tile is the first of the list.
    await expect(page.locator('#heroDownload')).toHaveText({ windows: t.en.heroDownload.replace('{system}', 'Windows'), linux: t.en.heroDownload.replace('{system}', 'Linux'), browser: t.en.heroBrowser }[tile]);
    expect(await page.$eval('.platform-tile', (el) => el.dataset.platform)).toBe(tile);
  });
}

test('the newer userAgentData wins over an old user agent string', async ({ page }) => {
  await as(page, { ua: UA.windows, platform: 'Linux' });
  await page.goto(SITE);
  expect(await recommended(page)).toEqual(['linux']);
});

test('Mac: the browser extension is marked, with a note in the page language', async ({ page }) => {
  const seen = watch(page);
  await as(page, { ua: UA.mac, platform: 'macOS' });
  await page.goto(SITE);
  const t = await readI18n(page);
  expect(await recommended(page)).toEqual(['browser']);
  await expect(page.locator('#platformHintText')).toHaveText(t.en.hintMac);
  await expect(page.locator('#shareBtn')).toBeHidden();
  await setLang(page, 'fr');
  await expect(page.locator('#platformHintText')).toHaveText(t.fr.hintMac);
  await expect(page.locator('.platform-tile.recommended .plat-pick')).toHaveText(t.fr.dlForYou);
  expect(seen.external).toEqual([]);
  expect(seen.errors).toEqual([]);
});

test.describe('phones', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('iPhone: no download is marked; a note and a share button to send the page to a computer', async ({ page }) => {
    await as(page, { ua: UA.iphone, touch: 5, share: true });
    await page.goto(SITE);
    const t = await readI18n(page);
    expect(await recommended(page)).toEqual([]);
    await expect(page.locator('#platformHintText')).toHaveText(t.en.hintMobile);
    await page.locator('#shareBtn').click();
    const shared = await page.evaluate(() => window.__shared);
    expect(shared).toHaveLength(1);
    expect(shared[0].url).toBe('https://adnanbkz.github.io/pop_OUT/');
  });

  test('Android without the share sheet: the note, but no button that would do nothing', async ({ page }) => {
    await as(page, { ua: UA.android, platform: 'Android', touch: 5 });
    await page.goto(SITE);
    const t = await readI18n(page);
    await setLang(page, 'ar');
    await expect(page.locator('#platformHintText')).toHaveText(t.ar.hintMobile);
    await expect(page.locator('#shareBtn')).toBeHidden();
    expect(await recommended(page)).toEqual([]);
  });

  test('an iPad asking for the desktop site still counts as a tablet', async ({ page }) => {
    await as(page, { ua: UA.mac, touch: 5 });
    await page.goto(SITE);
    expect(await recommended(page)).toEqual([]);
    await expect(page.locator('#platformHint')).toBeVisible();
  });
});

test('nothing about the system is stored', async ({ page }) => {
  await as(page, { ua: UA.mac, platform: 'macOS' });
  await page.goto(SITE);
  expect(await page.evaluate(() => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage), cookie: document.cookie }))).toEqual({ local: [], session: [], cookie: '' });
});
