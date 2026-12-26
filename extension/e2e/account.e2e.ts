// Somebody with two browsers and one account, through the real sign-in and the real database
// (supabase/tests/server.mjs). It only runs when DATABASE_URL is there: see supabase/README.md.
//   DATABASE_URL=... POSTGREST=... GOTRUE=... node --test e2e/account.e2e.ts
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright';
import { dayBefore, k, startBrowser, tooWide, unnamed, waitFor, type Browser } from './browser.ts';

const skip = !process.env.DATABASE_URL && 'no database here';
const extension = fileURLToPath(new URL('..', import.meta.url));
/** Where to leave pictures of it, for a person to look at. */
const SHOTS = process.env.SHOTS;
const EMAIL = 'ana@example.com';

let server: any;
let home: Browser;
let school: Browser;

const build = (board?: object) =>
  execFileSync(process.execPath, ['build.mjs'], { cwd: extension, env: { ...process.env, POPOUT_BOARD: board ? JSON.stringify(board) : '' }, stdio: 'pipe' });

before(async () => {
  if (skip) return;
  const path = '../../supabase/tests/server.mjs';
  server = await (await import(path)).startServer();
  build({ url: server.url, key: server.key, accounts: true });
  [home, school] = await Promise.all([startBrowser(), startBrowser({ locale: 'es-ES' })]);
  for (const who of [home, school]) await who.ctx.route(`${server.url}/**`, (route) => route.continue());
});
after(async () => {
  await Promise.all([home?.close(), school?.close()]);
  await server?.stop();
  if (server) build(); // dist/ as the other tests expect it
});

const today = () => dayBefore(0);
const day = (focusedMin: number) => ({ focusedMs: focusedMin * 60_000, sessions: 1, goals: 1, nudges: 0, comebacks: 0 });
const minutes = async (who: Browser) => Math.round(((await who.state()).store.totals?.[today()]?.focusedMs ?? 0) / 60_000);
const shot = async (page: Page, name: string) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }));

async function signIn(page: Page): Promise<void> {
  const had = server.letters.length;
  await page.fill(k('account-email'), EMAIL);
  await page.check(k('account-agree'));
  await page.click(k('account-send'));
  await page.waitForSelector(k('account-code'));
  assert.equal(server.letters.length, had + 1);
  await page.fill(k('account-code'), await server.codeFor(EMAIL));
  await page.press(k('account-code'), 'Enter');
  await page.waitForSelector(k('account-leave'));
}

