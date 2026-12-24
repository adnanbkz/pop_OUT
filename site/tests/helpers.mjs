// Shared helpers for the site tests.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';

export const LANGS = ['en', 'es', 'zh', 'ar', 'fr'];
export const REPO_ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
export const SITE = '/site/index.html';
export const DEMO = '/demo/index.html';
export const PRIVACY = '/site/privacy.html';

export const PLACES = ['paper', 'obsidian', 'forest', 'sakura', 'butter', 'matcha'];
/** pets/atlas/pets.json: the pets as the apps have them. */
export const BOOK = JSON.parse(readFileSync(join(REPO_ROOT, 'pets/atlas/pets.json'), 'utf8'));

/** The address of a file opened from disk, on any system. */
export const onDisk = (path) => pathToFileURL(resolve(REPO_ROOT, path)).href;

// Collects page errors, console errors and any request that leaves this machine.
export function watch(page) {
  const seen = { errors: [], external: [] };
  page.on('pageerror', (e) => seen.errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && seen.errors.push(m.text()));
  page.on('request', (r) => {
    const u = new URL(r.url());
    const local = u.protocol === 'file:' || u.protocol === 'data:' || u.protocol === 'blob:' || ['127.0.0.1', 'localhost'].includes(u.hostname);
    if (!local) seen.external.push(r.url());
  });
  return seen;
}

// Brings the example screen under the sticky header, before a test presses at coordinates (a mouse
// or a finger outside the window hits nothing). "instant" skips the page's smooth scrolling, so the
// positions read next are final.
export async function showStage(page) {
  await page.evaluate(() => {
    const stageTop = document.getElementById('desktopStage').getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: stageTop - document.getElementById('navbar').offsetHeight - 8, behavior: 'instant' });
  });
}

export async function setLang(page, lang) {
  await page.click(`.lang-btn[data-lang="${lang}"]`);
  await page.waitForFunction((l) => document.documentElement.lang === l, lang);
}

// The site's translation table. texts.js is a classic script, so its top-level const is reachable by name.
export function readI18n(page) {
  return page.evaluate(() => I18N); // eslint-disable-line no-undef
}

/** Which drawing of its picture a pet shows now. It changes when the pet moves. */
export const drawing = (page, sel) => page.$eval(sel, (el) => el.style.backgroundPosition);

// WCAG 2.x contrast ratio between two CSS colours given as rgb()/rgba() strings or #hex.
export function contrastRatio(fg, bg) {
  const parse = (c) => {
    if (c.startsWith('#')) {
      const h = c.slice(1);
      return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    }
    return c.match(/[\d.]+/g).slice(0, 3).map(Number);
  };
  const lum = (rgb) => {
    const [r, g, b] = rgb.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [lum(parse(fg)), lum(parse(bg))].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}
