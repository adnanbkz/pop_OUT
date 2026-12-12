// Phones and tablets: the page must scroll with a finger, and the header must fit small screens.
import { test, expect } from '@playwright/test';
import { SITE } from './helpers.mjs';

test.describe('touch phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test('a swipe that starts on the simulator scrolls the page (SIT-04)', async ({ page }) => {
    await page.goto(SITE);
    const cdp = await page.context().newCDPSession(page);
    const stage = await page.locator('#desktopStage').boundingBox();
    // Start on the wallpaper (right side, under the window) and on the code window itself.
    for (const [x, y] of [[stage.x + stage.width * 0.85, stage.y + stage.height * 0.62], [stage.x + 40, stage.y + 140]]) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await cdp.send('Input.synthesizeScrollGesture', { x: Math.round(x), y: Math.round(y), yDistance: -300, gestureSourceType: 'touch', speed: 800 });
      await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 3000 }).toBeGreaterThan(200);
    }
  });
});

test.describe('touch tablet', () => {
  test.use({ viewport: { width: 1024, height: 768 }, isMobile: true, hasTouch: true });

  test('the pet can still be dragged with a finger (SIT-04)', async ({ page }) => {
    await page.goto(SITE);
    const cdp = await page.context().newCDPSession(page);
    const box = await page.locator('#desktopPetBtn').boundingBox();
    const x = Math.round(box.x + box.width / 2);
    const y = Math.round(box.y + box.height / 2);
    const before = await page.evaluate(() => document.getElementById('desktopPet').getBoundingClientRect().left);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - i * 25, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const after = await page.evaluate(() => document.getElementById('desktopPet').getBoundingClientRect().left);
    expect(before - after).toBeGreaterThan(150);
  });
});
