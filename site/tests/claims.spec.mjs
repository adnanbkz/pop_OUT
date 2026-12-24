// What the site promises must match what the downloadable apps actually ship.
import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BOOK, LANGS, PLACES, REPO_ROOT, SITE, readI18n, setLang } from './helpers.mjs';

const html = readFileSync(join(REPO_ROOT, 'site/index.html'), 'utf8');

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

test('Android and iOS are only "coming soon", and there is no Mac app, in every language (SIT-01)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  // Only what is published can be downloaded.
  expect(await page.$$eval('a.platform-tile', (tiles) => tiles.map((t) => t.dataset.platform).sort())).toEqual(['browser', 'linux', 'windows']);
  for (const lang of LANGS) {
    await setLang(page, lang);
    for (const platform of ['android', 'ios']) await expect(page.locator(`.is-soon[data-platform="${platform}"]`), lang).toContainText(i18n[lang].dlSoon);
    expect(i18n[lang].tellMac, lang).toMatch(/Mac/);
  }
});

test('what is not in today\'s download says so, in every language (SIT-01)', async ({ page }) => {
  await page.goto(SITE);
  // v0.3 has ten pets (Pip on Linux) and the earlier look. The list of the day, the six places and
  // the 120 pets come with the next Windows version. When that one is out, this test fails: take the
  // tags off and write petsSub and dlOld again.
  await expect(page.locator('.version-pill')).toHaveText('v0.3');
  for (const lang of LANGS) {
    await setLang(page, lang);
    for (const part of ['#day', '#places']) {
      const tag = page.locator(`${part} [data-i18n="onWindows"]`);
      await expect(tag, `${lang} ${part}`).toBeVisible();
      await expect(tag, `${lang} ${part}`).toContainText('Windows');
    }
    await expect(page.locator('#pets .lead'), lang).toContainText('Windows');
    await expect(page.locator('[data-i18n="dlOld"]'), lang).toBeVisible();
  }
});

test('the pets and places it counts are the ones in the catalogue, in every language (SIT-01)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  const total = String(BOOK.pets.length);
  for (const lang of LANGS) {
    expect(i18n[lang].petsTitle.match(/\d+/g), lang).toEqual([total]);
    expect(i18n[lang].petsSearch.match(/\d+/g), lang).toEqual([total]);
    // Until then: 10 on Windows and in the browser, and Pip on Linux.
    expect(i18n[lang].petsSub.match(/\d+/g), lang).toEqual([total, '10']);
    for (const name of ['Windows', 'Pip', 'Linux']) expect(i18n[lang].petsSub, lang).toContain(name);
  }
  expect(await page.$$eval('input[name="place"]', (all) => all.map((r) => r.value))).toEqual(PLACES);
  for (const place of PLACES) expect(existsSync(join(REPO_ROOT, `pets/atlas/place-${place}.png`)), place).toBe(true);
});

test('it says how the pet calls you back on each system, in every language (SIT-01)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  for (const lang of LANGS) for (const system of ['Windows', 'Linux']) expect(i18n[lang].tryNote, lang).toContain(system);
});

test('no invented reviews, ratings or numbers of users', () => {
  expect(html).not.toMatch(/aggregateRating|reviewCount|ratingValue|testimonial|trusted by/i);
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

test('the first screen explains the idea, in every language (SIT-08)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  const meta = html.match(/<meta name="description" content="([^"]+)"/)[1];
  expect(meta).toMatch(/pick the apps and sites/i);
  for (const lang of LANGS) {
    await setLang(page, lang);
    await expect(page.locator('.hero-sub'), lang).toBeVisible();
    await expect(page.locator('.hero-sub'), lang).toHaveText(i18n[lang].heroSub);
    // "Free and open source · 100% offline" is plain text, not part of any link's name.
    await expect(page.locator('.hero-trust a')).toHaveCount(0);
    await expect(page.locator('.hero-trust')).toContainText(i18n[lang].heroOffline);
    await expect(page.locator('#privacy a[data-i18n="proofCode"]')).toHaveAttribute('href', 'https://github.com/adnanbkz/pop_OUT');
  }
});

// The policy tells everything twice, in English and in Spanish. These are the words of each one.
const POLICY = readFileSync(join(REPO_ROOT, 'docs/PRIVACY.md'), 'utf8').split(/^---$/m).map((text) => text.split('\n'));
const [EN, ES] = POLICY;

test('wherever the policy says window titles are not kept, it names the one exception, in both languages', () => {
  // Windows only: when WebView2 crashes, it leaves a copy of some of its memory on the disk. What each system does
  // by itself when any app crashes is in "Your system". So: the short version and the section about Windows.
  const upToWindows = (lines) => lines.slice(0, lines.indexOf('### Linux'));
  const said = [
    { lines: EN, titles: /window (and tab )?titles?/i, notKept: /doesn't keep|only in memory|isn't saved|never save[ds]?/i, exception: /crash report/ },
    { lines: ES, titles: /títulos? de (la |su |una )?ventanas?|títulos de ventanas/i, notKept: /no guarda|solo en memoria|no se guarda|nunca (se )?guardan?/i, exception: /informe de fallos/ },
  ];
  for (const { lines, titles, notKept, exception } of said) {
    const promises = upToWindows(lines).filter((line) => titles.test(line) && notKept.test(line));
    // The short version, the app in front, the list of open apps and the statistics.
    expect(promises.length).toBeGreaterThanOrEqual(4);
    expect(promises.filter((line) => !exception.test(line))).toEqual([]);
  }
});

test('the policy says when the crash reports of WebView2 are deleted, in both languages', () => {
  const about = (lines) => lines.find((line) => line.startsWith('  Microsoft Edge WebView2'));
  expect(about(EN)).toMatch(/deletes these reports each time it opens.*\*\*Delete my diary\*\* deletes them too/);
  expect(about(ES)).toMatch(/borra estos informes cada vez que se abre.*\*\*Borrar mi diario\*\* también los borra/);
});

test('the policy tells what each system does by itself when the app stops working, in both languages', () => {
  // Windows' report is its own, not WebView2's, and the app does nothing about it. The memory goes only with that setting.
  const system = (lines, title) => lines.find((line) => line.startsWith(`- **${title}.**`));
  expect(system(EN, 'Your system')).toMatch(/Windows can send Microsoft its own error report.*optional diagnostic data/);
  expect(system(ES, 'Tu sistema')).toMatch(/Windows puede enviar a Microsoft su propio informe de errores.*datos de diagnóstico opcionales/);
  // From the systems' own documentation: Apple's Mac User Guide, systemd-coredump(8) and Ubuntu's page about Apport.
  // systemd kept the copy three days until version 256, and two weeks since then (its NEWS and tmpfiles.d/systemd.conf).
  expect(system(EN, 'Your system')).toMatch(/macOS.*only with your permission.*Linux.*copy of the memory.*after a few days, or two weeks in its newer versions.*Ubuntu asks/);
  expect(system(ES, 'Tu sistema')).toMatch(/macOS.*solo con tu permiso.*Linux.*copia de la memoria.*a los pocos días, o a las dos semanas en sus versiones más nuevas.*Ubuntu te pregunta/);
});
