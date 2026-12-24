// The demo's fast-forward clock (SIT-U3): 60x speed, the extension's 25/50/75% milestones, the goal
// and a restart, all on a fake clock so the test doesn't wait 25 real seconds.
import { test, expect } from '@playwright/test';
import { DEMO } from './helpers.mjs';

const readText = (page) => page.evaluate(() => text); // eslint-disable-line no-undef
const timer = (page) => page.evaluate(() => document.getElementById('timer').firstChild.nodeValue);

test.beforeEach(async ({ page }) => {
  await page.clock.install();
  await page.goto(DEMO);
});

test('the clock runs 60x and says so', async ({ page }) => {
  const t = await readText(page);
  await expect(page.locator('.speed-tag')).toHaveText(t.en.speed);
  await page.click('#session-action');
  await page.clock.runFor(5000);
  // 5 real seconds = 5 demo minutes (updated every 15 demo seconds).
  expect(await timer(page)).toMatch(/^0[45]:\d\d$/);
});

test('Pip cheers at 25, 50 and 75% like the extension, then celebrates the goal', async ({ page }) => {
  const t = await readText(page);
  const cheer = (percent, leftMin) => t.en.milestone.replace('{percent}', percent).replace('{leftMin}', leftMin);
  await page.click('#session-action');
  await page.clock.runFor(6600);
  await expect(page.locator('#caption')).toHaveText(cheer(25, 19));
  await expect(page.locator('#pet-speech')).toHaveText(cheer(25, 19));
  await expect(page.locator('#pip')).toHaveAttribute('data-mood', 'happy');
  // The message goes away after 3 seconds.
  await page.clock.runFor(3100);
  await expect(page.locator('#caption')).toHaveText(t.en.focusHint);
  await page.clock.runFor(3000);
  await expect(page.locator('#caption')).toHaveText(cheer(50, 13));
  await page.clock.runFor(6300);
  await expect(page.locator('#caption')).toHaveText(cheer(75, 7));
  await page.clock.runFor(7000);
  await expect(page.locator('#caption')).toHaveText(t.en.done);
  await expect(page.locator('#pip')).toHaveAttribute('data-mood', 'celebrate');
  expect(await timer(page)).toBe('25:00');
  await expect(page.locator('#session-action')).toHaveText(t.en.again);
  // Done means done: the clock stays at the goal.
  await page.clock.runFor(5000);
  expect(await timer(page)).toBe('25:00');
  // "Start again" starts a new round right away.
  await page.click('#session-action');
  await page.clock.runFor(2000);
  expect(await timer(page)).toMatch(/^0[12]:\d\d$/);
  await expect(page.locator('#session-action')).toHaveText(t.en.reset);
});

test('a distraction pauses the clock and shows no milestone', async ({ page }) => {
  await page.click('#session-action');
  await page.clock.runFor(3000);
  await page.click('[data-mode="drift"]');
  const parked = await timer(page);
  await page.clock.runFor(10_000);
  expect(await timer(page)).toBe(parked);
  await expect(page.locator('#pip')).toHaveAttribute('data-mood', 'alert');
  await page.click('[data-mode="return"]');
  await page.clock.runFor(1000);
  expect(await timer(page)).not.toBe(parked);
});

test('milestones follow a language switch', async ({ page }) => {
  const t = await readText(page);
  await page.click('#session-action');
  await page.clock.runFor(6600);
  await page.click('.lang-btn[data-lang="fr"]');
  await expect(page.locator('#caption')).toHaveText(t.fr.milestone.replace('{percent}', 25).replace('{leftMin}', 19));
});

test('nothing ticks before the demo starts or once it is reset', async ({ page }) => {
  expect(await timer(page)).toBe('00:00');
  await page.clock.runFor(5000);
  expect(await timer(page)).toBe('00:00');
  await page.click('#session-action');
  await page.clock.runFor(2000);
  await page.click('#session-action');
  const stopped = await timer(page);
  await page.clock.runFor(5000);
  expect(await timer(page)).toBe(stopped);
});
