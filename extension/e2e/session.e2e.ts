// A focus session, from the list of the day to "Did you finish it?", in a real browser.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { axNodes, buttonsOf, GITHUB, k, popupFits, startBrowser, waitFor, YOUTUBE, type Browser } from './browser.ts';

let b: Browser;
before(async () => {
  b = await startBrowser();
});
after(() => b?.close());

const statusIs = (status: string) => (s: { session: { status: string } | null }) => s.session?.status === status;

test('the list of the day: write it, tick it, take it off, start from it', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const popup = await b.popup();
  // EXT-20: the task field has the focus, so you can type straight away.
  assert.equal(await popup.evaluate(() => (document.activeElement as HTMLElement).dataset.k), 'task');
  await popup.keyboard.type('Write the essay'); // no click first
  await popup.click(k('later'));
  const written = () => popup.$$eval('.note .what', (els) => els.map((e) => e.textContent));
  await waitFor('the task on the wall', written, (t) => t.join() === 'Write the essay');
  assert.equal(await popup.inputValue(k('task')), '');
  assert.equal(await popup.evaluate(() => (document.activeElement as HTMLElement).dataset.k), 'task', 'ready for the next one');
  await popup.keyboard.type('Call Ana');
  await popup.click(k('later'));
  await waitFor('two tasks', written, (t) => t.length === 2);

  const tick = popup.getByRole('checkbox').first();
  await tick.click();
  await waitFor('it is ticked', () => popup.$$eval('.tick', (els) => els.map((e) => e.getAttribute('aria-checked')).sort().join()), (v) => v === 'false,true');
  await popup.locator('.note .drop').last().click();
  await waitFor('one task', written, (t) => t.length === 1);
  await popup.locator('.note .what').first().click();
  assert.equal(await popup.inputValue(k('task')), 'Call Ana', 'a tap brings it to the field');
  assert.equal(await popup.evaluate(() => (document.activeElement as HTMLElement).dataset.k), 'start');
  await popup.close();
});

// Start and then, without a look, the second click of the two on what has come up in its place.
test('the second click of a double one presses nothing new', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const work = await b.open(GITHUB);
  const popup = await b.popup();
  await work.bringToFront();
  const press = async (key: string, count: number) => {
    const at = (await popup.locator(k(key)).boundingBox())!;
    await popup.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await popup.mouse.down({ clickCount: count });
    await popup.mouse.up({ clickCount: count });
  };
  const minutes = () => popup.inputValue(k('minutes'));
  const before = Number(await minutes());
  for (let count = 1; count <= 4; count += 1) await press('min+', count);
  assert.equal(Number(await minutes()), before + 20, 'the same button, as fast as you like');
  await popup.fill(k('task'), 'Write the essay');
  await press('start', 1);
  await popup.waitForSelector(k('break'));
  await press('break', 2);
  await popup.waitForTimeout(300);
  assert.notEqual((await b.state()).session?.status, 'paused');
  await press('pause', 1);
  await waitFor('a pause', b.state, statusIs('paused'));
  await popup.locator(k('pause')).filter({ hasText: 'Carry on' }).waitFor();
  await press('pause', 2);
  await popup.waitForTimeout(300);
  assert.equal((await b.state()).session.status, 'paused', 'nor does it undo the first');
  await press('pause', 1);
  await waitFor('the clock again', b.state, (s) => s.session?.status !== 'paused');
  await b.send({ type: 'stop' });
  for (const p of [popup, work]) await p.close();
});

