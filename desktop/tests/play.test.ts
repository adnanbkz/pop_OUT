// The Play page: coins from studying, what they buy, and games only when nobody is working.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as checkers from '../../pets/games/checkers.ts';
import * as chess from '../../pets/games/chess.ts';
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

test('chess: restarting, leaving or starting a session cancels the pet timer', async (t) => {
  const page = await openPage(t, { now: NOW, state: state() });
  await page.click('tab:play');
  await page.click('What to do:games');
  await page.click('game:chess');
  const pieces = () => page.findAll('.sq').map((sq) => sq.attributes['aria-label']);

  // Move e2-e4, then start a new game before the 450 ms reply fires.
  await page.click('sq:52');
  await page.click('sq:36');
  await page.click('new-game');
  const fresh = pieces().join();
  await page.pass(1000);
  assert.equal(pieces().join(), fresh, 'old timer did not touch the new game');
  assert.ok(pieces()[52].startsWith('e2: Pawn, yours'));

  // Move e2-e4, then leave the board before 450 ms: pet must not move while away.
  await page.click('sq:52');
  await page.click('sq:36');
  await page.click('games');
  await page.pass(1000);
  await page.click('game:chess');
  assert.ok(page.text('.game').includes('thinking'), 'pet did not move while on the menu');
  await page.pass(1000);
  assert.ok(page.text('.game').includes('Your turn'), 'pet resumes once back on the board');

  // Move e2-e4, switch to another tab (without starting a session) before 450 ms: pet must not move off screen.
  await page.click('new-game');
  await page.click('sq:52');
  await page.click('sq:36');
  await page.click('tab:home');
  await page.pass(1000);
  await page.click('tab:play');
  assert.ok(page.text('.game').includes('thinking'), 'pet did not move while on another tab');
  await page.pass(1000);
  assert.ok(page.text('.game').includes('Your turn'));

  // Move d2-d4, switch away and start a session before 450 ms: pet must not move during the session.
  await page.click('new-game');
  await page.click('sq:51');
  await page.click('sq:35');
  await page.click('tab:home');
  await page.startSession({ task: 'Report', presetId: 'project', goalMin: 5 });
  await page.pass(6 * 60_000);
  await page.click('tab:play');
  assert.ok(page.text('.game').includes('thinking'), 'pet did not move during the session');
  await page.pass(1000);
  assert.ok(page.text('.game').includes('Your turn'));
});

test('chess and checkers: the pet does not move after a draw with legal moves left', async (t) => {
  const page = await openPage(t, { now: NOW, state: state() });
  await page.click('tab:play');
  await page.click('What to do:games');
  await page.click('game:chess');
  const games = (await page.part('games')) as typeof import('../src/ui/games.ts');
  // Kg1 takes g2, leaving only kings (draw, even though Black still has 3 king moves).
  games.startChess(chess.chessFrom('7k/8/8/8/8/8/6p1/6K1 w - -'));
  await page.click('tab:play');
  await page.click('sq:62');
  await page.click('sq:54');
  assert.ok(page.text('.game').includes('A draw'));
  const atDraw = page.findAll('.sq').map((sq) => sq.attributes['aria-label']).join();
  await page.pass(1000);
  assert.equal(page.findAll('.sq').map((sq) => sq.attributes['aria-label']).join(), atDraw);
  assert.ok(page.text('.game').includes('A draw'));

  // Checkers: quiet hits 40 on a king move while Black still has legal king moves.
  await page.click('games');
  const quietBoard: checkers.Checkers['board'] = Array(64).fill(null);
  quietBoard[42] = 'W';
  quietBoard[21] = 'B';
  games.startCheckers({ board: quietBoard, turn: 'w', quiet: 39 });
  await page.click('game:checkers');
  await page.click('sq:42');
  await page.click('sq:35');
  assert.ok(page.text('.game').includes('A draw'));
  const atCheckersDraw = page.findAll('.sq').map((sq) => sq.attributes['aria-label']).join();
  await page.pass(1000);
  assert.equal(page.findAll('.sq').map((sq) => sq.attributes['aria-label']).join(), atCheckersDraw);
  assert.ok(page.text('.game').includes('A draw'));
});

