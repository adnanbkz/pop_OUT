// Renders the two images that link previews and home screens use, from the site itself:
//   site/assets/og-image.jpg  1200×630, the hero with Pip nudging (Open Graph / Twitter card)
//   site/assets/icon-180.png  180×180, the app icon on the site's cream (Apple touch icon)
// Run it again by hand when the hero changes a lot: `node make-share-images.mjs` from site/tests.
// Fully local: it opens the site from disk in headless Chromium and never goes online.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers.mjs';

const browser = await chromium.launch();

// 1. Share card: title on the left, the simulator (Pip nudging about YouTube) on the right.
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, locale: 'en-US', colorScheme: 'light', reducedMotion: 'reduce' });
await page.goto(`file://${join(REPO_ROOT, 'site/index.html')}`);
await page.addStyleTag({
  content: `
    .navbar, .hero-sub, .hero-actions, .interactive-hint, .hero-beta, main > section:not(.hero), footer { display: none !important; }
    body { overflow: hidden; }
    .hero { padding: 0; height: 630px; display: grid; place-items: center; }
    .hero-inner { flex-direction: row; align-items: center; justify-content: center; gap: 36px; text-align: left; max-width: none; padding: 0 44px; }
    .hero-title { font-size: 57px; max-width: 440px; margin: 0 0 18px; }
    .hero-trust { margin: 0; font-size: 18px; }
    .hero-trust .mini-dark-tag { font-size: 15px; }
    .og-copy { display: flex; flex-direction: column; }
    /* Lay the simulator out at its desktop width, then shrink it, so Pip keeps its desktop spot. */
    .desktop-wrap { width: 920px; max-width: none; flex: none; zoom: 0.68; }
  `,
});
// Group the title and the badge line in one column next to the simulator.
await page.evaluate(() => {
  const col = document.createElement('div');
  col.className = 'og-copy';
  const inner = document.querySelector('.hero-inner');
  col.append(document.getElementById('heroTitle'), document.querySelector('.hero-trust'));
  inner.prepend(col);
});
await page.click('[data-dock-app="youtube"]');
await page.waitForSelector('#bubbleBackBtn', { state: 'visible' });
await page.mouse.move(0, 0);
await page.waitForTimeout(300);
await page.screenshot({ path: join(REPO_ROOT, 'site/assets/og-image.jpg'), type: 'jpeg', quality: 86 });

// 2. Apple touch icon: the 512 px app icon from the Windows app, on cream (iOS rounds the corners).
const icon = readFileSync(join(REPO_ROOT, 'windows/src-tauri/icons/icon.png')).toString('base64');
const iconPage = await browser.newPage({ viewport: { width: 180, height: 180 } });
await iconPage.setContent(`<body style="margin:0;background:#fff4e8"><img src="data:image/png;base64,${icon}" width="180" height="180" style="display:block"></body>`);
await iconPage.screenshot({ path: join(REPO_ROOT, 'site/assets/icon-180.png') });

await browser.close();
console.log('Wrote site/assets/og-image.jpg and site/assets/icon-180.png');
