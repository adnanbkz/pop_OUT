// The site and the demo link to each other, in the repository and once published (on Vercel).
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildPages, checkOutDir, defaultOutDir, leavesFolder, siteUrlFromEnv } from './build-pages.mjs';
import { BOOK, REPO_ROOT, watch } from './helpers.mjs';
import { checkLinks } from './links.mjs';

// The build copies site/ into its output, and Node refuses to copy a folder into itself. Playwright's
// output folder is site/tests/test-results by default (as in CI), which is inside site/, so the
// test builds go to the system's temp folder instead and are removed afterwards.
const built = [];
function tempSite() {
  const out = join(mkdtempSync(join(tmpdir(), 'popout-pages-')), '_site');
  built.push(dirname(out));
  return out;
}
test.afterAll(() => {
  for (const dir of built) rmSync(dir, { recursive: true, force: true });
});

test('the published folder has no broken local link, asset or #fragment (SIT-14)', async () => {
  const out = buildPages(tempSite());
  expect(checkLinks(out).broken).toEqual([]);
});

test('the published pages name the real address, not the github.io placeholder', () => {
  expect(siteUrlFromEnv({})).toBe('https://adnanbkz.github.io/pop_OUT/');
  expect(siteUrlFromEnv({ VERCEL_PROJECT_PRODUCTION_URL: 'pop-out.vercel.app' })).toBe('https://pop-out.vercel.app/');
  expect(siteUrlFromEnv({ SITE_URL: 'https://popout.example/', VERCEL_PROJECT_PRODUCTION_URL: 'x.vercel.app' })).toBe('https://popout.example/');
  expect(() => siteUrlFromEnv({ SITE_URL: 'popout.example' })).toThrow(/https/);
  const out = buildPages(tempSite(), 'https://popout.example/');
  for (const file of ['index.html', '404.html', 'privacy.html', 'demo/index.html']) {
    expect(readFileSync(join(out, file), 'utf8'), file).not.toContain('adnanbkz.github.io');
  }
  expect(readFileSync(join(out, 'index.html'), 'utf8')).toContain('<link rel="canonical" href="https://popout.example/"');
  expect(readFileSync(join(out, 'demo/index.html'), 'utf8')).toContain('<link rel="canonical" href="https://popout.example/demo/"');
  expect(readFileSync(join(out, '404.html'), 'utf8')).toContain('href="https://popout.example/?lang=en"');
});

test('the build refuses links that would leave the published folder (SIT-14)', () => {
  expect(leavesFolder('<a href="../demo/index.html">', false)).toBe(true);
  expect(leavesFolder('<a href="demo/index.html">', false)).toBe(false);
  expect(leavesFolder('<a href="../index.html#download">', true)).toBe(false);
  expect(leavesFolder('<a href="../site/index.html">', true)).toBe(true);
  expect(leavesFolder('<a href="../../x.html">', true)).toBe(true);
  expect(leavesFolder('url("../pets/atlas/icons.png")', false)).toBe(true);
  expect(leavesFolder('<link href="../design/retro.css">', true)).toBe(true);
  expect(leavesFolder('<link href="../look/retro.css">', true)).toBe(false);
});

test('the build only writes into a folder named _site, away from the sources (SIT-14)', () => {
  // checkOutDir only looks at the path; nothing is deleted here.
  for (const bad of ['.', 'site', 'demo', 'design/_site', 'pets/_site', 'site/assets', 'site/_site', 'demo/_site', 'site/tests/test-results/_site', '..']) {
    expect(() => checkOutDir(join(REPO_ROOT, bad)), bad).toThrow(/Refusing/);
  }
  // A folder named _site that holds the repository.
  expect(() => checkOutDir('/work/_site', '/work/_site/pop_OUT')).toThrow(/holds the repository/);
  // What Vercel (vercel.json) and these tests use.
  expect(() => checkOutDir(join(REPO_ROOT, '_site'))).not.toThrow();
  expect(() => checkOutDir(join(tmpdir(), 'popout-pages-x', '_site'))).not.toThrow();
  // What a local build uses when no folder is given: outside the repository.
  expect(() => checkOutDir(defaultOutDir())).not.toThrow();
  expect(defaultOutDir().startsWith(REPO_ROOT)).toBe(false);
});