test('sudoku: modifier shortcuts do not overwrite cells and Arabic zero erases', async (t) => {
  const page = await openPage(t, { now: NOW, state: state() });
  await page.click('tab:play');
  await page.click('What to do:games');
  await page.click('game:sudoku');
  const empty = page.findAll('.cell').find((c) => !c.classList.contains('given'))!;
  const key = empty.dataset.k!;
  await page.click(key);
  const press = (detail: object) => page.find('.sudoku')!.onkeydown({ target: page.find(`[data-k="${key}"]`), preventDefault() {}, ...detail });

  press({ key: '1', ctrlKey: true });
  assert.equal(page.find(`[data-k="${key}"]`)!.textContent, '');
  press({ key: '2', metaKey: true });
  assert.equal(page.find(`[data-k="${key}"]`)!.textContent, '');
  press({ key: '3', altKey: true });
  assert.equal(page.find(`[data-k="${key}"]`)!.textContent, '');

  press({ key: '5' });
  assert.equal(page.find(`[data-k="${key}"]`)!.textContent, '5');
  press({ key: ' ' });
  assert.equal(page.find(`[data-k="${key}"]`)!.textContent, '5');
  press({ key: '٠' });
  assert.equal(page.find(`[data-k="${key}"]`)!.textContent, '');
});

test('boards: labels, aria-invalid, pet move announcement and roving tabindex', async (t) => {
  const page = await openPage(t, { now: NOW, state: state() });
  await page.click('tab:play');
  await page.click('What to do:games');

  // Sudoku: given label, roving tabindex, focus sync and aria-invalid on clashes.
  await page.click('game:sudoku');
  const cells = () => page.findAll('.cell');
  assert.equal(cells().filter((c) => c.tabIndex === 0).length, 1);
  assert.equal(cells().filter((c) => c.tabIndex === -1).length, 80);
  const given = cells().find((c) => c.classList.contains('given'))!;
  assert.ok(given.attributes['aria-label'].includes('fixed'));
  const editable = cells().find(
    (c, at) => !c.classList.contains('given') && cells().slice(Math.floor(at / 9) * 9, Math.floor(at / 9) * 9 + 9).some((o) => o.textContent),
  )!;
  const row = Math.floor(Number(editable.dataset.at) / 9);
  const clash = cells().slice(row * 9, row * 9 + 9).find((o) => o.textContent)!.textContent;
  editable.onfocus({});
  assert.ok(page.find(`[data-k="${editable.dataset.k}"]`)!.classList.contains('here'));
  assert.equal(page.find(`[data-k="${editable.dataset.k}"]`)!.tabIndex, 0);
  assert.equal(cells().filter((c) => c.tabIndex === 0).length, 1);
  page.find('.sudoku')!.onkeydown({ target: page.find(`[data-k="${editable.dataset.k}"]`), preventDefault() {}, key: clash });
  assert.equal(page.find(`[data-k="${editable.dataset.k}"]`)!.attributes['aria-invalid'], 'true');
  const at = Number(editable.dataset.at);
  const dir = at % 9 < 8 ? 1 : -1;
  page.find('.sudoku')!.onkeydown({ target: page.find(`[data-k="cell:${at}"]`), preventDefault() {}, key: dir > 0 ? 'ArrowRight' : 'ArrowLeft' });
  assert.ok(page.find(`[data-k="cell:${at + dir}"]`)!.classList.contains('here'));
  assert.equal(page.find(`[data-k="cell:${at + dir}"]`)!.tabIndex, 0);
  assert.equal(page.find(`[data-k="cell:${at}"]`)!.tabIndex, -1);

  // Chess: board aria-label, destination and last move labels, roving tabindex and pet move status.
  await page.click('games');
  await page.click('game:chess');
  assert.equal(page.find('.board')!.attributes['aria-label'], 'Chess');
  const squares = () => page.findAll('.sq');
  assert.equal(squares().filter((sq) => sq.tabIndex === 0).length, 1);
  assert.equal(squares().filter((sq) => sq.tabIndex === -1).length, 63);
  await page.click('sq:52');
  assert.ok(page.find('[data-k="sq:36"]')!.attributes['aria-label'].includes('can move here'));
  page.find('.board')!.onkeydown({ target: page.find('[data-k="sq:52"]'), key: 'ArrowRight', preventDefault() {} });
  assert.equal(page.find('[data-k="sq:52"]')!.tabIndex, -1);
  assert.equal(page.find('[data-k="sq:53"]')!.tabIndex, 0);
  await page.click('sq:36');
  await page.pass(1000);
  const status = page.find('.game')!.querySelector('[role="status"]')!.textContent;
  assert.match(status, /Pip moved [a-h][1-8] to [a-h][1-8]\./);
  assert.ok(squares().some((sq) => sq.attributes['aria-label'].includes('last move')));

  await page.click('games');
  await page.click('game:checkers');
  assert.equal(page.find('.board')!.attributes['aria-label'], 'Checkers');
});

