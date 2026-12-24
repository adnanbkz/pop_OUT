// The example screen must never contradict itself, and must do what the app does.
import { test, expect } from '@playwright/test';
import { SITE, readI18n, setLang, showStage } from './helpers.mjs';

const START = new Date('2026-12-01T09:00:00');
const timer = (page) => page.textContent('#simTimer');
const state = (page) => page.getAttribute('#simClock', 'data-state');
const bubble = (page) => page.locator('#petBubble');
/** What the pet is doing, from the player itself. */
const doing = (page) => page.evaluate(() => actor.player.playing); // eslint-disable-line no-undef

// Time only moves when the test says so, so each step lands at a known point of the walks.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: START });
  await page.goto(SITE);
  await showStage(page);
  await expect.poll(() => page.evaluate(() => sceneSeen)).toBe(true); // eslint-disable-line no-undef
  await page.clock.pauseAt(new Date(START.getTime() + 60_000));
});

test('the clock moves on the task and stops on the videos', async ({ page }) => {
  const before = await timer(page);
  await page.clock.runFor(3000);
  expect(await timer(page)).not.toBe(before);
  await page.click('[data-open="videos"]');
  expect(await state(page)).toBe('stateOff');
  const parked = await timer(page);
  await page.clock.runFor(8000);
  expect(await timer(page)).toBe(parked);
  await expect(page.locator('#bubbleBackBtn')).toBeVisible();
  await page.click('#bubbleBackBtn');
  await expect(bubble(page)).toBeHidden();
  await expect(page.locator('#simWindow')).toHaveAttribute('data-tab', 'work');
  await page.clock.runFor(2000);
  expect(await state(page)).toBe('stateOn');
  expect(await timer(page)).not.toBe(parked);
});

test('a break counts down, and then the pet comes back to ask', async ({ page }) => {
  await page.click('[data-open="videos"]');
  await page.clock.runFor(1000);
  const left = await timer(page);
  await page.click('#bubbleBreakBtn');
  expect(await state(page)).toBe('stateBreak');
  expect(await timer(page)).toBe('05:00');
  // The words below the clock speak of the break too, and not of the 25 minutes.
  await expect(page.locator('#simOf')).toHaveText('left of 5 min');
  await page.clock.runFor(2600);
  await expect(bubble(page)).toBeHidden();
  expect(await timer(page)).toBe('02:30');
  await page.clock.runFor(4000);
  await expect(page.locator('#bubbleBackBtn')).toBeVisible();
  expect(await state(page)).toBe('stateOff');
  await expect(page.locator('#simOf')).toHaveText('left of 25 min');
  // A break is not time on the task.
  expect(await timer(page)).toBe(left);
});

test('"It’s for the task" makes the videos count, and nobody insists', async ({ page }) => {
  await page.click('[data-open="videos"]');
  await page.clock.runFor(1000);
  await page.click('#bubbleWorkBtn');
  expect(await state(page)).toBe('stateToo');
  const before = await timer(page);
  await page.clock.runFor(4000);
  expect(await timer(page)).not.toBe(before);
  await expect(bubble(page)).toBeHidden();
  await expect(page.locator('#simWindow')).toHaveAttribute('data-tab', 'videos');
});

test('"Put it away" takes the videos off the screen without closing the work', async ({ page }) => {
  await page.click('input[value="shield"]');
  await page.click('[data-open="videos"]');
  await page.clock.runFor(700);
  await expect(page.locator('#simWindow')).toHaveAttribute('data-tab', 'work');
  await expect(bubble(page)).toBeVisible();
  await expect(page.locator('#petBubbleActions')).toBeHidden();
  expect(await state(page)).toBe('stateOn');
});