// EXT-U1: a site the profile forgot used to mean a reminder every 2 minutes until you found Settings.
test('off the task: the bubble lets the site through for this session, the popup for good', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const popup = await b.popup();
  const page = await b.open('https://notes.example/today');
  await page.bringToFront();
  await b.send({ type: 'start', presetId: 'project', task: 'Allow test', goalMin: 25 });
  await waitFor('off the task', b.state, statusIs('distracted'));
  await b.nudgeNow();
  await b.bubbleOn(page);
  // A site on neither list: the likely answer goes first, and it asks instead of telling off.
  assert.deepEqual((await buttonsOf(page)).slice(0, 4), ['It’s for the task', 'I’m on it', 'Give me 5 min', 'Always goes with “Code”']);
  await b.focusPet(); // with the keyboard only
  await page.keyboard.press('Enter');
  let s = await waitFor('focus on the allowed site', b.state, statusIs('focus'));
  assert.deepEqual(s.session.allowed, ['notes.example']);
  assert.doesNotMatch(JSON.stringify(s.settings), /notes\.example/, 'the profile itself is unchanged');

  const other = await b.open('https://drafts.example/');
  await other.bringToFront();
  await waitFor('off the task again', b.state, statusIs('distracted'));
  await waitFor('the reason in the popup', () => popup.textContent('.where'), (t) => /drafts\.example/.test(t ?? ''));
  await popupFits(popup, 'off the task');
  await popup.focus(k('always'));
  await popup.keyboard.press('Enter');
  s = await waitFor('focus on the added site', b.state, statusIs('focus'));
  assert.ok(s.settings.presets.find((p: { id: string }) => p.id === 'project').sites.includes('drafts.example'));
  assert.deepEqual(s.session.allowed, ['notes.example'], 'saved in the profile, not as a session extra');
  await waitFor('the button to go', () => popup.isVisible(k('always')), (shown) => !shown);
  await b.send({ type: 'stop' });
  for (const p of [popup, page, other]) await p.close();
});

test('leaving a task: a kind question, and the reason is kept nowhere', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const work = await b.open(GITHUB);
  const popup = await b.popup();
  await popup.fill(k('task'), 'Long thing');
  await popup.selectOption(k('profile'), 'project');
  await popup.click(k('start'));
  await popup.waitForSelector(k('stop'));
  await work.bringToFront();
  await waitFor('focus', b.state, statusIs('focus'));
  await popup.bringToFront();
  await popup.click(k('stop'));
  assert.equal(await popup.evaluate(() => (document.activeElement as HTMLElement).dataset.k), 'keep', 'staying is one key away');
  await popupFits(popup, 'the question');
  await popup.keyboard.press('Enter');
  await popup.waitForSelector(k('stop'));
  assert.ok((await b.state()).session, 'still going');
  await popup.click(k('stop'));
  await popup.getByRole('button', { name: 'I’m tired' }).click();
  await popup.waitForSelector(k('ok'));
  const { store, alarms, badge } = await waitFor('the end', b.state, (s) => s.session === null);
  assert.doesNotMatch(JSON.stringify(store), /tired|reply|reason/i);
  assert.deepEqual([alarms, badge], [[], ''], 'nothing is left running');
  await popup.close();
  await work.close();
});

