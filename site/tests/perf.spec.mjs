// Page weight and loading: the first screen must be fast on a slow phone connection.
import { test, expect } from '@playwright/test';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT, SITE, subfolders } from './helpers.mjs';

const PETS = subfolders(join(REPO_ROOT, 'windows/public/pets'));
const isSheet = (url) => /\/assets\/pets\/[^/]+\/sprites\./.test(url);
const petOf = (url) => url.match(/\/assets\/pets\/([^/]+)\//)[1];

test('the pet list counts folders only, not stray files like .DS_Store (SIT-05)', ({}, testInfo) => {
  // Finder drops a .DS_Store into folders it opens; git ignores it, so it can sit there unseen.
  const dir = testInfo.outputPath('pets');
  mkdirSync(join(dir, 'pip'), { recursive: true });
  writeFileSync(join(dir, '.DS_Store'), '');
  expect(subfolders(dir)).toEqual(['pip']);
});

test('every pet has a 1024×1280 WebP sheet and no PNG copy (SIT-05)', async ({ page }) => {
  await page.goto(SITE);
  for (const id of PETS) {
    expect(existsSync(join(REPO_ROOT, `site/assets/pets/${id}/sprites.png`)), `${id} png`).toBe(false);
    const size = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    }, `/site/assets/pets/${id}/sprites.webp`);
    expect(size, id).toEqual([1024, 1280]);
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the shelf still shows every pet (SIT-05)', async ({ page }) => {
    const sheets = new Set();
    page.on('response', (r) => isSheet(r.url()) && r.ok() && sheets.add(petOf(r.url())));
    await page.goto(SITE, { waitUntil: 'load' });
    const images = await page.$$eval('.shelf-sprite', (els) => els.map((el) => getComputedStyle(el).backgroundImage));
    expect(images).toHaveLength(PETS.length);
    for (const image of images) expect(image).toMatch(/\/assets\/pets\/[^/]+\/sprites\.webp/);
    await expect.poll(() => sheets.size).toBe(PETS.length);
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test('only the hero pet loads until the shelf comes near (SIT-05)', async ({ page }) => {
    const sheets = [];
    page.on('request', (r) => isSheet(r.url()) && sheets.push(petOf(r.url())));
    await page.goto(SITE, { waitUntil: 'load' });
    await page.waitForTimeout(800);
    expect(sheets).toEqual(['pip']);
    await page.locator('#pets').scrollIntoViewIfNeeded();
    await expect.poll(() => sheets.includes('kuma') && sheets.includes('axo')).toBe(true);
    expect(sheets.every((id) => PETS.includes(id))).toBe(true);
  });

  test('whole page stays under 1 MB and LCP under 2.5 s on slow 4G (SIT-05)', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    // "Slow 4G"-like: 150 ms round trip, 1.6 Mbps down.
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    let bytes = 0;
    cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
    await page.addInitScript(() => {
      window.__lcp = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.__lcp = e.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    });
    await page.goto(SITE, { waitUntil: 'load', timeout: 30_000 });
    await page.waitForTimeout(300);
    const lcp = await page.evaluate(() => window.__lcp);
    expect(lcp).toBeGreaterThan(0);
    expect(lcp).toBeLessThan(2500);
    // Now scroll through everything so every sheet loads, and weigh the whole page.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.locator('#pets').scrollIntoViewIfNeeded();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    expect(bytes).toBeLessThan(1_000_000);
  });
});
