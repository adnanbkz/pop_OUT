// The playable simulator must never contradict itself.
import { test, expect } from '@playwright/test';
import { SITE, readI18n, showStage } from './helpers.mjs';

const timer = (page) => page.textContent('#simTimer');

test('reaching the goal stops the countdown at 00:00 until the next app switch (SIT-17)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  await page.click('#dockCelebrateBtn');
  await expect(page.locator('#simTimer')).toHaveText('00:00');
  await expect(page.locator('#islandText')).toHaveText(i18n.en.islandGoal);
  await expect(page.locator('#simStatusLabel')).toHaveText(i18n.en.simDone);
  await page.waitForTimeout(2200);
  expect(await timer(page)).toBe('00:00');
  // Switching app starts a new session.
  await page.click('[data-dock-app="figma"]');
  await expect(page.locator('#simTimer')).toHaveText(/^2[45]:\d\d$/);
  await expect(page.locator('#simStatusLabel')).toHaveText(i18n.en.simFocusing);
  await expect.poll(() => timer(page), { timeout: 3000 }).not.toBe('25:00');
});

test('reaching the goal pauses the quotes until the next session (R1-1)', async ({ page }) => {
  const start = new Date('2026-12-01T09:00:00');
  await page.clock.install({ time: start });
  await page.goto(SITE);
  const i18n = await readI18n(page);
  await expect.poll(() => page.evaluate(() => simTimersOn)).toBe(true); // eslint-disable-line no-undef
  // Freeze time, then restart the quote schedule from a known point: reopening the current app
  // brings a quote 9 s later, then one every 12 s.
  await page.clock.pauseAt(new Date(start.getTime() + 60_000));
  await page.click('[data-dock-app="code"]');
  const bubble = page.locator('#petBubble');
  const mood = () => page.getAttribute('#desktopPetSprite', 'data-mood');
  await page.clock.runFor(9_100);
  await expect(bubble).toHaveAttribute('data-kind', 'motivate');
  // Reach the goal 10.5 s after that quote, so the next one is due 1.5 s later.
  await page.clock.runFor(10_500);
  await page.click('#dockCelebrateBtn');
  await page.clock.runFor(2_000);
  await expect(page.locator('#petBubbleText')).toHaveText(i18n.en.nudgeGoal);
  expect(await mood()).toBe('celebrate');
  // Long after, the simulator still rests at "Done" with no new quote.
  await page.clock.runFor(14_000);
  await expect(bubble).toBeHidden();
  await expect(page.locator('#simStatusLabel')).toHaveText(i18n.en.simDone);
  expect(await mood()).toBe('idle');
  // The next session brings the quotes back.
  await page.click('[data-dock-app="figma"]');
  await expect(page.locator('#simTimer')).toHaveText('25:00');
  await page.clock.runFor(9_100);
  await expect(bubble).toBeVisible();
  await expect(bubble).toHaveAttribute('data-kind', 'motivate');
});

