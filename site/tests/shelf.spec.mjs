// The pet shelf (SIT-U7): picking a pet plays its five moods in place, says where it is available,
// and leaves the hero pet alone.
import { test, expect } from '@playwright/test';
import { SITE, readI18n, setLang } from './helpers.mjs';

const mood = (page, id) => page.getAttribute(`[data-pick-pet="${id}"] .shelf-sprite`, 'data-mood');

test.beforeEach(async ({ page }) => {
  await page.clock.install();
  await page.goto(SITE);
  await page.locator('.pets-shelf').scrollIntoViewIfNeeded();
});

test('picking a pet plays its 5 moods, 700 ms each, then settles back', async ({ page }) => {
  await page.click('[data-pick-pet="miso"]');
  const seen = [await mood(page, 'miso')];
  for (let i = 0; i < 4; i++) {
    await page.clock.runFor(700);
    seen.push(await mood(page, 'miso'));
  }
  expect(seen).toEqual(['happy', 'alert', 'annoyed', 'celebrate', 'idle']);
  // Only the picked card moves; the others keep the shelf's mood.
  expect(await mood(page, 'pip')).toBe('idle');
  await page.clock.runFor(5000);
  expect(await mood(page, 'miso')).toBe('idle');
});

test('the tour comes back to the mood picked above the shelf, and that button stops it', async ({ page }) => {
  await page.click('[data-showcase-mood="alert"]');
  await page.click('[data-pick-pet="ollie"]');
  expect(await mood(page, 'ollie')).toBe('idle');
  await page.clock.runFor(700);
  expect(await mood(page, 'ollie')).toBe('happy');
  await page.click('[data-showcase-mood="celebrate"]');
  expect(await mood(page, 'ollie')).toBe('celebrate');
  await page.clock.runFor(3000);
  expect(await mood(page, 'ollie')).toBe('celebrate');
});

test('picking another pet mid-tour moves the tour to it', async ({ page }) => {
  await page.click('[data-pick-pet="miso"]');
  await page.clock.runFor(700);
  await page.click('[data-pick-pet="pip"]');
  expect(await mood(page, 'miso')).toBe('idle');
  expect(await mood(page, 'pip')).toBe('happy');
});

test('the hero pet is not patted from the shelf, but takes the picked look', async ({ page }) => {
  await page.click('[data-pick-pet="byte"]');
  await expect(page.locator('#petBubble')).toBeHidden();
  await expect(page.locator('#desktopPetBtn')).not.toHaveClass(/patting/);
  await expect(page.locator('#desktopPetSprite')).toHaveAttribute('data-pet', 'byte');
});

test('each card says where the pet is available, in the page language', async ({ page }) => {
  const t = await readI18n(page);
  await setLang(page, 'es');
  await expect(page.locator('[data-pick-pet="pip"] .pet-where')).toHaveText(t.es.whereAll);
  await expect(page.locator('[data-pick-pet="miso"] .pet-where')).toContainText(t.es.dlBrowser);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('picking a pet selects it without the mood tour', async ({ page }) => {
    await page.click('[data-pick-pet="miso"]');
    await expect(page.locator('[data-pick-pet="miso"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await mood(page, 'miso')).toBe('idle');
    await page.clock.runFor(1500);
    expect(await mood(page, 'miso')).toBe('idle');
  });
});
