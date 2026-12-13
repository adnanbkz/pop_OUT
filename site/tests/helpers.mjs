// Shared helpers for the site tests.
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const LANGS = ['en', 'es', 'zh', 'ar', 'fr'];
export const REPO_ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
export const SITE = '/site/index.html';

// The folders inside a folder (one per pet), skipping stray files such as macOS's .DS_Store.
export function subfolders(dir) {
  return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
}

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

// Brings the whole simulator on screen, just under the sticky header, before a test presses at
// coordinates (a mouse or a finger outside the window hits nothing). How far down the page the
// simulator starts depends on the fonts: Linux's wider DejaVu Sans wraps the hero text onto more
// lines and pushes the pet below the bottom of an 800 px tall window. "instant" skips the page's
// smooth scrolling, so the positions read next are final.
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

// The site's translation table. app.js is a classic script, so its top-level const is reachable by name.
export function readI18n(page) {
  return page.evaluate(() => I18N); // eslint-disable-line no-undef
}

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
