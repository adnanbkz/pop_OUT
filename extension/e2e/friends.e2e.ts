// Two friends, each in their own browser, compete through the real database (supabase/tests/server.mjs).
// It needs Postgres and PostgREST, so it only runs when DATABASE_URL is there: see supabase/README.md.
//   DATABASE_URL=... POSTGREST=... node --test e2e/friends.e2e.ts
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright';
import { dayBefore, k, startBrowser, tooWide, unnamed, waitFor, type Browser } from './browser.ts';

const skip = !process.env.DATABASE_URL && 'no database here';
const extension = fileURLToPath(new URL('..', import.meta.url));
/** Where to leave pictures of it, for a person to look at. */
const SHOTS = process.env.SHOTS;

let server: any;
let ana: Browser;
let leo: Browser;

const build = (board?: object) =>
  execFileSync(process.execPath, ['build.mjs'], { cwd: extension, env: { ...process.env, POPOUT_BOARD: board ? JSON.stringify(board) : '' }, stdio: 'pipe' });

before(async () => {
  if (skip) return;
  const path = '../../supabase/tests/server.mjs';
  server = await (await import(path)).startServer();
  build({ url: server.url, key: server.key });
  [ana, leo] = await Promise.all([startBrowser(), startBrowser({ locale: 'es-ES' })]);
  for (const who of [ana, leo]) await who.ctx.route(`${server.url}/**`, (route) => route.continue());
});
after(async () => {
  await Promise.all([ana?.close(), leo?.close()]);
  await server?.stop();
  if (server) build(); // dist/ as the other tests expect it
});

const today = () => dayBefore(0);
const day = (focusedMin: number) => ({ focusedMs: focusedMin * 60_000, sessions: 1, goals: 1, nudges: 0, comebacks: 0 });
const rows = (page: Page) => page.$$eval('.board li', (all) => all.map((li) => [li.querySelector('.board-place')!.textContent, li.querySelector('b')!.textContent, li.querySelector('.board-time')!.textContent]));
const see = (page: Page, want: string[][]) => waitFor('the leaderboard', () => rows(page), (now) => JSON.stringify(now) === JSON.stringify(want));
const shot = async (page: Page, name: string) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }));

test('two friends, from the first group to leaving it', { skip }, async () => {
  await ana.clean({ totals: { [today()]: day(50) } });
  await leo.clean({ totals: { [today()]: day(20) } });

  // Ana starts a group, but not before agreeing.
  const hers = await ana.settings('friends');
  await hers.setViewportSize({ width: 1000, height: 900 });
  assert.equal(server.seen.length, 0, 'opening it sends nothing');
  assert.deepEqual(await unnamed(hers), []);
  assert.deepEqual(await tooWide(hers), []);
  await shot(hers, 'join-en');
  await hers.fill(k('board-name'), 'Ana');
  await hers.click(k('board-start'));
  assert.equal(await hers.$eval(k('board-agree'), (el) => (el as HTMLInputElement).validity.valueMissing), true);
  assert.equal(server.seen.length, 0, 'not without agreeing');
  await hers.check(k('board-agree'));
  await hers.click(k('board-start'));
  await see(hers, [['1', 'Ana', '50 min']]);
  const code = (await hers.textContent('.board-code'))!;
  assert.match(code, /^[A-Z2-9]{5}-[A-Z2-9]{5}$/);

  // Leo writes it wrong, then right, and with the Enter key.
  const his = await leo.settings('friends');
  await his.setViewportSize({ width: 1000, height: 900 });
  await his.fill(k('board-name'), 'Leo 🦊');
  await his.check(k('board-agree'));
  await his.fill(k('board-code'), 'AAAAA-AAAAA');
  await his.press(k('board-code'), 'Enter');
  await his.waitForSelector('.board-trouble[role=alert] .i');
  await shot(his, 'wrong-code-es');
  assert.equal(await his.inputValue(k('board-name')), 'Leo 🦊', 'what was typed stays');
  await his.fill(k('board-code'), code.toLowerCase());
  await his.press(k('board-code'), 'Enter');
  await see(his, [['1', 'Ana', '50 min'], ['2', 'Leo 🦊', '20 min']]);
  await shot(his, 'group-es');

  // Leo works; his minutes go by themselves when the session ends.
  await leo.set({ totals: { [today()]: day(65) } });
  await leo.send({ type: 'start', presetId: 'project', task: 'Secret essay', goalMin: 25 });
  const session = (await leo.state()).session;
  await leo.set({ session: { ...session, focusedMs: 5 * 60_000 } });
  const before = server.seen.length;
  await leo.send({ type: 'stop' });
  await waitFor('his minutes to go', async () => server.seen.length, (n) => n > before);
  await hers.click(k('board-update'));
  await see(hers, [['1', 'Leo 🦊', '1 h 10 min'], ['2', 'Ana', '50 min']]);
  assert.ok(server.seen.every(({ body }: { body: string }) => !/Secret|project|github/.test(body)));

  // A new nickname.
  await hers.fill(k('board-name'), 'Ana B.');
  await hers.click(k('board-update'));
  await hers.waitForSelector(`${k('board-update')}:enabled`);
  assert.equal(await hers.inputValue(k('board-name')), 'Ana B.', 'what was typed stays while the page is drawn again');
  await hers.click(k('board-rename'));
  await see(hers, [['1', 'Leo 🦊', '1 h 10 min'], ['2', 'Ana B.', '50 min']]);

  // In every language, wide and narrow, nothing sticks out.
  for (const lang of ['en', 'es', 'fr', 'zh', 'ar']) {
    const { settings } = await ana.state();
    await ana.set({ settings: { ...settings, lang } });
    await hers.waitForFunction((l) => document.documentElement.lang === l, lang);
    for (const width of [1000, 700, 380]) {
      await hers.setViewportSize({ width, height: 800 });
      assert.deepEqual(await tooWide(hers), [], `${lang} ${width}`);
      await shot(hers, `group-${lang}-${width}`);
    }
    await hers.goto(hers.url().replace('#friends', '#settings'));
    await shot(hers, `settings-${lang}`);
    await hers.goto(hers.url().replace('#settings', '#friends'));
    await hers.waitForSelector('.board li');
  }

  // Ana takes Leo out: he is told, and can't come back with the old code.
  await hers.setViewportSize({ width: 1000, height: 900 });
  await hers.click('.board li:not(.me) button');
  await shot(hers, 'take-out-ar');
  await hers.click('dialog .btn.stop');
  await waitFor('Leo to be out', () => rows(hers), (now) => now.length === 1);
  await his.click(k('board-update'));
  await his.waitForSelector(k('board-start'));
  assert.match((await his.textContent('.board-trouble'))!, /Ya no estás/);
  assert.equal((await leo.state()).store.board, undefined);
  await shot(his, 'gone-es');

  // Without the server: it says so, and forgets nothing.
  await ana.ctx.setOffline(true);
  await hers.click(k('board-leave'));
  await hers.click('dialog .btn.stop');
  await hers.waitForSelector('.board-trouble[role=alert] .i');
  assert.ok((await ana.state()).store.board, 'still in the group');
  await ana.ctx.setOffline(false);
  await hers.click(k('board-leave'));
  await hers.click('dialog .btn.stop');
  await hers.waitForSelector(k('board-start'));
  assert.equal((await ana.state()).store.board, undefined);
  assert.equal(server.sql('select count(*) from board.players'), '0', 'nothing is left there');
  assert.equal(server.sql('select count(*) from board.groups'), '0');
  assert.deepEqual([...ana.errors, ...leo.errors], []);
});
