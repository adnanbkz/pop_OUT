// The site promises "100% offline": it must work from disk, never call out, and load without errors.
import { test, expect } from '@playwright/test';
import { LANGS, REPO_ROOT, SITE, setLang, watch } from './helpers.mjs';

test.describe('opened from disk (file://)', () => {
  test.use({ locale: 'es-ES' });

  test('site runs its script and picks the visitor language (SIT-18)', async ({ page }) => {
    const seen = watch(page);
    await page.goto(`file://${REPO_ROOT}/site/index.html`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.locator('#heroTitle')).toContainText('mascota');
    expect(seen.errors).toEqual([]);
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
    await page.goto(SITE);
    for (const lang of LANGS) await setLang(page, lang);
    // Scroll to the end so lazy content loads too.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(400);
    expect(seen.errors).toEqual([]);
    expect(seen.external).toEqual([]);
  });
}
