// A page nobody is looking at should do (almost) no work: the product sells "light on battery".
import { test, expect } from '@playwright/test';
import { SITE } from './helpers.mjs';

// Chrome's own counters, read through the DevTools protocol.
async function metrics(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  return async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
}

const spriteX = (page, sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).backgroundPositionX, sel);
const playState = (page, sel) => page.$$eval(sel, (els) => [...new Set(els.map((el) => getComputedStyle(el).animationPlayState))]);

test('the hero pet animates while it is on screen (SIT-09)', async ({ page }) => {
  await page.goto(SITE);
  await expect.poll(() => playState(page, '.stage-sprite')).toEqual(['running']);
  const frames = new Set();
  for (let i = 0; i < 8; i += 1) {
    frames.add(await spriteX(page, '.stage-sprite'));
    await page.waitForTimeout(110);
  }
  expect(frames.size).toBeGreaterThan(1);
});

test('sprites pause and style work stops when they are off screen (SIT-09)', async ({ page }) => {
  await page.goto(SITE);
  await page.locator('#pets').scrollIntoViewIfNeeded();
  await expect.poll(() => playState(page, '.shelf-sprite')).toEqual(['running']);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => playState(page, '.pet-sprite')).toEqual(['paused']);
  await page.waitForTimeout(1500);
  const read = await metrics(page);
  const before = await read();
  await page.waitForTimeout(5000);
  const after = await read();
  // As shipped before the fix this was ~300 recalcs in 5 s (60 per second).
  expect(after.RecalcStyleCount - before.RecalcStyleCount).toBeLessThan(25);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('sprites rest instead of looping (SIT-09)', async ({ page }) => {
    await page.goto(SITE);
    const counts = await page.$$eval('.pet-sprite', (els) => [...new Set(els.map((el) => getComputedStyle(el).animationIterationCount))]);
    expect(counts).toEqual(['1']);
  });
});
