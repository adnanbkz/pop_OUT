// The Play page: coins from studying, what they buy, and games only when nobody is working.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openPage } from './page.ts';
import { defaultState } from './state.ts';

const NOW = new Date(2026, 11, 29, 10).getTime();
const state = () => ({
  ...defaultState({ lang: 'en', blockMode: 'nudge', motivationIntervalMin: 0, desktopPetEnabled: false, petId: 'pip' }),
  historyFormat: 2 as const,
  metMofle: true,
});

test('a session gives its coins once, and the window says how many', async (t) => {
  const page = await openPage(t, { now: NOW, state: state() });
  await page.startSession({ task: 'Report', presetId: 'project', goalMin: 10 });
  await page.pass(11 * 60_000);
  assert.equal(page.app.session?.done, true);
  assert.equal(page.app.state.purse?.coins, 40 + 12);
  assert.ok(page.text('#view').includes('+12'));
  await page.click('spend');
  assert.equal(page.app.view, 'play');
  assert.ok(page.text('.place').includes('52'));
  await page.click('tab:home');
  await page.click('yes');
  assert.equal(page.app.state.purse?.coins, 52);
});

test('feeding and buying take coins, and what is too dear cannot be pressed', async (t) => {
  const page = await openPage(t, { now: NOW, state: state() });
  await page.click('tab:play');
  await page.click('food:pizza');
  assert.equal(page.app.state.purse?.coins, 24);
  await page.click('What to do:clothes');
  assert.equal(page.find('[data-k="wear:wizard"]')?.disabled, true);
  assert.equal(page.find('[data-k="wear:flower"]')?.disabled, true, '30 coins');
  page.app.state.purse = { ...page.app.state.purse!, coins: 100 };
  await page.click('What to do:clothes');
  await page.click('wear:flower');
  assert.deepEqual(page.app.state.purse?.outfits, { pip: { head: 'flower' } });
  await page.click('wear:flower');
  assert.deepEqual(page.app.state.purse?.outfits.pip, {});
  assert.deepEqual([page.app.state.purse?.coins, page.app.state.purse?.owned], [70, ['flower']]);
});

test('there are games before a session and after it, and none during it or in its pauses', async (t) => {
  const page = await openPage(t, { now: NOW, state: state() });
  await page.click('tab:play');
  await page.click('What to do:games');
  await page.click('game:chess');
  assert.equal(page.findAll('.sq').length, 64);
  await page.startSession({ task: 'Report', presetId: 'project', goalMin: 5 });
  await page.click('tab:play');
  assert.equal(page.findAll('.sq').length, 0);
  assert.equal(page.find('[data-k="game:sudoku"]'), null);
  assert.ok(page.text('.play-shelf').includes('wait'));
  page.togglePause(true);
  await page.click('tab:play');
  assert.equal(page.findAll('.sq').length, 0, 'a pause is part of the session');
  page.togglePause(false);
  await page.pass(6 * 60_000);
  await page.click('tab:play');
  assert.equal(page.findAll('.sq').length, 64, 'the game was waiting');
});

test('chess: the person moves, the pet answers', async (t) => {
  const page = await openPage(t, { now: NOW, state: state() });
  await page.click('tab:play');
  await page.click('What to do:games');
  await page.click('game:chess');
  const pieces = () => page.findAll('.sq').map((sq) => sq.attributes['aria-label']);
  await page.click('sq:52');
  await page.click('sq:36');
  assert.ok(pieces()[36].startsWith('e4: Pawn, yours'));
  const before = pieces().join();
  await page.pass(1000);
  assert.notEqual(pieces().join(), before);
  assert.ok(page.text('.game').includes('Your turn'));
});

test('what nobody says: an answer that is not on the list can be tried again', async (t) => {
  const page = await openPage(t, { now: NOW, state: state() });
  await page.click('tab:play');
  await page.click('What to do:games');
  await page.click('game:rare');
  const say = async (text: string) => {
    const input = page.find('[data-k="rare"]')!;
    input.value = text;
    input.oninput({});
    page.find('form')!.onsubmit({ preventDefault() {} });
    await page.pass(0);
  };
  await say('zzzz');
  assert.ok(page.text('.game').includes('zzzz'));
  for (let i = 0; i < 5; i++) {
    await page.click('rare-skip');
    await page.click('rare-next');
  }
  assert.ok(page.text('.game').includes('0 points out of 500'));
});
