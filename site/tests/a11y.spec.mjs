// Accessibility checks: readable contrast, correct Arabic reading order, headings not hidden by the header.
import { test, expect } from '@playwright/test';
import { SITE, contrastRatio } from './helpers.mjs';

test('small grey text meets WCAG AA contrast (4.5:1) on every light background (SIT-10)', async ({ page }) => {
  await page.goto(SITE);
  await page.locator('#pets').scrollIntoViewIfNeeded();
  const colours = await page.evaluate(() => {
    const css = getComputedStyle(document.documentElement);
    const v = (name) => css.getPropertyValue(name).trim();
    const colour = (sel) => getComputedStyle(document.querySelector(sel)).color;
    return {
      backgrounds: [v('--bg'), v('--surface'), v('--surface-elevated')],
      text: {
        '.pet-sub': colour('.pet-sub'),
        '.interactive-hint': colour('.interactive-hint'),
        '.footer-bar': colour('.footer-bar'),
        '.hero-sub': colour('.hero-sub'),
        '.hero-trust': colour('.hero-trust'),
        '.where chip': colour('.where[data-where="win"] > span'),
      },
    };
  });
  for (const [sel, fg] of Object.entries(colours.text)) {
    for (const bg of colours.backgrounds) expect(contrastRatio(fg, bg), `${sel} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  }
});