test('at the goal the clock stays at 00:00 until the next session (SIT-17)', async ({ page }) => {
  await page.evaluate(() => { scene.left = 2; }); // eslint-disable-line no-undef
  await page.clock.runFor(2500);
  expect(await timer(page)).toBe('00:00');
  expect(await state(page)).toBe('stateDone');
  expect(await doing(page)).toBe('celebrate');
  const i18n = await readI18n(page);
  await expect(page.locator('#simSkip')).toHaveText(i18n.en.again);
  await page.clock.runFor(20_000);
  expect(await timer(page)).toBe('00:00');
  await expect(bubble(page)).toBeHidden();
  // A new session starts with the button, or by opening a tab.
  await page.click('#simSkip');
  expect(await timer(page)).toBe('25:00');
  expect(await state(page)).toBe('stateOn');
  await page.click('#simSkip');
  await page.click('[data-open="videos"]');
  expect(await state(page)).toBe('stateOff');
});

for (const [when, steps] of [
  ['while the pet runs to call', [['[data-open="videos"]', 400]]],
  ['while the pet is asking', [['[data-open="videos"]', 1200]]],
  ['while the pet walks home', [['[data-open="videos"]', 1200], ['#bubbleBackBtn', 200]]],
  ['during a break', [['[data-open="videos"]', 1200], ['#bubbleBreakBtn', 200]]],
  ['while the videos are being put away', [['input[value="shield"]', 0], ['[data-open="videos"]', 200]]],
]) {
  test(`the goal ends well ${when} (R1-1)`, async ({ page }) => {
    for (const [press, wait] of steps) {
      await page.click(press);
      if (wait) await page.clock.runFor(wait);
    }
    await page.click('#simSkip');
    await page.clock.runFor(1600);
    expect(await timer(page)).toBe('00:00');
    expect(await state(page)).toBe('stateDone');
    await expect(page.locator('#simWindow')).toHaveAttribute('data-tab', 'work');
    await expect(page.locator('#simWindow')).not.toHaveClass(/leaves/);
    await expect(page.locator('#petBubbleActions')).toBeHidden();
    await expect(bubble(page)).toBeVisible();
    // Nothing that was pending wakes up later.
    await page.clock.runFor(15_000);
    await expect(bubble(page)).toBeHidden();
    expect(await timer(page)).toBe('00:00');
    expect(await state(page)).toBe('stateDone');
  });
}

test('after calling, the pet goes back to where the visitor left it (SIT-17)', async ({ page }) => {
  const spot = () => page.$eval('#desktopPet', (el) => Math.round(parseFloat(el.style.getPropertyValue('--x'))));
  const box = await page.locator('#desktopPetBtn').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x - 250, box.y + 20, { steps: 10 });
  await page.mouse.up();
  await page.clock.runFor(100);
  const left = await spot();
  expect(left).toBeLessThan(75);
  // The end of a drag is not a pat.
  await expect(page.locator('#desktopPetBtn .heart')).toHaveCount(0);
  await page.click('[data-open="videos"]');
  await page.clock.runFor(1200);
  expect(await spot()).not.toBe(left);
  await page.click('#bubbleBackBtn');
  await page.clock.runFor(1200);
  expect(await spot()).toBe(left);
});

test('the bubble is over the pet and never leaves the screen of the example', async ({ page }) => {
  for (const width of [1280, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await showStage(page);
    for (const lang of ['en', 'fr', 'ar']) {
      await setLang(page, lang);
      await showStage(page);
      await page.click('[data-open="videos"]');
      await page.clock.runFor(1200);
      const at = await page.evaluate(() => {
        const box = (id) => document.getElementById(id).getBoundingClientRect().toJSON();
        return { bubble: box('petBubble'), pet: box('desktopPetBtn'), stage: box('desktopStage') };
      });
      const where = `${lang} at ${width} px`;
      expect(at.bubble.left, where).toBeGreaterThanOrEqual(at.stage.left);
      expect(at.bubble.right, where).toBeLessThanOrEqual(at.stage.right);
      expect(at.bubble.top, where).toBeGreaterThanOrEqual(at.stage.top);
      const middle = at.pet.left + at.pet.width / 2;
      expect(middle, where).toBeGreaterThan(at.bubble.left);
      expect(middle, where).toBeLessThan(at.bubble.right);
      await page.click('#bubbleBackBtn');
      await page.clock.runFor(1200);
    }
  }
});
