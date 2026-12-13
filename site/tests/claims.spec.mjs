// What the site promises must match what the downloadable apps actually ship.
import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANGS, REPO_ROOT, SITE, readI18n, setLang, subfolders } from './helpers.mjs';

const html = readFileSync(join(REPO_ROOT, 'site/index.html'), 'utf8');
const dirs = (p) => subfolders(join(REPO_ROOT, p));
const windowsPets = dirs('windows/public/pets');
const extensionPets = dirs('extension/pets');
// The Linux app shows Pip from desktop/ui/pip-sprites.png (pip.png in older versions, or, later,
// a pets folder).
const linuxHasPet = (id) => [`desktop/ui/${id}-sprites.png`, `desktop/ui/${id}.png`, `desktop/ui/pets/${id}`].some((p) => existsSync(join(REPO_ROOT, p)));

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

test('the presets tile promises website presets only if every app it names has them (SIT-01)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  // Linux presets list apps, not websites: a browser counts as one app (desktop/README.md,
  // "How Linux differs"). While the tile names Linux, its label must not mention sites.
  const where = html.match(/data-i18n="feat5"[\s\S]*?data-where="([^"]+)"/)[1];
  if (!where.split('-').includes('linux')) return;
  const siteWord = { en: /site/i, es: /web/i, fr: /site/i, zh: /网站/, ar: /مواقع/ };
  for (const lang of LANGS) expect(i18n[lang].feat5, lang).not.toMatch(siteWord[lang]);
});

test('pets heading counts the pets of every app it names (SIT-01)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  for (const lang of LANGS) {
    const title = i18n[lang].petsTitle;
    const count = Number(title.match(/\d+/)?.[0]);
    // A count above one (Linux has only Pip) must name Windows and match what Windows ships.
    if (count > 1) {
      expect(title, lang).toContain('Windows');
      expect(count, lang).toBe(windowsPets.length);
    }
    // If it names the browser too, the extension must ship that many pets.
    if (title.toLowerCase().includes(i18n[lang].dlBrowser.toLowerCase())) expect(count, `${lang}: pets in the extension`).toBe(extensionPets.length);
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

test('the Linux tile lists the packages and processors the release builds (SIT-01)', () => {
  const tile = html.match(/data-platform="linux"[\s\S]*?<span class="plat-meta">([\s\S]*?)<\/span>/)[1];
  const listed = tile.split(/<br\s*\/?>|·/).map((s) => s.trim()).filter(Boolean);
  // Tauri's bundle targets, and the file each one leaves in the release.
  const formats = { deb: ['DEB', '*.deb'], rpm: ['RPM', '*.rpm'], appimage: ['AppImage', '*.AppImage'] };
  const targets = JSON.parse(readFileSync(join(REPO_ROOT, 'desktop/src-tauri/tauri.conf.json'), 'utf8')).bundle.targets;
  const release = readFileSync(join(REPO_ROOT, '.github/workflows/release.yml'), 'utf8');
  const shipped = targets.filter((t) => formats[t] && release.includes(`'${formats[t][1]}'`)).map((t) => formats[t][0]);
  const arches = { x64: 'amd64', ARM64: 'arm64' };
  for (const [name, arch] of Object.entries(arches)) if (new RegExp(`arch: ${arch}\\b`).test(release)) shipped.push(name);
  expect(listed.toSorted()).toEqual(shipped.toSorted());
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
