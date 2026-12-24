// Link previews and search engines (SIT-15): every page says what it is, with an image that exists,
// and none of it makes the page load anything from another host.
import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT, watch } from './helpers.mjs';

const BASE = 'https://adnanbkz.github.io/pop_OUT/';
const read = (file) => readFileSync(join(REPO_ROOT, file), 'utf8');
const meta = (html, attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1];
const link = (html, rel) => html.match(new RegExp(`<link rel="${rel}" href="([^"]*)"`))?.[1];
// A published address under BASE -> the file in the repository (the site is published at the root).
const fileFor = (url) => join(REPO_ROOT, 'site', url.slice(BASE.length));

for (const [file, url] of [['site/index.html', BASE], ['demo/index.html', `${BASE}demo/`]]) {
  test(`${file} has canonical, Open Graph and Twitter card tags`, () => {
    const html = read(file);
    expect(link(html, 'canonical')).toBe(url);
    expect(meta(html, 'property', 'og:url')).toBe(url);
    expect(meta(html, 'property', 'og:type')).toBe('website');
    expect(meta(html, 'property', 'og:title')).toBeTruthy();
    expect(meta(html, 'property', 'og:description')).toBe(meta(html, 'name', 'description'));
    expect(meta(html, 'name', 'twitter:card')).toBe('summary_large_image');
    const image = meta(html, 'property', 'og:image');
    expect(image.startsWith(BASE)).toBe(true);
    expect(existsSync(fileFor(image)), image).toBe(true);
    expect(link(html, 'apple-touch-icon')).toMatch(/icon-180\.png$/);
  });
}

test('the share image is 1200×630 and the touch icon 180×180', async ({ page }) => {
  await page.goto('/site/index.html');
  const size = (src) => page.evaluate(async (s) => {
    const img = new Image();
    img.src = s;
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  }, src);
  expect(await size('/site/assets/og-image.jpg')).toEqual([1200, 630]);
  expect(await size('/site/assets/icon-180.png')).toEqual([180, 180]);
  // Not loaded by the page itself: it is only for link previews.
  const html = read('site/index.html');
  expect(html).not.toMatch(/src="[^"]*og-image/);
});

test('the structured data is valid JSON and describes the app honestly', () => {
  const html = read('site/index.html');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  expect(blocks).toHaveLength(1);
  const data = JSON.parse(blocks[0][1]);
  expect(data['@type']).toBe('SoftwareApplication');
  expect(data.url).toBe(BASE);
  expect(data.offers.price).toBe('0');
  expect(data.license).toMatch(/MIT/);
  // Only what ships today: no Android or iOS until they are out of "coming soon".
  expect(data.operatingSystem).not.toMatch(/android|ios/i);
  expect(existsSync(fileFor(data.image))).toBe(true);
});

test('the 404 page needs no other file and links home in all 5 languages', async ({ page }) => {
  const html = read('site/404.html');
  // The picture is written inside the page (data:), so nothing is asked for.
  expect(html).not.toMatch(/\s(?:src|href)="(?!https:\/\/adnanbkz\.github\.io\/pop_OUT\/|data:image\/png;base64,)/);
  const homes = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  expect(homes.map((h) => new URL(h).searchParams.get('lang')).sort()).toEqual(['ar', 'en', 'es', 'fr', 'zh']);
  for (const h of homes) expect(h.startsWith(BASE)).toBe(true);
  const seen = watch(page);
  const asked = [];
  page.on('request', (r) => !r.url().startsWith('data:') && asked.push(new URL(r.url()).pathname));
  await page.goto('/site/404.html');
  expect(await page.$eval('img', (img) => img.decode().then(() => img.naturalWidth))).toBe(64);
  expect(asked.filter((path) => path !== '/favicon.ico')).toEqual(['/site/404.html']);
  await expect(page.locator('li[lang="ar"]')).toHaveAttribute('dir', 'rtl');
  expect(seen.errors).toEqual([]);
  expect(seen.external).toEqual([]);
});
