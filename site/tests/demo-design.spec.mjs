// The demo looks like the site: same colour tokens (light and dark), same header, same Pip.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT, SITE } from './helpers.mjs';

// Custom properties declared in the first `:root { ... }` block after `from` in a stylesheet.
function tokens(file, from = 0) {
  const css = readFileSync(join(REPO_ROOT, file), 'utf8');
  const start = css.indexOf(':root {', from);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
const darkStart = (file) => readFileSync(join(REPO_ROOT, file), 'utf8').indexOf('@media (prefers-color-scheme: dark)');

test('every demo colour token has the same value as on the site, light and dark (SIT-U4)', () => {
  const pairs = [
    [tokens('site/styles.css'), tokens('demo/style.css')],
    [tokens('site/styles.css', darkStart('site/styles.css')), tokens('demo/style.css', darkStart('demo/style.css'))],
  ];
  for (const [site, demo] of pairs) {
    expect(Object.keys(demo).length).toBeGreaterThan(5);
    for (const [name, value] of Object.entries(demo)) expect(`${name}: ${value}`).toBe(`${name}: ${site[name]}`);
  }
});

test('the demo pet is the site\'s Pip, and its mood follows the scenario (SIT-U4)', async ({ page }) => {
  await page.goto('/demo/index.html');
  const sheet = await page.$eval('#pip', (el) => getComputedStyle(el).backgroundImage);
  expect(sheet).toContain('/site/assets/pets/pip/sprites.webp');
  const mood = () => page.getAttribute('#pip', 'data-mood');
  expect(await mood()).toBe('idle');
  await page.click('[data-mode="drift"]');
  expect(await mood()).toBe('alert');
  await page.click('[data-mode="return"]');
  expect(await mood()).toBe('happy');
  // The same sheet the site's hero uses: one download for both pages on the web.
  await page.goto(SITE);
  const heroSheet = await page.$eval('#desktopPetSprite', (el) => getComputedStyle(el).backgroundImage);
  expect(heroSheet).toBe(sheet);
});

test('the demo header has the site\'s brand, 5 languages and a Download link (SIT-U4)', async ({ page }) => {
  await page.goto('/demo/index.html');
  await expect(page.locator('header .brand-squircle img')).toBeVisible();
  await expect(page.locator('header .lang-btn')).toHaveCount(5);
  await expect(page.locator('header .nav-cta')).toHaveAttribute('href', /\.\.\/site\/index\.html\?lang=\w+#download$/);
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe('rgb(255, 244, 232)');
});

test.describe('dark system setting (SIT-U4)', () => {
  test.use({ colorScheme: 'dark' });

  test('the demo turns dark with the site', async ({ page }) => {
    await page.goto('/demo/index.html');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(23, 19, 15)');
  });
});

test('Pip stops animating off screen, and rests under reduced motion (SIT-U4)', async ({ page }) => {
  // A short window, so scrolling to the end really takes the scene off screen.
  await page.setViewportSize({ width: 1280, height: 480 });
  await page.goto('/demo/index.html');
  const state = () => page.$eval('#pip', (el) => getComputedStyle(el).animationPlayState);
  await expect.poll(state).toBe('running');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(state).toBe('paused');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await page.$eval('#pip', (el) => getComputedStyle(el).animationName)).toBe('none');
});
