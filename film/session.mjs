// Exercise the unpacked extension in a new profile, as in extension/e2e.
// Only the two hostnames matter. The illustrated pages are drawn in story.mjs.
import { chromium } from '../extension/node_modules/playwright/index.mjs';
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const dir = 'out/session';
mkdirSync(dir, { recursive: true });
const ext = resolve('../extension/dist/chrome');
const ctx = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  deviceScaleFactor: 3,
  viewport: { width: 440, height: 540 },
  locale: 'en-US',
  colorScheme: 'dark',
  reducedMotion: 'reduce',
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
});
try {
  await ctx.route(/^https?:/, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Offline film set</title>' }),
  );
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  const root = 'chrome-extension://' + new URL(sw.url()).host;
  await sw.evaluate(async () => {
    chrome.idle.queryState = async () => 'active';
    // Keep the first English phrase in each pool for repeatable artwork.
    Math.random = () => 0.04;
    await chrome.storage.local.set({
      settings: { lang: 'en', idleMinutes: 240 },
      incognitoTipHidden: true,
    });
  });
  const opt = await Promise.any([
    ...ctx.pages().map(async (page) => {
      await page.waitForURL(root + '/options/options.html', { timeout: 6000 });
      return page;
    }),
    ctx.waitForEvent('page', { timeout: 6000 }).then(async (p) => {
      await p.waitForURL(root + '/options/options.html', { timeout: 6000 });
      return p;
    }),
  ]);
  await opt.close();
  async function tab(url) {
    const page = await ctx.newPage();
    await page.goto(url);
    return page;
  }
  const doc = await tab('https://docs.google.com/document/d/film');
  const video = await tab('https://www.youtube.com/watch?v=film');
  const popup = await tab(root + '/popup/popup.html');
  await popup.waitForSelector('#task');
  const shot = async (name) =>
    popup.locator('body').screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' });
  const task = 'Finish my essay';
  for (let i = 0; i <= task.length; i++) {
    await popup.fill('#task', task.slice(0, i));
    await shot('task' + i);
  }
  await popup.selectOption('#preset', 'study');
  await popup.locator('#preset').blur();
  await shot('study');
  const boxes = {};
  for (const name of ['task', 'preset', 'goal', 'startBtn'])
    boxes[name] = await popup.locator('#' + name).boundingBox();
  writeFileSync(dir + '/fields.json', JSON.stringify(boxes));
  const read = () => popup.evaluate(async () => (await chrome.storage.local.get('session')).session);
  await popup.click('#startBtn');
  await popup.waitForSelector('#running');
  await doc.bringToFront();
  await popup.waitForSelector('#status.focus', { state: 'attached' });
  await shot('running');
  const first = await read();
  console.log(first);
  assert.equal(first.status, 'focus');
  assert.equal(first.presetId, 'study');
  await new Promise((r) => setTimeout(r, 4050));
  await video.bringToFront();
  await popup.waitForSelector('#status.distracted', { state: 'attached' });
  await shot('stopped');
  const paused = await read();
  console.log(paused);
  assert.equal(paused.currentHost, 'youtube.com');
  assert.equal(paused.nudgeAt - paused.since, 30000);
  async function overlay(page, name) {
    await page.waitForSelector('pop-out-pet', { state: 'attached', timeout: 46000 });
    await page.waitForTimeout(540);
    await page.screenshot({
      path: dir + '/' + name + '.png',
      omitBackground: true,
      clip: { x: 0, y: 306, width: 440, height: 234 },
    });
  }
  await overlay(video, 'nudge');
  assert.equal((await read()).focusedMs, paused.focusedMs);
  // Locate the real button in the closed shadow tree through the accessibility snapshot.
  const cdp = await ctx.newCDPSession(video);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const button = nodes.find((el) => el.role?.value === 'button' && el.name?.value === 'Take me back');
  const {
    model: { border },
  } = await cdp.send('DOM.getBoxModel', { backendNodeId: button.backendDOMNodeId });
  const x = (border[0] + border[4]) / 2,
    y = (border[1] + border[5]) / 2;
  console.log('button', x, y);
  writeFileSync(dir + '/button.json', JSON.stringify({ x, y: y - 306 }));
  await video.mouse.click(x, y);
  await overlay(doc, 'welcome');
  const back = await read();
  console.log(back);
  assert.equal(back.status, 'focus');
  assert.equal(back.comebacks, 1);
  assert.equal(back.totalNudges, 1);
  assert.equal(back.focusedMs, paused.focusedMs);
  await popup.waitForTimeout(1400);
  await shot('back');
  console.log('Resumed', await popup.textContent('#time'));
} finally {
  await ctx.close();
}
