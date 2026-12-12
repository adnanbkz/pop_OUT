// What the site promises must match what the downloadable apps actually ship.
import { test, expect } from '@playwright/test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANGS, REPO_ROOT, SITE, readI18n, setLang } from './helpers.mjs';

const html = readFileSync(join(REPO_ROOT, 'site/index.html'), 'utf8');
const dirs = (p) => readdirSync(join(REPO_ROOT, p), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const windowsPets = dirs('windows/public/pets');
const extensionPets = dirs('extension/pets');
// The Linux app shows Pip from desktop/ui/pip.png (or, later, a pets folder).
const linuxHasPet = (id) => existsSync(join(REPO_ROOT, `desktop/ui/${id}.png`)) || existsSync(join(REPO_ROOT, `desktop/ui/pets/${id}`));

test('no unmeasured "~0% idle CPU" claim anywhere (SIT-01)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  expect(html).not.toContain('~0%');
  for (const lang of LANGS) {
    for (const [key, value] of Object.entries(i18n[lang])) expect(value, `${lang}.${key}`).not.toContain('~0%');
  }
});

test('meta description only lists Android and iOS as coming soon (SIT-01)', () => {
  const meta = html.match(/<meta name="description" content="([^"]+)"/)[1];
  if (/android|ios/i.test(meta)) expect(meta).toMatch(/coming soon/i);
  expect(meta).toMatch(/beta/i);
});

test('every feature tile says which apps have it, in every language (SIT-01)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  for (const lang of LANGS) {
    await setLang(page, lang);
    const tiles = await page.$$eval('.alcove-item', (items) =>
      items.map((el) => ({ label: el.querySelector('[data-i18n^="feat"]').getAttribute('data-i18n'), where: el.querySelector('.where')?.textContent.trim() || '' })),
    );
    expect(tiles).toHaveLength(8);
    for (const t of tiles) expect(t.where, `${lang} ${t.label}`).not.toBe('');
    // The unreleased mobile features are labelled "coming soon".
    for (const label of ['feat3', 'feat4']) expect(tiles.find((t) => t.label === label).where).toBe(i18n[lang].dlSoon);
  }
});

test('pets heading counts only the pets Windows ships (SIT-01)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  for (const lang of LANGS) {
    const title = i18n[lang].petsTitle;
    const count = Number(title.match(/\d+/)?.[0]);
    if (count > extensionPets.length) {
      expect(title, lang).toContain('Windows');
      expect(count, lang).toBe(windowsPets.length);
    }
  }
});

test('each pet badge matches the apps that really ship that pet (SIT-01)', async ({ page }) => {
  await page.goto(SITE);
  const pets = await page.$$eval('.pet-pedestal', (cards) => cards.map((c) => ({ id: c.dataset.pickPet, where: c.querySelector('.pet-where')?.dataset.where })));
  expect(pets).toHaveLength(windowsPets.length);
  for (const { id, where } of pets) {
    expect(['all', 'win-browser', 'win'], id).toContain(where);
    expect(windowsPets, id).toContain(id);
    if (where === 'all' || where === 'win-browser') expect(extensionPets, `${id} in the extension`).toContain(id);
    if (where === 'all') expect(linuxHasPet(id), `${id} in the Linux app`).toBe(true);
  }
});

test('the header says beta and every live download has an install note, in every language (SIT-02)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  expect(i18n.en.betaWord).toMatch(/beta/i);
  // The version comes from the HTML (see version.spec.mjs); each language adds its word for "beta".
  const version = (await page.textContent('.version-pill')).trim();
  expect(version).toMatch(/^v\d+\.\d+$/);
  for (const lang of LANGS) {
    await setLang(page, lang);
    const pill = (await page.textContent('.beta-pill')).replace(/\s+/g, ' ').trim();
    expect(pill, lang).toBe(`${version} ${i18n[lang].betaWord}`);
    const notes = await page.$$eval('.platform-tile:not(.is-soon)', (tiles) => tiles.map((t) => t.querySelector('.plat-note')?.textContent.trim() || ''));
    expect(notes.length, lang).toBeGreaterThan(0);
    for (const note of notes) expect(note, lang).not.toBe('');
  }
});

test('the hero explains the mechanic and the GitHub button says GitHub, in every language (SIT-08)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  const meta = html.match(/<meta name="description" content="([^"]+)"/)[1];
  expect(meta).toMatch(/pick the apps and sites/i);
  for (const lang of LANGS) {
    await setLang(page, lang);
    await expect(page.locator('.hero-sub'), lang).toBeVisible();
    await expect(page.locator('.hero-sub'), lang).toHaveText(i18n[lang].heroSub);
    const github = page.locator('.hero-actions a[href^="https://github.com/"]');
    await expect(github, lang).toHaveAccessibleName(/GitHub/);
    // "100% offline · MIT" is a plain badge, not part of any link's name.
    await expect(page.locator('.hero-trust a')).toHaveCount(0);
    await expect(page.locator('.hero-trust')).toContainText(i18n[lang].heroCtaOpen);
  }
});
