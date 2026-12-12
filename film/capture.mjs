import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { mkdirSync } from 'node:fs';

mkdirSync('out', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--allow-file-access-from-files'] });
try {
  const page = await browser.newPage({
    viewport: { width: 1000, height: 770 },
    deviceScaleFactor: 2,
    offline: true,
    colorScheme: 'dark',
    locale: 'en-US',
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(4500);
  page.on('pageerror', (err) => console.warn(err.message));
  const open = async (path) => page.goto(pathToFileURL('../' + path + '/index.html').href);
  const shot = (name, sel) =>
    (sel ? page.locator(sel) : page).screenshot({
      path: 'out/' + name + '.png',
      animations: 'disabled',
    });
  await open('windows/dist');
  await page.fill('#taskInput', 'Finish the cut');
  await shot('home');
  for (const tab of ['presets', 'pets', 'settings', 'focus']) {
    await page.click('[data-tab=' + tab + ']');
    await shot(tab);
    if (tab === 'presets') {
      await shot('shield', '#shieldConfigCard');
      await shot('blocked', '#presetBlockedList');
    }
  }
  await page.click('#startBtn');
  await page.waitForSelector('#ringArc');
  await shot('running');
  await page.setViewportSize({ width: 1350, height: 900 });
  await page.clock.install({ time: new Date('2026-01-01T10:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T10:00:01Z'));
  await open('demo');
  await page.locator('.locale').evaluate((el) => el.click());
  await page.locator('#session-action').evaluate((el) => el.click());
  await page.clock.fastForward(493000);
  for (const mode of ['focus', 'drift', 'return']) {
    await page.locator('[data-mode=' + mode + ']').evaluate((el) => el.click());
    for (let i = 0; i < (mode === 'focus' ? 1 : 46); i++) {
      if (i) await page.clock.fastForward(1000 / 20);
      await page.locator('#scene').evaluate(
        (el, angle) => {
          el.style.setProperty('--yaw', angle + 'deg');
          el.style.setProperty('--pitch', -angle * 0.32 + 'deg');
        },
        mode === 'focus' ? 0 : (mode === 'return' ? -1 : 1) * (9 - i * 0.33),
      );
      await shot(mode + i, '.stage');
      if (mode === 'drift' && i <= 28) {
        // Isolate Pip's entrance on the same camera path as the demo.
        await page.evaluate((frame) => {
          const u = Math.max(0, frame - 17);
          const pop = 1 - Math.exp(-0.46 * u) * Math.cos(0.72 * u);
          for (const node of document.querySelectorAll('.pet,.speech,.pet-shadow')) {
            node.style.transformOrigin = 'center bottom';
            node.style.scale = String(pop);
          }
        }, i);
        await shot('nudge' + i, '.stage');
        await page.evaluate(() => {
          for (const node of document.querySelectorAll('.pet,.speech,.pet-shadow'))
            node.removeAttribute('style');
        });
      }
    }
    await shot(mode + 'Control', '.sim-controls');
  }
} finally {
  await browser.close();
}
