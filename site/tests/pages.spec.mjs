// The site and the demo link to each other, in the repository and once published on GitHub Pages.
import { test, expect } from '@playwright/test';
import { buildPages, leavesFolder } from './build-pages.mjs';
import { checkLinks } from './links.mjs';

test('the published folder has no broken local link, asset or #fragment (SIT-14)', async ({}, testInfo) => {
  const out = buildPages(testInfo.outputPath('_site'));
  expect(checkLinks(out).broken).toEqual([]);
});

test('the build refuses links that would leave the published folder (SIT-14)', () => {
  expect(leavesFolder('<a href="../demo/index.html">', false)).toBe(true);
  expect(leavesFolder('<a href="demo/index.html">', false)).toBe(false);
  expect(leavesFolder('<a href="../index.html#download">', true)).toBe(false);
  expect(leavesFolder('<a href="../site/index.html">', true)).toBe(true);
  expect(leavesFolder('<a href="../../x.html">', true)).toBe(true);
});

test('published: the demo leads to the site downloads and back (SIT-14)', async ({ page }, testInfo) => {
  const out = buildPages(testInfo.outputPath('_site'));
  await page.goto(`file://${out}/demo/index.html`);
  await page.locator('.takeaway .primary').click();
  await page.waitForURL(/\/index\.html(\?[^#]*)?#download$/);
  expect(new URL(page.url()).pathname).toBe(`${out}/index.html`);
  await expect(page.locator('#download')).toBeVisible();
  await page.locator('a[data-demo-link]').first().click();
  await page.waitForURL(/\/demo\/index\.html/);
  expect(new URL(page.url()).pathname).toBe(`${out}/demo/index.html`);
});

test('repository layout: the demo wordmark and Download button lead to the site (SIT-14)', async ({ page }) => {
  await page.goto('/demo/index.html');
  const wordmark = page.locator('header .nav-brand');
  await wordmark.click();
  await page.waitForURL(/\/site\/index\.html/);
  await page.goBack();
  await page.locator('.takeaway .primary').click();
  await page.waitForURL(/\/site\/index\.html(\?[^#]*)?#download$/);
});
