// The demo (demo/) must speak the visitor's language, share the site's language choice and stay offline.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANGS, REPO_ROOT, SITE, setLang, watch } from './helpers.mjs';

const DEMO = '/demo/index.html';
// demo.js is a classic script, so its top-level `text` table is reachable by name.
const readText = (page) => page.evaluate(() => text); // eslint-disable-line no-undef
const pickDemoLang = async (page, lang) => {
  await page.click(`.lang-btn[data-lang="${lang}"]`);
  await page.waitForFunction((l) => document.documentElement.lang === l, lang);
};

test('all 5 demo languages have the same keys, none empty (SIT-07)', async ({ page }) => {
  await page.goto(DEMO);
  const text = await readText(page);
  expect(Object.keys(text).sort()).toEqual([...LANGS].sort());
  const enKeys = Object.keys(text.en).sort();
  for (const lang of LANGS) {
    expect(Object.keys(text[lang]).sort(), lang).toEqual(enKeys);
    for (const [key, value] of Object.entries(text[lang])) expect(String(value).trim(), `${lang}.${key}`).not.toBe('');
  }
  const used = await page.$$eval('[data-copy], [data-label]', (els) => els.map((el) => el.dataset.copy || el.dataset.label));
  for (const key of used) expect(enKeys, key).toContain(key);
});

test('the demo as served is English, matching the English table (SIT-07)', async ({ page }) => {
  await page.goto(DEMO);
  const text = await readText(page);
  const html = readFileSync(join(REPO_ROOT, 'demo/index.html'), 'utf8');
  expect(html).toContain('<html lang="en">');
  expect(html).toContain(`<title>${text.en.title}</title>`);
  expect(html).toContain(`<meta name="description" content="${text.en.metaDesc}">`);
});

test.describe('English browser (SIT-07)', () => {
  test.use({ locale: 'en-US' });

  test('opens in English, and a choice survives a reload', async ({ page }) => {
    await page.goto(DEMO);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('h1')).toHaveText('Find yourfocus again.');
    await pickDemoLang(page, 'es');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    const text = await readText(page);
    await expect(page).toHaveTitle(text.es.title);
    expect(await page.getAttribute('meta[name="description"]', 'content')).toBe(text.es.metaDesc);
  });

  test('follows the language picked on the site, and leads back in it', async ({ page }) => {
    await page.goto(SITE);
    await setLang(page, 'fr');
    await page.locator('a[data-demo-link]').first().click();
    await page.waitForURL(/\/demo\/index\.html\?lang=fr/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    // Even without the ?lang= link, the shared choice is used.
    await page.goto(DEMO);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    for (const href of await page.$$eval('a[data-site-link]', (as) => as.map((a) => a.getAttribute('href')))) expect(href).toMatch(/\?lang=fr(#|$)/);
    await expect(page.locator('.lang-btn[aria-pressed="true"]')).toHaveAttribute('data-lang', 'fr');
  });
});

test.describe('Arabic browser (SIT-07)', () => {
  test.use({ locale: 'ar-MA' });

  test('reads right to left, while the 3D scene keeps its layout', async ({ page }) => {
    await page.goto(DEMO);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('#stage')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('#timer')).toHaveText(/^00:00/);
  });
});

for (const vp of [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone', width: 390, height: 844 },
  { name: 'small phone', width: 320, height: 640 },
]) {
  test(`demo: no errors, no external requests and no sideways scroll in any language at ${vp.name} size (SIT-07)`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const seen = watch(page);
    await page.goto(DEMO);
    for (const lang of LANGS) {
      await pickDemoLang(page, lang);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, lang).toBeLessThanOrEqual(0);
    }
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(300);
    expect(seen.errors).toEqual([]);
    expect(seen.external).toEqual([]);
  });
}
