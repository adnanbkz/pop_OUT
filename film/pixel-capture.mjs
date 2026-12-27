import { chromium } from 'playwright-core';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const dest = 'out/retro/';
mkdirSync(dest, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' });
try {
  const p = await b.newPage({
    offline: true,
    locale: 'en-US',
    colorScheme: 'light',
    viewport: { width: 1700, height: 960 },
    deviceScaleFactor: 3,
  });
  p.on('pageerror', (e) => console.log(e.message));
  p.setDefaultTimeout(5000);
  const key = (k) => p.locator('[data-k="' + k + '"]');
  const snap = (name, loc = p.locator('#app')) =>
    loc.screenshot({ path: dest + name + '.png', animations: 'disabled', omitBackground: true });
  await p.addInitScript(() => {
    Math.random = () => 0.31;
  });
  // Same-origin preview, fulfilled entirely from disk without starting a server.
  await p.route('**/*', (route) => {
    const url = new URL(route.request().url()),
      root = resolve('../desktop/dist'),
      path = resolve(root, '.' + url.pathname);
    if (url.host !== 'preview.invalid' || !path.startsWith(root + '/')) return route.abort();
    return route.fulfill({ path });
  });
  await p.goto('https://preview.invalid/index.html');
  await key('task').waitFor();
  await p.evaluate(() => document.fonts.ready);
  await key('task').fill('Read chapter 4');
  await key('later').click();
  // Choose reminder mode for this demo so the pet offers a return button.
  await p.evaluate(() => {
    const k = 'pop_out_windows_preview_state_v1',
      state = JSON.parse(localStorage[k]);
    Object.assign(state.settings, { blockMode: 'nudge', graceSeconds: 5 });
    localStorage[k] = JSON.stringify(state);
  });
  await p.reload();
  await key('tab:pets').click();
  await key('pet:pip').click();
  console.log((await p.locator('#app').innerText()).slice(0, 320));
  await snap('pets');
  await key('choose').click();
  await key('tab:home').click();
  await key('min-').click();
  const task = 'Finish my essay';
  await p.addStyleTag({ content: '.home-pet .pet {visibility:hidden}' });
  await snap('room');
  await p.addStyleTag({ content: '.home-pet .pet {visibility:visible}' });
  await snap('home');
  const panel = p.locator('form.panel');
  for (let i = 0; i <= task.length; i++) {
    await key('task').fill(task.slice(0, i));
    await snap('task' + i, panel);
  }
  const study = panel.getByText('Study', { exact: true });
  await study.click();
  await snap('study', panel);
  await key('min+').click();
  await snap('goal', panel);
  await snap('ready');
  const boxes = {};
  const form = await panel.boundingBox(),
    app = await p.locator('#app').boundingBox();
  for (const [name, loc] of Object.entries({
    task: key('task'),
    study,
    goal: key('min+'),
    start: key('start'),
    pet: p.locator('.home-pet .pet'),
  })) {
    const r = await loc.boundingBox();
    boxes[name] = [r.x - app.x, r.y - app.y, r.width, r.height];
  }
  boxes.panel = [form.x - app.x, form.y - app.y, form.width, form.height];
  console.log(app, boxes);
  writeFileSync(dest + 'fields.json', JSON.stringify(boxes));
  await key('start').click();
  await key('pause').waitFor();
  await snap('running');
  await p.locator('.preview-apps').getByText('YouTube').click();
  const overlay = p.frameLocator('iframe'),
    bubble = overlay.locator('#bubble');
  await bubble.locator('button').first().waitFor({ timeout: 42000 });
  console.log(await bubble.innerText());
  await bubble.locator('.main').waitFor();
  const bb = await bubble.boundingBox(),
    back = await bubble.locator('.main').boundingBox();
  console.log(bb, back);
  writeFileSync(
    dest + 'return.json',
    JSON.stringify([
      (back.x - bb.x + back.width * 0.72) / bb.width,
      (back.y - bb.y + back.height * 0.5) / bb.height,
    ]),
  );
  // Leave only the transparent overlay around the stepped corners.
  await p.addStyleTag({ content: 'html, body {background:transparent !important}' });
  await snap('bubble', bubble);
  await bubble.locator('.main').click();
} finally {
  await b.close();
}
