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

const timerText = (page) => page.textContent('#simTimer');
// Counts how many timer callbacks run, to prove nothing ticks in the background.
const countTimers = () => {
  window.__timerFires = 0;
  for (const name of ['setTimeout', 'setInterval']) {
    const original = window[name];
    window[name] = (fn, ...rest) => original((...a) => { window.__timerFires += 1; return typeof fn === 'function' ? fn(...a) : undefined; }, ...rest);
  }
};

test.describe('simulator timers (SIT-U6)', () => {
  test('do not start until the simulator is scrolled into view', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 260 });
    await page.goto(SITE);
    const start = await timerText(page);
    await page.waitForTimeout(2300);
    expect(await timerText(page)).toBe(start);
    await page.locator('#desktopStage').scrollIntoViewIfNeeded();
    await expect.poll(() => timerText(page), { timeout: 4000 }).not.toBe(start);
  });

  test('stop off screen, with no timer callbacks at all, and resume on return', async ({ page }) => {
    await page.addInitScript(countTimers);
    await page.goto(SITE);
    const first = await timerText(page);
    await expect.poll(() => timerText(page), { timeout: 4000 }).not.toBe(first);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    // Let one-off timers that were already pending (bubble hide, etc.) finish first.
    await page.waitForTimeout(4500);
    const parked = await timerText(page);
    await page.evaluate(() => { window.__timerFires = 0; });
    await page.waitForTimeout(3000);
    expect(await page.evaluate(() => window.__timerFires)).toBe(0);
    expect(await timerText(page)).toBe(parked);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => timerText(page), { timeout: 4000 }).not.toBe(parked);
  });

  test('stop while the tab is hidden', async ({ page }) => {
    await page.goto(SITE);
    const setHidden = (hidden) => page.evaluate((h) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    await setHidden(true);
    const parked = await timerText(page);
    await page.waitForTimeout(2300);
    expect(await timerText(page)).toBe(parked);
    await setHidden(false);
    await expect.poll(() => timerText(page), { timeout: 4000 }).not.toBe(parked);
  });
});