test('a session: focus, reminder, welcome back, pause, carry on, the time is up, finished', async () => {
  await b.clean({ settings: { lang: 'en' } });
  const work = await b.open(GITHUB);
  const fun = await b.open(YOUTUBE);
  const popup = await b.popup();
  await popup.keyboard.type('Fix the login bug');
  await popup.selectOption(k('profile'), 'project');
  await popup.fill(k('minutes'), '1');
  await popup.press(k('minutes'), 'Tab');
  await popup.press(k('task'), 'Enter');
  await popup.waitForSelector('.clock');

  await work.bringToFront();
  let s = await waitFor('focus on github', b.state, statusIs('focus'));
  assert.deepEqual(s.alarms, ['check'], 'only the check alarm while focused');

  await fun.bringToFront();
  s = await waitFor('off the task on youtube', b.state, statusIs('distracted'));
  assert.deepEqual(s.alarms, ['nudge']);
  await waitFor('the pet on youtube', () => fun.evaluate(() => !!document.querySelector('pop-out-pet')), Boolean, 45_000);
  await b.bubbleOn(fun);

  // EXT-U2: the first button switches back to the tab you were working in.
  assert.deepEqual(await buttonsOf(fun), ['Take me back', 'Give me 5 min', 'It’s for the task', 'Always goes with “Code”', 'Close']);
  await b.focusPet();
  await fun.keyboard.press('Enter');
  s = await waitFor('focus again', b.state, statusIs('focus'));
  assert.equal(await work.evaluate(() => document.visibilityState), 'visible', 'the GitHub tab is in front');
  assert.equal(s.session.totalNudges, 1);
  await b.bubbleOn(work);
  assert.ok((await axNodes(work)).some((n) => n.role === 'status'), 'welcome back is a polite status for screen readers');

  await popup.click(k('pause'));
  s = await waitFor('the pause', b.state, statusIs('paused'));
  assert.deepEqual(s.alarms, ['pause-reminder'], 'one single question, 15 minutes later');
  await popup.click(k('pause'));
  await work.bringToFront();
  s = await waitFor('going on', b.state, statusIs('focus'));
  assert.deepEqual(s.alarms, ['check']);

  // The end is due when the check alarm says; it must not wait for a once-a-minute tick.
  const due = s.session.checkAt as number;
  s = await waitFor('the time to be up', b.state, (v) => v.session?.done === true, due - Date.now() + 10_000);
  assert.ok(Date.now() - due < 8_000, `reached ${Date.now() - due} ms after it was due`);
  assert.equal(s.badge, '✓');
  assert.deepEqual(s.alarms, []);

  await popup.bringToFront();
  await popup.waitForSelector(k('yes'));
  assert.match((await popup.textContent('h1')) ?? '', /Fix the login bug/);
  assert.match((await popup.textContent('.panel')) ?? '', /1/, 'with its reminders');
  await popupFits(popup, 'the end');
  await popup.click(k('yes'));
  await popup.waitForSelector(k('ok'));
  // The clock had run out, so the pet can't say they finished before it did.
  assert.doesNotMatch((await popup.textContent('#say')) ?? '', /before the clock|to spare|beats any timer/);
  s = await waitFor('the end', b.state, (v) => v.session === null);
  assert.equal(s.badge, '');
  assert.equal(s.store.tasks[0].status, 'done');
  assert.doesNotMatch(JSON.stringify(s.store.totals), /github|youtube|login/i, 'numbers only');
  assert.doesNotMatch(JSON.stringify(s.store), /youtube\.com\/watch|adnanbkz/, 'no address of a page is kept');
  await popup.click(k('ok'));
  await popup.waitForSelector(k('start'));
  await popup.click(k('tab:navDiary'));
  assert.match((await popup.getAttribute('.week', 'aria-label')) ?? '', /: 1 min/);
  assert.match((await popup.textContent('.log')) ?? '', /Fix the login bug/);
  assert.deepEqual(b.errors, []);
  for (const page of [popup, work, fun]) await page.close();
});

test('a long task is read whole, and the popup still fits', async () => {
  const task = 'Preparar las diapositivas de la presentación del lunes con ventas';
  await b.clean({ settings: { lang: 'es' } });
  const work = await b.open(GITHUB);
  const popup = await b.popup();
  await popup.fill(k('task'), task);
  await popup.selectOption(k('profile'), 'project');
  await popup.click(k('start'));
  await popup.waitForSelector(k('stop'));
  await work.bringToFront();
  await waitFor('focus', b.state, statusIs('focus'));
  await popup.bringToFront();
  await popupFits(popup, 'the session');
  const title = await popup.$eval('h1 .cut2', (el) => ({ text: el.textContent, hidden: el.scrollHeight - el.clientHeight }));
  assert.equal(title.text, task);
  assert.ok(title.hidden <= 2, `${title.hidden}px of the title are cut`);
  await popup.click(k('stop'));
  await popupFits(popup, 'the question');
  await popup.close();
});
