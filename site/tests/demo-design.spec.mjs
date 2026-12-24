// The demo looks like the site: same colour tokens (light and dark), same header, same Pip.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEMO, PLACES, REPO_ROOT, SITE, drawing } from './helpers.mjs';

test('the demo wears the site\'s clothes: same stylesheets, and no colour of its own (SIT-U4)', () => {
  const sheets = (file) => [...readFileSync(join(REPO_ROOT, file), 'utf8').matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1].split('/').slice(-2).join('/'));
  expect(sheets('site/index.html')).toEqual(['design/retro.css', 'styles.css']);
  expect(sheets('demo/index.html')).toEqual(['design/retro.css', 'site/styles.css', 'style.css']);
  expect(readFileSync(join(REPO_ROOT, 'demo/style.css'), 'utf8')).not.toMatch(/#[0-9a-f]{3,8}\b(?=[^{]*[;}])|rgba?\(|hsl/i);
});

test('the demo pet is the apps\' Pip, and its mood follows the scenario (SIT-U4)', async ({ page }) => {
  await page.goto(DEMO);
  expect(await page.$eval('#pip', (el) => el.style.backgroundImage)).toContain('/pets/atlas/pip.png');
  const mood = () => page.getAttribute('#pip', 'data-mood');
  expect(await mood()).toBe('idle');
  await page.click('[data-mode="drift"]');
  expect(await mood()).toBe('alert');
  await page.click('[data-mode="return"]');
  expect(await mood()).toBe('happy');
});

test('"Change place" goes through the six places and back to the first', async ({ page }) => {
  await page.goto(DEMO);
  const seen = [];
  for (let i = 0; i < PLACES.length; i += 1) {
    seen.push(await page.getAttribute('html', 'data-theme'));
    await page.click('#move');
  }
  expect(seen).toEqual(PLACES);
  await expect(page.locator('html')).toHaveAttribute('data-theme', PLACES[0]);
});

test('the demo header has the site\'s brand, 5 languages and a Download link (SIT-U4)', async ({ page }) => {
  await page.goto(DEMO);
  await expect(page.locator('header .nav-brand .logo')).toHaveText('pop_OUT');
  await expect(page.locator('header .lang-btn')).toHaveCount(5);
  await expect(page.locator('header .nav-cta')).toHaveAttribute('href', /\.\.\/site\/index\.html\?lang=\w+#download$/);
  const bar = (url) => page.goto(url).then(() => page.$eval('#navbar', (el) => getComputedStyle(el).backgroundColor));
  expect(await bar(DEMO)).toBe(await bar(SITE));
});

test('Pip stops moving off screen, and only changes its pose under reduced motion (SIT-U4)', async ({ page }) => {
  // A short window, so scrolling to the end really takes the scene off screen.
  await page.setViewportSize({ width: 1280, height: 480 });
  await page.goto(DEMO);
  // How many drawings it goes through in a while.
  const moves = async () => {
    const seen = new Set();
    for (let i = 0; i < 15; i += 1) {
      seen.add(await drawing(page, '#pip'));
      await page.waitForTimeout(100);
    }
    return seen.size;
  };
  await page.click('[data-mode="drift"]');
  expect(await moves()).toBeGreaterThan(2);
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await page.waitForTimeout(300);
  expect(await moves()).toBe(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(DEMO);
  const calm = await drawing(page, '#pip');
  await page.click('[data-mode="drift"]');
  expect(await moves()).toBe(1);
  // The pose still tells that something has changed.
  expect(await drawing(page, '#pip')).not.toBe(calm);
});
