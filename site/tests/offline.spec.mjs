// The site works offline, like the apps: it must work from disk, never call out, and load without errors.
import { test, expect } from '@playwright/test';
import { BOOK, DEMO, LANGS, PRIVACY, SITE, onDisk, setLang, watch } from './helpers.mjs';

test.describe('opened from disk (file://)', () => {
  test.use({ locale: 'es-ES' });

  test('site runs its script and picks the visitor language (SIT-18)', async ({ page }) => {
    const seen = watch(page);
    await page.goto(onDisk('site/index.html'));
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.locator('#heroTitle')).toContainText('mascota');
    // The pets' data come as a script, because a page from disk can't read other files.
    await page.locator('#pets').scrollIntoViewIfNeeded();
    await expect(page.locator('.face')).toHaveCount(BOOK.pets.length);
    expect(seen.errors).toEqual([]);
  });

  test('the demo and the policy work from disk too', async ({ page }) => {
    const seen = watch(page);
    await page.goto(onDisk('demo/index.html'));
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await page.click('#session-action');
    await expect(page.locator('#timer')).not.toHaveText(/^00:00/);
    await page.goto(onDisk('site/privacy.html'));
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    expect(seen.errors).toEqual([]);
    expect(seen.external).toEqual([]);
  });
});

for (const vp of [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone', width: 390, height: 844 },
  { name: 'small phone', width: 320, height: 640 },
]) {
  test(`no errors and no external requests in any language at ${vp.name} size`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const seen = watch(page);
    const missing = [];
    page.on('response', (r) => r.status() >= 400 && missing.push(r.url()));
    for (const url of [SITE, PRIVACY, DEMO]) {
      await page.goto(url);
      for (const lang of LANGS) await setLang(page, lang);
      // Stop at every section, so that what waits to be near loads too.
      await page.evaluate(async () => {
        for (const part of document.querySelectorAll('section, footer')) {
          part.scrollIntoView({ behavior: 'instant' });
          await new Promise((go) => setTimeout(go, 100));
        }
      });
    }
    expect(missing).toEqual([]);
    expect(seen.errors).toEqual([]);
    expect(seen.external).toEqual([]);
  });
}
