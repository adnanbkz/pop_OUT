// Every language must have every string, so no visitor ever sees a blank or an English leftover.
import { test, expect } from '@playwright/test';
import { LANGS, SITE, readI18n } from './helpers.mjs';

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
