// The list of the day: what the visitor writes, the time that goes by and the question at the end.
import { test, expect } from '@playwright/test';
import { SITE, readI18n, setLang } from './helpers.mjs';

test.beforeEach(async ({ page }) => {
  await page.clock.install();
  await page.goto(SITE);
  await page.locator('#dayForm').scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() => daySeen)).toBe(true); // eslint-disable-line no-undef
});

const today = (page) => page.locator('#dayWeek .today b');

test('the box offers the first thing to do, and "Yes" ticks it off and fills the jar', async ({ page }) => {
  const i18n = await readI18n(page);
  await expect(page.locator('#dayInput')).toHaveValue(i18n.en.task);
  await expect(today(page)).toHaveText('25');
  await page.click('#dayForm [type="submit"]');
  await expect(page.locator('#dayTask')).toHaveText(i18n.en.task);
  await expect(page.locator('#dayAsk')).toBeHidden();
  await page.clock.runFor(5000);
  await expect(page.locator('#daySays')).toHaveText(i18n.en.finishAsk.replace('{task}', i18n.en.task));
  // It waits for an answer as long as it takes.
  await page.clock.runFor(60_000);
  await page.click('[data-answer="yes"]');
  await expect(page.locator('#dayList .is-done')).toHaveCount(1);
  await expect(today(page)).toHaveText('50');
  await expect(page.locator('#dayInput')).toHaveValue(i18n.en.taskTwo);
});

test('"Nearly" goes on for ten minutes more, and "No, later" keeps the task without a telling-off', async ({ page }) => {
  const i18n = await readI18n(page);
  await page.click('#dayForm [type="submit"]');
  await page.clock.runFor(5000);
  await page.click('[data-answer="almost"]');
  await expect(page.locator('#daySays')).toHaveText(i18n.en.sayAlmost);
  await expect(page.locator('#dayTimer')).toHaveText('10:00');
  await page.clock.runFor(3000);
  await page.click('[data-answer="later"]');
  await expect(page.locator('#dayList .is-done')).toHaveCount(0);
  await expect(page.locator('#daySays')).toHaveText(i18n.en.sayLater);
  await expect(today(page)).toHaveText('60');
  await expect(page.locator('#dayInput')).toHaveValue(i18n.en.task);
});

test('what the visitor writes is shown as text, never as part of the page', async ({ page }) => {
  await page.fill('#dayInput', '<img src=x onerror=alert(1)>');
  await page.click('#dayAdd');
  await expect(page.locator('#dayList li')).toHaveCount(4);
  await expect(page.locator('#dayList li').last()).toHaveText('<img src=x onerror=alert(1)>');
  await expect(page.locator('#dayList img')).toHaveCount(0);
  // An empty box starts nothing.
  await page.fill('#dayInput', '   ');
  await page.click('#dayForm [type="submit"]');
  await expect(page.locator('#dayClock')).toBeHidden();
});

test('the list, the week and an open question change language with the page', async ({ page }) => {
  const i18n = await readI18n(page);
  await page.click('#dayForm [type="submit"]');
  await page.clock.runFor(5000);
  await setLang(page, 'es');
  await expect(page.locator('#daySays')).toHaveText(i18n.es.finishAsk.replace('{task}', i18n.es.task));
  await expect(page.locator('#dayWeek')).toHaveAttribute('aria-label', /lunes 50.*jueves 25/);
  await page.click('[data-answer="later"]');
  await expect(page.locator('#dayList li').nth(1)).toHaveText(i18n.es.taskTwo);
  await expect(page.locator('#dayInput')).toHaveValue(i18n.es.task);
});

test('no time goes by while nobody looks', async ({ page }) => {
  await page.click('#dayForm [type="submit"]');
  await page.clock.runFor(1000);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(() => page.evaluate(() => daySeen)).toBe(false); // eslint-disable-line no-undef
  const parked = await page.textContent('#dayTimer');
  await page.clock.runFor(20_000);
  expect(await page.textContent('#dayTimer')).toBe(parked);
});