test('checkers: multi-jump picks the route step by step and a king loop can be deselected', async (t) => {
  const page = await openPage(t, { now: NOW, state: state() });
  await page.click('tab:play');
  await page.click('What to do:games');
  await page.click('game:checkers');
  const games = (await page.part('games')) as typeof import('../src/ui/games.ts');

  // Two double-jumps from c3 (42) to c7 (10): via e5 (28) captures a black king on d4 (35), via a5 (24) captures men only.
  const routeBoard: checkers.Checkers['board'] = Array(64).fill(null);
  routeBoard[42] = 'w';
  routeBoard[35] = 'B';
  routeBoard[19] = 'b';
  routeBoard[33] = 'b';
  routeBoard[17] = 'b';
  games.startCheckers({ board: routeBoard, turn: 'w', quiet: 0 });
  await page.click('tab:play');
  await page.click('sq:42');
  assert.ok(page.find('[data-k="sq:28"]')!.classList.contains('to'));
  assert.ok(page.find('[data-k="sq:24"]')!.classList.contains('to'));
  assert.equal(page.find('[data-k="sq:10"]')!.classList.contains('to'), false);
  await page.click('sq:28');
  assert.ok(page.find('[data-k="sq:10"]')!.classList.contains('to'));
  await page.click('sq:10');
  assert.ok(page.find('[data-k="sq:35"]')!.attributes['aria-label'].includes('empty'), 'captured the black king on d4');
  assert.ok(page.find('[data-k="sq:33"]')!.attributes['aria-label'].includes('Piece, your pet'), 'left the other route intact');

  // 4-jump king loop returning to c3 (42): selecting c3 does not mark itself as .to and clicking again deselects it.
  const loopBoard: checkers.Checkers['board'] = Array(64).fill(null);
  loopBoard[42] = 'W';
  loopBoard[35] = 'b';
  loopBoard[19] = 'b';
  loopBoard[17] = 'b';
  loopBoard[33] = 'b';
  games.startCheckers({ board: loopBoard, turn: 'w', quiet: 0 });
  await page.click('tab:play');
  await page.click('sq:42');
  assert.equal(page.find('[data-k="sq:42"]')!.classList.contains('to'), false);
  assert.equal(page.find('[data-k="sq:42"]')!.attributes['aria-pressed'], 'true');
  await page.click('sq:42');
  assert.equal(page.find('[data-k="sq:42"]')!.attributes['aria-pressed'], undefined);
  for (const sq of ['sq:42', 'sq:28', 'sq:10', 'sq:24', 'sq:42']) await page.click(sq);
  assert.ok(page.text('.game').includes('You win'));
});

test('chess: pawn promotion lets the player choose a knight instead of a queen', async (t) => {
  const page = await openPage(t, { now: NOW, state: state() });
  await page.click('tab:play');
  await page.click('What to do:games');
  await page.click('game:chess');
  const games = (await page.part('games')) as typeof import('../src/ui/games.ts');
  games.startChess(chess.chessFrom('7k/4P3/8/8/8/8/8/4K3 w - -'));
  await page.click('tab:play');
  await page.click('sq:12');
  await page.click('sq:4');
  assert.ok(page.find('[data-k="promote:q"]'));
  assert.ok(page.find('[data-k="promote:n"]'));
  page.find('[data-k="promote:q"]')!.parent!.onkeydown({ key: 'Escape' });
  assert.equal(page.find('[data-k="promote:q"]'), null);
  await page.click('sq:4');
  await page.click('promote:n');
  assert.ok(page.find('[data-k="sq:4"]')!.attributes['aria-label'].startsWith('e8: Knight, yours'));
  assert.equal(page.find('[data-k="promote:n"]'), null);
});
