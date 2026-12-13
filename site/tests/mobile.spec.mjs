// Phones and tablets: the page must scroll with a finger, and the header must fit small screens.
import { test, expect } from '@playwright/test';
import { LANGS, SITE, showStage } from './helpers.mjs';

// A finger swipe up, sent as raw touch events: Chromium turns them into a real page scroll on the Mac
// and on Linux alike. (Its ready-made "synthesizeScrollGesture" for touch does nothing in headless
// Chromium on Linux, and refuses to start below the bottom of the window.)
async function swipeUp(page, cdp, x, y, distance) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 10; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - (distance * i) / 10 }] });
  // Hold still before lifting, so the page does not keep gliding into the next swipe.
  await page.waitForTimeout(150);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test.describe('touch phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test('a swipe that starts on the simulator scrolls the page (SIT-04)', async ({ page }) => {
    await page.goto(SITE);
    const cdp = await page.context().newCDPSession(page);
    // Start on the wallpaper (right side, under the code window) and on the code window itself.
    for (const spot of ['wallpaper', 'window']) {
      // Scroll (instantly) so the starting point sits 600 px down the 844 px screen, wherever the
      // fonts put the simulator: a 300 px swipe up then stays on screen.
      const start = await page.evaluate((spot) => {
        const pick = () => {
          const stage = document.getElementById('desktopStage').getBoundingClientRect();
          const win = document.getElementById('simWindow').getBoundingClientRect();
          return spot === 'wallpaper'
            ? { x: stage.left + stage.width * 0.85, y: stage.top + stage.height * 0.62 }
            : { x: win.left + 40, y: win.top + win.height / 2 };
        };
        window.scrollTo({ top: window.scrollY + pick().y - 600, behavior: 'instant' });
        const p = pick();
        const hit = document.elementFromPoint(p.x, p.y);
        return {
          x: Math.round(p.x),
          y: Math.round(p.y),
          scrollY: window.scrollY,
          // What the finger lands on: the bare stage, or the code window.
          onWallpaper: !!hit && document.getElementById('desktopStage').contains(hit) && !hit.closest('#simWindow, #desktopPet, button, a'),
          onWindow: !!hit?.closest('#simWindow'),
        };
      }, spot);
      expect(spot === 'wallpaper' ? start.onWallpaper : start.onWindow, `the swipe starts on the ${spot}`).toBe(true);
      expect(start.y - 300, spot).toBeGreaterThan(0);
      await swipeUp(page, cdp, start.x, start.y, 300);
      await expect.poll(() => page.evaluate(() => window.scrollY), { message: spot, timeout: 3000 }).toBeGreaterThan(start.scrollY + 200);
    }
  });
});

test.describe('touch tablet', () => {
  test.use({ viewport: { width: 1024, height: 768 }, isMobile: true, hasTouch: true });

  test('the pet can still be dragged with a finger (SIT-04)', async ({ page }) => {
    await page.goto(SITE);
    const cdp = await page.context().newCDPSession(page);
    await showStage(page);
    const box = await page.locator('#desktopPetBtn').boundingBox();
    const x = Math.round(box.x + box.width / 2);
    const y = Math.round(box.y + box.height / 2);
    const before = await page.evaluate(() => document.getElementById('desktopPet').getBoundingClientRect().left);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - i * 25, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const after = await page.evaluate(() => document.getElementById('desktopPet').getBoundingClientRect().left);
    expect(before - after).toBeGreaterThan(150);
  });
});

// Fonts differ from one system to the next: Linux's DejaVu Sans is much wider than the Mac's, and
// some visitors widen text on purpose. The WCAG 1.4.12 text spacing (letters +0.12em, words +0.16em,
// lines 1.5, paragraphs 2em) stands in for that on every machine. It covers the page content and
// the footer; the header is one fixed row by design and is checked with the real fonts above.
const TEXT_SPACING = `main *, footer * { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; line-height: 1.5 !important; }
  main p, footer p { margin-bottom: 2em !important; }`;

// Runs in the page. Lists what sticks out past the left or right edge of the screen. Measuring the
// page width alone misses half of it: text pushed past the left edge of a left-to-right page (or the
// right edge of an Arabic one) is cut off without making the page any wider. Things inside a box that
// hides its overflow (the simulator) and 1 px screen-reader-only labels are left out.
function pastTheEdges() {
  const root = document.documentElement;
  const vw = root.clientWidth;
  const clippedByParent = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (getComputedStyle(p).overflowX !== 'visible') return true;
    }
    return false;
  };
  const cut = [];
  for (const el of document.body.querySelectorAll('*')) {
    const b = el.getBoundingClientRect();
    if (b.width <= 1 || b.height <= 1 || (b.left >= -0.5 && b.right <= vw + 0.5)) continue;
    if (clippedByParent(el) || cut.some((c) => c.el.contains(el))) continue;
    cut.push({ el, what: `<${el.tagName.toLowerCase()} class="${el.getAttribute('class') || ''}"> "${el.textContent.trim().slice(0, 40)}" from ${Math.round(b.left)} to ${Math.round(b.right)} px` });
  }
  return { overflow: root.scrollWidth - vw, cut: cut.map((c) => c.what) };
}

for (const width of [320, 360, 375, 390, 412, 440, 480, 768]) {
  test.describe(`${width} px screen`, () => {
    test.use({ viewport: { width, height: 700 }, isMobile: true, hasTouch: true });

    test('the header fits and every language button is reachable (SIT-13)', async ({ page }) => {
      await page.goto(SITE);
      for (const lang of LANGS) {
        await page.evaluate((l) => document.querySelector(`.lang-btn[data-lang="${l}"]`).click(), lang);
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        const r = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          buttons: [...document.querySelectorAll('.lang-btn')].map((b) => b.getBoundingClientRect()).map((b) => [Math.floor(b.left), Math.ceil(b.right)]),
          beta: [...document.querySelectorAll('.beta-pill, .hero-beta')].filter((el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().top < innerHeight).length,
          vw: document.documentElement.clientWidth,
        }));
        expect(r.overflow, lang).toBeLessThanOrEqual(0);
        for (const [left, right] of r.buttons) {
          expect(left, lang).toBeGreaterThanOrEqual(0);
          expect(right, lang).toBeLessThanOrEqual(r.vw);
        }
        // The beta label stays on the first screen at every width (header pill, or the hero badge on phones).
        expect(r.beta, lang).toBe(1);
      }
    });

    test('nothing is cut off at either screen edge, even with wider text (SIT-13)', async ({ page }) => {
      await page.goto(SITE);
      for (const spacing of [false, true]) {
        if (spacing) await page.addStyleTag({ content: TEXT_SPACING });
        for (const lang of LANGS) {
          await page.evaluate((l) => document.querySelector(`.lang-btn[data-lang="${l}"]`).click(), lang);
          await expect(page.locator('html')).toHaveAttribute('lang', lang);
          const r = await page.evaluate(pastTheEdges);
          const label = `${lang}${spacing ? ' with text spacing' : ''}`;
          expect(r.overflow, label).toBeLessThanOrEqual(0);
          expect(r.cut, label).toEqual([]);
        }
      }
    });
  });
}