test('one account in two browsers, from the first code to deleting it', { skip }, async () => {
  await home.clean({ totals: { [today()]: day(50) }, growth: { pip: { ms: 9 * 3_600_000, form: 2 } } });
  await school.clean({ totals: { [today()]: day(20) } });

  // At home: found from the diary. Nothing goes before agreeing.
  const hers = await home.settings('diary');
  await hers.setViewportSize({ width: 1000, height: 900 });
  await shot(hers, 'diary-offer-en');
  await hers.click(k('account-offer'));
  await hers.waitForSelector(k('account-email'));
  assert.deepEqual(await unnamed(hers), []);
  await hers.fill(k('account-email'), EMAIL);
  await hers.click(k('account-send'));
  assert.equal(await hers.$eval(k('account-agree'), (el) => (el as HTMLInputElement).validity.valueMissing), true);
  assert.equal(server.seen.length, 0, 'not without agreeing');
  await shot(hers, 'sign-in-en');
  await hers.check(k('account-agree'));
  await hers.click(k('account-send'));
  await hers.waitForSelector(k('account-code'));
  await waitFor('the field to be ready', () => hers.evaluate(() => (document.activeElement as HTMLElement).dataset.k), (at) => at === 'account-code');
  const code = await server.codeFor(EMAIL);
  await hers.fill(k('account-code'), code === '000000' ? '111111' : '000000');
  await hers.press(k('account-code'), 'Enter');
  await hers.waitForSelector('.board-trouble[role=alert] .i');
  await shot(hers, 'wrong-code-en');
  await hers.fill(k('account-code'), code);
  await hers.click(k('account-enter'));
  await hers.waitForSelector(k('account-leave'));
  await waitFor('it to be saved', async () => (await home.state()).store.account.saved, Boolean);

  // At school the same account brings all of it, and both add up.
  await new Promise((r) => setTimeout(r, 1100)); // the sign-in sends one letter a second at most
  const his = await school.settings('account');
  await his.setViewportSize({ width: 1000, height: 900 });
  await shot(his, 'sign-in-es');
  await signIn(his);
  await waitFor('the minutes of home', () => minutes(school), (min) => min === 70);
  assert.deepEqual((await school.state()).store.growth.pip, { ms: 9 * 3_600_000, form: 2 });
  await shot(his, 'account-es');
  await hers.click(k('account-save'));
  await waitFor('the minutes of school', () => minutes(home), (min) => min === 70);

  // A session at school: its minutes go by themselves.
  await school.send({ type: 'start', presetId: 'project', task: 'Secret essay', goalMin: 25 });
  const { session } = await school.state();
  await school.set({ session: { ...session, focusedMs: 5 * 60_000 } });
  await school.send({ type: 'stop' });
  await waitFor('them to arrive', async () => server.sql(`select sum(focused_ms) from progress.days`), (ms) => Number(ms) >= 75 * 60_000);
  await hers.click(k('account-save'));
  await waitFor('home to know', () => minutes(home), (min) => min === 75);
  assert.ok(server.seen.every(({ body }: { body: string }) => !/Secret|project|github/.test(body)));

  // In every language, wide and narrow, nothing sticks out.
  for (const lang of ['en', 'es', 'fr', 'zh', 'ar']) {
    const { settings } = await home.state();
    await home.set({ settings: { ...settings, lang } });
    await hers.waitForFunction((l) => document.documentElement.lang === l, lang);
    for (const width of [1000, 700, 380]) {
      await hers.setViewportSize({ width, height: 800 });
      assert.deepEqual(await tooWide(hers), [], `${lang} ${width}`);
      await shot(hers, `account-${lang}-${width}`);
    }
    for (const view of ['settings', 'diary']) {
      await hers.goto(hers.url().replace(/#.*/, `#${view}`));
      await hers.waitForSelector(k(view === 'diary' ? 'forget' : 'account-open'));
      assert.deepEqual(await tooWide(hers), [], `${view} ${lang}`);
      await shot(hers, `${view}-${lang}`);
    }
    await hers.goto(hers.url().replace(/#.*/, '#account'));
    await hers.waitForSelector(k('account-leave'));
  }
  const { settings } = await home.state();
  await home.set({ settings: { ...settings, lang: 'en' } });
  await hers.setViewportSize({ width: 1000, height: 900 });

  // Everything, in a file.
  await hers.waitForSelector(`${k('account-take')}:enabled`);
  const [file] = await Promise.all([hers.waitForEvent('download'), hers.click(k('account-take'))]);
  const data = JSON.parse(readFileSync((await file.path())!, 'utf8'));
  assert.equal(data.email, EMAIL);
  assert.deepEqual([data.browsers.length, data.sign_ins.length], [2, 2]);

  // The diary deleted at home goes from the account, and from school the next time.
  await home.send({ type: 'forget-diary' });
  await waitFor('it to go', async () => server.sql('select count(*) from progress.days'), (n) => n === '0');
  await his.click(k('account-save'));
  await waitFor('school to forget', () => minutes(school), (min) => min === 0);
  assert.equal((await school.state()).store.growth.pip.form, 2);

  // School signs out, and in again: the diary and the forms are as they were.
  await his.click(k('account-leave'));
  await his.waitForSelector(k('account-email'));
  assert.equal(server.sql('select count(*) from auth.sessions'), '1');

  // Without internet nothing is deleted, and it says so. Then the account goes, whole.
  await home.ctx.setOffline(true);
  await hers.click(k('account-delete'));
  await shot(hers, 'delete-en');
  await hers.click('dialog .btn.stop');
  await hers.waitForSelector('.board-trouble[role=alert] .i');
  assert.ok((await home.state()).store.account);
  await home.ctx.setOffline(false);
  await hers.click(k('account-delete'));
  await hers.click('dialog .btn.stop');
  await hers.waitForSelector(k('account-email'));
  await shot(hers, 'deleted-en');
  for (const table of ['auth.users', 'auth.sessions', 'progress.people', 'progress.devices', 'progress.pets']) assert.equal(server.sql(`select count(*) from ${table}`), '0', table);
  assert.equal((await home.state()).store.drawers, undefined);
  assert.equal((await home.state()).store.growth.pip.form, 2, 'what is here stays');
  assert.deepEqual([...home.errors, ...school.errors], []);
});
