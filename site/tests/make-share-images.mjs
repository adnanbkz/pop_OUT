// Makes the two pictures that link previews and home screens use:
//   site/assets/og-image.jpg  1200×630, the top of the page with Mofle on its rug (link previews)
//   site/assets/icon-180.png  180×180, design/icon/tile.png made smaller (iPhone home screen)
// Run it again by hand when the top of the page changes: `node make-share-images.mjs` from site/tests.
// Fully local: it opens the site from disk in headless Chromium and never goes online.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from './helpers.mjs';

const browser = await chromium.launch();

// 1. The share picture: the page itself, with only the name, the sentence and the pet, bigger.
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, locale: 'en-US', colorScheme: 'light', reducedMotion: 'reduce' });
await page.goto(pathToFileURL(join(REPO_ROOT, 'site/index.html')).href);
await page.addStyleTag({
  content: `
    #navbar, .hero-text > :not(h1, .og-name), .hero ~ *, .foot-bar { display: none !important; }
    body { overflow: hidden; }
    .hero { height: 630px; min-height: 0; }
    .hero h1 { font-size: 75px; max-width: 640px; }
    .og-name { font-size: 45px; margin-bottom: 18px; color: var(--text); }
  `,
});
await page.evaluate(() => {
  const name = document.querySelector('.logo').cloneNode(true);
  name.classList.add('og-name');
  document.querySelector('.hero-text').prepend(name);
});
await page.waitForTimeout(500);
await page.screenshot({ path: join(REPO_ROOT, 'site/assets/og-image.jpg'), type: 'jpeg', quality: 90 });

// 2. The iPhone icon: the app's own, without transparency, because iOS paints it black.
const tile = readFileSync(join(REPO_ROOT, 'design/icon/tile.png')).toString('base64');
const icon = await browser.newPage({ viewport: { width: 180, height: 180 } });
await icon.setContent(`<body style="margin:0"><img src="data:image/png;base64,${tile}" width="180" height="180" style="display:block"></body>`);
await icon.screenshot({ path: join(REPO_ROOT, 'site/assets/icon-180.png') });

await browser.close();
console.log('Wrote site/assets/og-image.jpg and site/assets/icon-180.png');
