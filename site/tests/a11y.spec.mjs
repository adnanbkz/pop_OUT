// Accessibility checks: readable contrast, correct Arabic reading order, headings not hidden by the header.
import { test, expect } from '@playwright/test';
import { SITE, contrastRatio } from './helpers.mjs';

test('small grey text meets WCAG AA contrast (4.5:1) on every light background (SIT-10)', async ({ page }) => {
  await page.goto(SITE);
  await page.locator('#pets').scrollIntoViewIfNeeded();
  const colours = await page.evaluate(() => {
    const css = getComputedStyle(document.documentElement);
    const v = (name) => css.getPropertyValue(name).trim();
    const colour = (sel) => getComputedStyle(document.querySelector(sel)).color;
    return {
      backgrounds: [v('--bg'), v('--surface'), v('--surface-elevated')],
      text: {
        '.pet-sub': colour('.pet-sub'),
        '.interactive-hint': colour('.interactive-hint'),
        '.footer-bar': colour('.footer-bar'),
        '.hero-sub': colour('.hero-sub'),
        '.hero-trust': colour('.hero-trust'),
        '.where chip': colour('.where[data-where="win"] > span'),
      },
    };
  });
  for (const [sel, fg] of Object.entries(colours.text)) {
    for (const bg of colours.backgrounds) expect(contrastRatio(fg, bg), `${sel} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  }
});

test.describe('Arabic', () => {
  test.use({ locale: 'ar' });

  // x position of each word of an element's text, plus how many boxes each word renders as.
  const words = (page, id) => page.evaluate((i) => {
    const node = document.getElementById(i).firstChild;
    const out = [];
    const re = /\S+/g;
    let m;
    while ((m = re.exec(node.textContent))) {
      const r = document.createRange();
      r.setStart(node, m.index);
      r.setEnd(node, m.index + m[0].length);
      const rects = [...r.getClientRects()].filter((x) => x.width > 0);
      out.push({ word: m[0], x: Math.round(rects[0].left), boxes: rects.length });
    }
    return out;
  }, id);

  test('simulator texts keep Arabic reading order inside the left-to-right desktop (SIT-11)', async ({ page }) => {
    await page.goto(SITE);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.click('#dockCelebrateBtn');
    await expect(page.locator('#petBubble')).toBeVisible();
    // Bubble: "25 دقيقة من التركيز الحقيقي!" -> 25 must sit to the right of the words, "!" must stay with the last word.
    const bubble = await words(page, 'petBubbleText');
    expect(bubble[0].word).toBe('25');
    expect(bubble[0].x).toBeGreaterThan(bubble[1].x);
    expect(bubble.at(-1).word.endsWith('!')).toBe(true);
    expect(bubble.at(-1).boxes).toBe(1);
    // Island: "25:00 · تحقق هدف التركيز!" -> the time is read first, so it sits rightmost.
    const island = await words(page, 'islandText');
    expect(island[0].word).toBe('25:00');
    expect(island[0].x).toBeGreaterThan(island[2].x);
    // The desktop itself keeps its left-to-right layout (dock, window, menu bar).
    await expect(page.locator('#desktopStage')).toHaveAttribute('dir', 'ltr');
  });
});

test.describe('in-page jumps', () => {
  // Reduced motion makes the jump instant, so we can measure where it lands.
  test.use({ reducedMotion: 'reduce' });

  const gap = (page, target) => page.evaluate((t) => Math.round(document.querySelector(t).getBoundingClientRect().top - document.getElementById('navbar').getBoundingClientRect().bottom), target);

  test('section headings land below the sticky header (SIT-19)', async ({ page }) => {
    await page.goto(SITE);
    await page.click('.nav-link[href="#pets"]');
    expect(await gap(page, '#pets .section-title')).toBeGreaterThanOrEqual(8);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('.nav-cta');
    expect(await gap(page, '.download-capsule')).toBeGreaterThanOrEqual(8);
  });

  test('also on a phone (SIT-19)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(SITE);
    await page.click('.hero-actions a[href="#download"]');
    expect(await gap(page, '.download-capsule')).toBeGreaterThanOrEqual(8);
    await page.evaluate(() => { location.hash = '#pets'; });
    expect(await gap(page, '#pets .section-title')).toBeGreaterThanOrEqual(8);
  });
});