test('a local build with no folder given leaves nothing in the repository to commit (R2-2)', () => {
  // Run the script as a person would, from the repository root, with its own temp folder.
  const tmp = mkdtempSync(join(tmpdir(), 'popout-pages-'));
  built.push(tmp);
  const run = spawnSync(process.execPath, [join(REPO_ROOT, 'site/tests/build-pages.mjs')], {
    cwd: REPO_ROOT,
    // Each system looks at a different one.
    env: { ...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp, CI: '' },
    encoding: 'utf8',
  });
  expect(run.status, run.stderr).toBe(0);
  const out = join(tmp, 'popout-pages', '_site');
  expect(run.stdout).toContain(`Pages folder ready: ${out}`);
  expect(run.stdout).not.toContain('inside the repository');
  expect(existsSync(join(out, 'index.html'))).toBe(true);
  expect(existsSync(join(out, 'demo', 'index.html'))).toBe(true);
});

test('a refused folder is left untouched (SIT-14)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'popout-pages-'));
  built.push(dir);
  const work = join(dir, 'site');
  mkdirSync(work);
  writeFileSync(join(work, 'unsaved.txt'), 'work in progress');
  expect(() => buildPages(work)).toThrow(/Refusing/);
  expect(existsSync(join(work, 'unsaved.txt'))).toBe(true);
});

test('published: the demo leads to the site downloads and back (SIT-14)', async ({ page }) => {
  const out = buildPages(tempSite());
  const at = (url) => fileURLToPath(url.split(/[?#]/)[0]);
  await page.goto(pathToFileURL(join(out, 'demo/index.html')).href);
  await page.locator('.takeaway .primary').click();
  await page.waitForURL(/\/index\.html(\?[^#]*)?#download$/);
  expect(at(page.url())).toBe(join(out, 'index.html'));
  await expect(page.locator('#download')).toBeVisible();
  await page.locator('a[data-demo-link]').first().click();
  await page.waitForURL(/\/demo\/index\.html/);
  expect(at(page.url())).toBe(join(out, 'demo', 'index.html'));
});

test('published: every page finds its pictures, letters and scripts, with nothing from the repository', async ({ page }) => {
  const out = buildPages(tempSite());
  const seen = watch(page);
  const missing = [];
  page.on('requestfailed', (r) => missing.push(r.url()));
  for (const file of ['index.html', 'privacy.html', 'demo/index.html', '404.html']) {
    await page.goto(pathToFileURL(join(out, file)).href);
    await page.evaluate(async () => {
      // Section by section, so that everything that waits to be near has its turn.
      for (const part of document.querySelectorAll('section, footer')) {
        part.scrollIntoView({ behavior: 'instant' });
        await new Promise((go) => setTimeout(go, 120));
      }
    });
    if (file === 'index.html') await expect(page.locator('.face')).toHaveCount(BOOK.pets.length);
    // Every pet shows its picture, wherever the page is.
    for (const picture of await page.$$eval('.pet', (pets) => pets.map((el) => el.style.backgroundImage))) expect(picture, file).toContain('/look/art/');
  }
  expect(missing).toEqual([]);
  expect(seen.errors).toEqual([]);
  expect(seen.external).toEqual([]);
});

test('repository layout: the demo wordmark and Download button lead to the site (SIT-14)', async ({ page }) => {
  await page.goto('/demo/index.html');
  const wordmark = page.locator('header .nav-brand');
  await wordmark.click();
  await page.waitForURL(/\/site\/index\.html/);
  await page.goBack();
  await page.locator('.takeaway .primary').click();
  await page.waitForURL(/\/site\/index\.html(\?[^#]*)?#download$/);
});