test.describe('the party mood lasts as long as the goal message (R1-1)', () => {
  const mood = (page) => page.getAttribute('#desktopPetSprite', 'data-mood');

  // The goal message shows for 2.8 s; at 1.5 s the pet must still be celebrating, at 3 s it rests.
  async function expectParty(page) {
    const i18n = await readI18n(page);
    await page.clock.runFor(1_500);
    await expect(page.locator('#petBubbleText')).toHaveText(i18n.en.nudgeGoal);
    expect(await mood(page)).toBe('celebrate');
    await page.clock.runFor(1_500);
    expect(await mood(page)).toBe('idle');
    await expect(page.locator('#simTimer')).toHaveText('00:00');
    await expect(page.locator('#simStatusLabel')).toHaveText(i18n.en.simDone);
  }

  // Time only moves when the test says so, so each step lands at a known point of the animations.
  test.beforeEach(async ({ page }) => {
    const start = new Date('2026-12-01T09:00:00');
    await page.clock.install({ time: start });
    await page.goto(SITE);
    await page.clock.pauseAt(new Date(start.getTime() + 1_000));
  });

  test('when the goal is reached during the YouTube nudge', async ({ page }) => {
    await page.click('[data-dock-app="youtube"]');
    await page.clock.runFor(1_000); // the pet walks to the middle and asks to go back
    await expect(page.locator('#bubbleBackBtn')).toBeVisible();
    // Reaching the goal goes back to work first, so the pet starts its walk home.
    await page.click('#dockCelebrateBtn');
    await expectParty(page);
  });

  test('when the goal is reached while the pet walks home after "Back to work"', async ({ page }) => {
    await page.click('[data-dock-app="youtube"]');
    await page.clock.runFor(1_000);
    await page.click('#bubbleBackBtn');
    await page.clock.runFor(200);
    await page.click('#dockCelebrateBtn');
    await expectParty(page);
  });

  test('when the goal is reached just after the Shield sends the visitor back', async ({ page }) => {
    await page.click('#shieldToggleBtn');
    await page.click('[data-dock-app="youtube"]');
    // Walk (0.84 s), a short "Blocked!" (0.52 s), the window shrinks (0.36 s), then back to work.
    await page.clock.runFor(1_900);
    await expect(page.locator('#simWindow')).toHaveAttribute('data-app', 'code');
    await page.click('#dockCelebrateBtn');
    await expectParty(page);
  });

  test('when the goal is reached while the Shield is closing YouTube', async ({ page }) => {
    await page.click('#shieldToggleBtn');
    await page.click('[data-dock-app="youtube"]');
    await page.clock.runFor(1_500); // the window is shrinking, the Shield has not switched yet
    await expect(page.locator('#simWindow')).toHaveClass(/minimizing/);
    await page.click('#dockCelebrateBtn');
    await expectParty(page);
  });
});

test('the countdown celebrates at zero instead of silently wrapping (SIT-17)', async ({ page }) => {
  await page.goto(SITE);
  const i18n = await readI18n(page);
  await page.evaluate(() => { remainingSec = 2; }); // eslint-disable-line no-undef
  await expect(page.locator('#islandText')).toHaveText(i18n.en.islandGoal, { timeout: 5000 });
  await expect(page.locator('#simTimer')).toHaveText('00:00');
  await page.waitForTimeout(1500);
  expect(await timer(page)).toBe('00:00');
});

test('after a nudge the pet walks back to where the visitor dragged it (SIT-17)', async ({ page }) => {
  await page.goto(SITE);
  const pet = page.locator('#desktopPet');
  await showStage(page);
  const box = await page.locator('#desktopPetBtn').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x - 500, box.y + 20, { steps: 10 });
  await page.mouse.up();
  const dragged = await pet.evaluate((el) => ({ left: el.style.left, top: el.style.top }));
  expect(parseFloat(dragged.left)).toBeLessThan(400);
  await page.click('[data-dock-app="youtube"]');
  await expect(page.locator('#bubbleBackBtn')).toBeVisible();
  expect(await pet.evaluate((el) => el.style.left)).not.toBe(dragged.left);
  await page.click('#bubbleBackBtn');
  await expect.poll(() => pet.evaluate((el) => ({ left: el.style.left, top: el.style.top }))).toEqual(dragged);
});

test('a speech bubble stays centred over the pet while it pops in', async ({ page }) => {
  await page.goto(SITE);
  await page.click('[data-dock-app="youtube"]');
  await expect(page.locator('#petBubble')).toBeVisible();
  // Replay the pop-in and freeze it halfway, then compare centres.
  const offset = await page.evaluate(() => {
    const bubble = document.getElementById('petBubble');
    const anim = bubble.getAnimations()[0] || null;
    bubble.style.animation = 'none';
    void bubble.offsetWidth;
    bubble.style.animation = '';
    for (const a of bubble.getAnimations()) { a.pause(); a.currentTime = 90; }
    const b = bubble.getBoundingClientRect();
    const p = document.getElementById('desktopPetBtn').getBoundingClientRect();
    return { delta: Math.abs((b.left + b.width / 2) - (p.left + p.width / 2)), animated: bubble.getAnimations().length > 0 || anim !== null };
  });
  expect(offset.animated).toBe(true);
  expect(offset.delta).toBeLessThan(12);
});
