// Every language must have every string, so no visitor ever sees a blank or an English leftover.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANGS, REPO_ROOT, SITE, readI18n, setLang } from './helpers.mjs';

test('all 5 languages have the same keys, none empty', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  const enKeys = Object.keys(i18n.en).sort();
  for (const lang of LANGS) {
    expect(Object.keys(i18n[lang]).sort(), lang).toEqual(enKeys);
    for (const [key, value] of Object.entries(i18n[lang])) expect(String(value).trim(), `${lang}.${key}`).not.toBe('');
  }
});

test('every data-i18n key in the page exists in the dictionary', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  const keys = await page.$$eval('[data-i18n]', (els) => [...new Set(els.map((el) => el.getAttribute('data-i18n')))]);
  for (const key of keys) expect(Object.keys(i18n.en), key).toContain(key);
});

test('every data-i18n-label key in the page exists in the dictionary', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  const keys = await page.$$eval('[data-i18n-label]', (els) => [...new Set(els.map((el) => el.getAttribute('data-i18n-label')))]);
  expect(keys.length).toBeGreaterThan(5);
  for (const key of keys) expect(Object.keys(i18n.en), key).toContain(key);
});

test('the page as served (what crawlers and no-JS visitors see) matches the English dictionary (SIT-12)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  const html = readFileSync(join(REPO_ROOT, 'site/index.html'), 'utf8');
  expect(html).toContain(`<title>${i18n.en.metaTitle}</title>`);
  expect(html).toContain(`<meta name="description" content="${i18n.en.metaDesc}" />`);
});

test.describe('language memory (SIT-12)', () => {
  test.use({ locale: 'en-US' });

  test('a chosen language survives a reload', async ({ page }) => {
    await page.goto(SITE);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await setLang(page, 'es');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page).toHaveTitle(/mascota/);
  });

  test('a ?lang= link wins, and a later choice drops it from the address', async ({ page }) => {
    await page.goto(`${SITE}?lang=fr`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await setLang(page, 'zh');
    expect(new URL(page.url()).searchParams.has('lang')).toBe(false);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh');
  });
});

test.describe('browser languages in order (SIT-12)', () => {
  test.use({ locale: 'de-DE', extraHTTPHeaders: { 'Accept-Language': 'de-DE,fr;q=0.8' } });

  test('falls through an unsupported first language to the next one', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'languages', { get: () => ['de-DE', 'fr-FR', 'en'] }));
    await page.goto(SITE);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  });
});

test('nothing English is left in titles, names and labels after switching (SIT-12)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  const english = ['Primary navigation', 'Language', 'Switch wallpaper', 'Pat or drag', 'Desktop apps', 'Complete focus goal', 'Art style', 'Mood', 'Highlights', 'views', 'Autoplay', 'Browser', 'unread', 'home'];
  for (const lang of ['es', 'zh', 'ar', 'fr']) {
    await setLang(page, lang);
    await page.click('[data-dock-app="youtube"]');
    const seen = await page.evaluate(() => ({
      title: document.title,
      desc: document.querySelector('meta[name="description"]').content,
      labels: [...document.querySelectorAll('[aria-label], [title]')].flatMap((el) => [el.getAttribute('aria-label'), el.getAttribute('title')]).filter(Boolean),
      texts: [...document.querySelectorAll('.yt-meta span, #simWinTitle, .footer-links a')].map((el) => el.textContent),
    }));
    expect(seen.title, lang).toBe(i18n[lang].metaTitle);
    expect(seen.desc, lang).toBe(i18n[lang].metaDesc);
    for (const text of [...seen.labels, ...seen.texts]) {
      for (const word of english) expect(text, `${lang}: "${text}"`).not.toContain(word);
    }
    await page.click('[data-dock-app="code"]');
  }
});

test('French speaks to the visitor as "tu" everywhere, on the site and in the demo (SIT-U1)', async ({ page }) => {
  // The rest of the French copy says "Nomme ta tâche", "ton écran": no "vous" or "-ez" commands.
  const formal = /\b(?:vous|votre|vos)\b|\b(?!chez\b|assez\b)[a-zà-ÿ]+ez\b/i;
  await page.goto(SITE);
  const site = await readI18n(page);
  for (const [key, value] of Object.entries(site.fr)) expect(String(value), `site fr.${key}`).not.toMatch(formal);
  await page.goto('/demo/index.html');
  const demo = await page.evaluate(() => text.fr); // eslint-disable-line no-undef
  for (const [key, value] of Object.entries(demo)) expect(String(value), `demo fr.${key}`).not.toMatch(formal);
});

test('an open nudge switches language with the page (SIT-12)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  await page.click('[data-dock-app="discord"]');
  await expect(page.locator('#petBubbleText')).toHaveText(i18n.en.nudgeDiscord);
  await setLang(page, 'es');
  await expect(page.locator('#petBubbleText')).toHaveText(i18n.es.nudgeDiscord);
  await expect(page.locator('#bubbleBackBtn')).toHaveText(i18n.es.btnBack);
});

test('privacy links open the Spanish section for Spanish readers, demo links carry the language (SIT-12)', async ({ page }) => {
  await page.goto(SITE);
  await setLang(page, 'es');
  for (const href of await page.$$eval('a[data-privacy-link]', (as) => as.map((a) => a.getAttribute('href')))) expect(href).toBe('privacy.html#es');
  for (const href of await page.$$eval('a[data-demo-link]', (as) => as.map((a) => a.getAttribute('href')))) expect(href).toBe('../demo/index.html?lang=es');
  await setLang(page, 'fr');
  for (const href of await page.$$eval('a[data-privacy-link]', (as) => as.map((a) => a.getAttribute('href')))) expect(href).toBe('privacy.html');
});
