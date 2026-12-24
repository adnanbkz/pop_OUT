// A page nobody is looking at should do (almost) no work: the product sells "light on battery".
import { test, expect } from '@playwright/test';
import { DEMO, SITE, drawing } from './helpers.mjs';

// Chrome's own counters, read through the DevTools protocol.
async function metrics(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  return async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
}

// Counts how many timer callbacks run, to prove nothing ticks in the background.
const countTimers = () => {
  window.__timerFires = 0;
  for (const name of ['setTimeout', 'setInterval', 'requestAnimationFrame']) {
    const original = window[name].bind(window);
    window[name] = (fn, ...rest) => original((...a) => { window.__timerFires += 1; return typeof fn === 'function' ? fn(...a) : undefined; }, ...rest);
  }
};
const show = (page, sel) => page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'instant' }), sel);
const PETS_ON_PAGE = ['#heroPet .pet', '#desktopPetBtn .pet', '#dayPet', '#meetPet .pet', '#privacyPet', '#downloadPet', '#faqPet', '#footPet'];
/** How many drawings a pet goes through in a while. */
async function moves(page, sel, times = 40) {
  const seen = new Set();
  for (let i = 0; i < times; i += 1) {
    seen.add(await drawing(page, sel));
    await page.waitForTimeout(100);
  }
  return seen.size;
}
const setHidden = (page, hidden) => page.evaluate((h) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

test('a pet moves while it is on screen (SIT-09)', async ({ page }) => {
  await page.goto(SITE);
  expect(await moves(page, '#heroPet .pet')).toBeGreaterThan(1);
});

test('in a part without pets, nothing on the page moves or waits (SIT-09)', async ({ page }) => {
  await page.addInitScript(countTimers);
  await page.goto(SITE);
  // Wake everything up first: a task that runs, the videos open, the shelf full.
  await show(page, '#dayForm');
  await page.click('#dayForm [type="submit"]');
  await show(page, '#shelf');
  await expect(page.locator('.face')).toHaveCount(120);
  await show(page, '.spots');
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__timerFires = 0; });
  const before = await page.evaluate((all) => all.map((s) => document.querySelector(s).style.backgroundPosition), PETS_ON_PAGE);
  const read = await metrics(page);
  const start = await read();
  await page.waitForTimeout(5000);
  const end = await read();
  expect(await page.evaluate(() => window.__timerFires)).toBe(0);
  expect(await page.evaluate((all) => all.map((s) => document.querySelector(s).style.backgroundPosition), PETS_ON_PAGE)).toEqual(before);
  // The first version of the site did ~300 of these in 5 s (60 per second).
  expect(end.RecalcStyleCount - start.RecalcStyleCount).toBeLessThan(25);
});

test('a hidden tab does nothing at all, on the site and in the demo', async ({ page }) => {
  await page.addInitScript(countTimers);
  for (const url of [SITE, DEMO]) {
    await page.goto(url);
    if (url === DEMO) await page.click('#session-action');
    await page.waitForTimeout(500);
    await setHidden(page, true);
    await page.waitForTimeout(300);
    await page.evaluate(() => { window.__timerFires = 0; });
    await page.waitForTimeout(3000);
    expect(await page.evaluate(() => window.__timerFires), url).toBe(0);
  }
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the pets hold a pose, nothing slides, and the examples still work (SIT-09)', async ({ page }) => {
    await page.goto(SITE);
    expect(await moves(page, '#heroPet .pet', 25)).toBe(1);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('auto');
    await show(page, '#desktopStage');
    const before = await drawing(page, '#desktopPetBtn .pet');
    await page.click('[data-open="videos"]');
    await expect(page.locator('#bubbleBackBtn')).toBeVisible();
    // It is already there, in another pose: the story is told without the run.
    expect(await drawing(page, '#desktopPetBtn .pet')).not.toBe(before);
    expect(await moves(page, '#desktopPetBtn .pet', 15)).toBe(1);
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
    await page.click('#desktopPetBtn');
    await expect(page.locator('.heart')).toHaveCount(0);
  });
});

const timerText = (page) => page.textContent('#simTimer');

test.describe('the example\'s clock (SIT-U6)', () => {
  test('does not start until it is scrolled into view', async ({ page }) => {
    await page.goto(SITE);
    const start = await timerText(page);
    await page.waitForTimeout(2300);
    expect(await timerText(page)).toBe(start);
    await show(page, '#desktopStage');
    await expect.poll(() => timerText(page), { timeout: 4000 }).not.toBe(start);
  });

  test('stops off screen and while the tab is hidden, and goes on afterwards', async ({ page }) => {
    await page.goto(SITE);
    await show(page, '#desktopStage');
    const first = await timerText(page);
    await expect.poll(() => timerText(page), { timeout: 4000 }).not.toBe(first);
    await show(page, '#faq');
    await page.waitForTimeout(300);
    const parked = await timerText(page);
    await page.waitForTimeout(2300);
    expect(await timerText(page)).toBe(parked);
    await show(page, '#desktopStage');
    await expect.poll(() => timerText(page), { timeout: 4000 }).not.toBe(parked);
    await setHidden(page, true);
    const hidden = await timerText(page);
    await page.waitForTimeout(2300);
    expect(await timerText(page)).toBe(hidden);
    await setHidden(page, false);
    await expect.poll(() => timerText(page), { timeout: 4000 }).not.toBe(hidden);
  });
});
