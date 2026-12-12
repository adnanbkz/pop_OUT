// The playable simulator must never contradict itself.
import { test, expect } from '@playwright/test';
import { SITE, readI18n } from './helpers.mjs';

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
