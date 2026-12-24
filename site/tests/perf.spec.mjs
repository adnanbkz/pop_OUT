// Page weight and loading: the first screen must be fast on a slow phone connection.
import { test, expect } from '@playwright/test';
import { DEMO, PRIVACY, SITE } from './helpers.mjs';

const nameOf = (url) => new URL(url).pathname.split('/').at(-1);
const isPet = (url) => /\/pets\/atlas\/(?!place-|icons|faces)[^/]+\.png$/.test(url);

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the page still shows its texts, Mofle, every pet and the downloads (SIT-05)', async ({ page }) => {
    const pictures = new Set();
    page.on('response', (r) => r.ok() && /\.png$/.test(r.url()) && pictures.add(nameOf(r.url())));
    await page.goto(SITE, { waitUntil: 'load' });
    await expect(page.locator('#heroTitle')).toBeVisible();
    expect(await page.$eval('#heroPet .pet', (el) => getComputedStyle(el).backgroundImage)).toContain('/mofle.png');
    await page.locator('#shelf img').scrollIntoViewIfNeeded();
    await expect.poll(() => [...pictures]).toEqual(expect.arrayContaining(['mofle.png', 'faces.png']));
    await expect(page.locator('#shelf img')).toHaveAttribute('alt', /120/);
    expect(await page.locator('a.platform-tile').count()).toBe(4);
    // The policy is text: it needs no script.
    await page.goto(PRIVACY);
    await expect(page.locator('.policy article')).toHaveCount(2);
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test('only the first pet loads until the others come near (SIT-05)', async ({ page }) => {
    const asked = [];
    page.on('request', (r) => asked.push(r.url()));
    await page.goto(SITE, { waitUntil: 'load' });
    await page.waitForTimeout(800);
    expect(asked.filter(isPet).map(nameOf)).toEqual(['mofle.png']);
    for (const later of ['pets.js', 'faces.png']) expect(asked.map(nameOf)).not.toContain(later);
    await page.locator('#pets').scrollIntoViewIfNeeded();
    await expect(page.locator('.face')).toHaveCount(120);
    // Their faces come in one picture. The big one of a pet, when somebody picks it.
    await expect.poll(() => asked.map(nameOf)).toContain('faces.png');
    expect(new Set(asked.filter(isPet).map(nameOf)).size).toBeLessThanOrEqual(2);
    await page.click('[data-pet="nori"]');
    await expect.poll(() => asked.map(nameOf)).toContain('nori.png');
  });

  test('whole page stays under 600 KB and LCP under 2.5 s on slow 4G (SIT-05)', async ({ page }) => {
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
    // Now stop at every section so everything loads, and weigh the whole page. The test server
    // doesn't compress: on the web it is less.
    await page.evaluate(async () => {
      for (const part of document.querySelectorAll('section, footer')) {
        part.scrollIntoView({ behavior: 'instant' });
        await new Promise((go) => setTimeout(go, 150));
      }
    });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    console.log(`site: ${(bytes / 1000).toFixed(0)} KB, LCP ${lcp.toFixed(0)} ms`);
    expect(bytes).toBeLessThan(600_000);
  });

  test('the demo stays under 250 KB', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    let bytes = 0;
    cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
    await page.goto(DEMO, { waitUntil: 'networkidle' });
    expect(bytes).toBeLessThan(250_000);
  });
});
