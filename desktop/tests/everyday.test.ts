// Small things that go wrong in a normal week, each with the window as it is: a disk without room, the
// Enter key, a press while the page draws itself again.
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { DICT, t as say } from '../src/shared/i18n.ts';
import { manifestFor } from '../src/shared/pets.ts';
import type { PersistedState, Session, Settings } from '../src/shared/types.ts';
import { createSession } from './core.ts';
import { asked, code, openPage, os, settle, tell, type El } from './page.ts';
import { defaultState } from './state.ts';

const NOW = new Date(2026, 11, 23, 10).getTime();
const MIN = 60_000;
const TASK = 'Report';
const REPORT = { task: TASK, presetId: 'project', goalMin: 25 };

const saved = (settings: Partial<Settings> = {}, more: Partial<PersistedState> = {}): PersistedState => ({
  ...defaultState({ blockMode: 'nudge', motivationIntervalMin: 0, desktopPetEnabled: false, ...settings }),
  historyFormat: 2,
  metMofle: true,
  ...more,
});
/** A session the last run left behind, with `min` minutes. */
const left = (min: number): Session => ({ ...createSession('project', TASK, 25, NOW - min * MIN), focusedMs: min * MIN, status: 'focus', lastTick: NOW });
const open = (t: TestContext, state = saved(), session: Session | null = null, answers = {}) =>
  openPage(t, { now: NOW, state, session, answers });

const going = (page: { app: { session: Session | null } }) => (page.app.session?.done ? null : page.app.session);

const full = () => {
  throw new Error('There is not enough space on the disk. (os error 112)');
};
/** What the file of the session has now: the one that runs, and those that wait for the diary. */
const kept = () => {
  const file = JSON.parse(asked('save_session').at(-1)?.json ?? '{}');
  return { running: file.task, ended: (file.ended ?? []).map((one: { session: Session }) => [one.session.task, one.session.focusedMs]) };
};
/** What was written down in the end. */
const written = () => asked('save_state').length;

// ---------- A disk with no room ----------

test('with no room on the disk a session starts and ends all the same, and the window says what happens', async (t) => {
  const page = await open(t);
  os.answers.save_state = full;
  await page.startSession(REPORT);
  assert.equal(going(page)?.task, TASK, 'it starts');
  assert.ok(page.text('#strips').includes(say('en', 'saveFailed')), page.text('#strips'));

  await page.pass(3 * MIN);
  await page.endSession('stopped');
  await settle();
  assert.equal(page.app.session, null);
  assert.ok(page.text('#view').includes(say('en', 'endStopped')), page.text('#view'));
  assert.equal(page.text('#view').includes(say('en', 'endSaved', { min: '' }).trim()), false, 'nor does it say that they are in the diary');
  assert.deepEqual(kept(), { running: undefined, ended: [[TASK, 3 * MIN]] }, 'its minutes are only in this file, and as over');

  os.answers.save_state = () => null;
  await page.click('ok');
  await page.click('tab:settings');
  await page.click('tab:home');
  const before = written();
  await page.startSession(REPORT);
  assert.ok(written() > before);
  assert.equal(page.text('#strips').includes(say('en', 'saveFailed')), false, 'saved again: nothing to say');
  assert.equal(page.app.state.history[0]?.focusedMs, 3 * MIN, 'the minutes from before are in what was saved');
});

test('a session that is over and not saved outlives the network block and the next session', async (t) => {
  const page = await open(t, saved({ blockMode: 'strict' }));
  await page.startSession(REPORT);
  assert.equal(page.app.shield.osActive, true);
  await page.pass(3 * MIN);
  os.answers.save_state = full;
  await page.endSession('stopped');
  await settle();
  assert.equal(page.app.shield.osActive, false, 'the block went, and that writes the file again');
  assert.deepEqual(kept().ended, [[TASK, 3 * MIN]]);

  await page.startSession({ ...REPORT, task: 'Another' });
  await page.pass(2 * MIN);
  assert.deepEqual(kept(), { running: 'Another', ended: [[TASK, 3 * MIN]] });
  await page.endSession('finished');
  await settle();
  assert.deepEqual(kept().ended, [[TASK, 3 * MIN], ['Another', 2 * MIN]]);

  os.answers.save_state = () => null;
  await page.tell('app-exiting');
  assert.equal(asked('save_session').at(-1).json, null, 'saved at last: the file goes');
});

test('the next start puts them in the diary, once, and none of them runs again', async (t) => {
  const over = (task: string, min: number, ago: number, completed: boolean) =>
    ({ session: { ...left(min), task, startedAt: NOW - ago * MIN, lastTick: NOW - (ago - min) * MIN }, completed });
  const ended = [over('One', 3, 30, false), over('Two', 5, 20, true)];
  const file = (more: object) => ({ load_session: () => JSON.stringify(more) });

  let page = await open(t, saved(), null, file({ ended }));
  assert.equal(page.app.session, null, 'they ended only minutes ago, but they ended');
  assert.deepEqual(page.app.state.history.map((d) => [d.focusedMs, d.sessionsCompleted]), [[8 * MIN, 1]]);
  assert.equal(asked('save_session').at(-1).json, null);
  t.mock.timers.reset();

  page = await open(t, saved(), null, file({ ...left(2), ended }));
  assert.equal(going(page)?.task, TASK, 'and the one that was running goes on');
  assert.equal(page.app.state.history[0].focusedMs, 8 * MIN);
  t.mock.timers.reset();

  page = await open(t, saved({}, { lastBankedSessionStart: NOW - 20 * MIN }), null, file({ ended }));
  assert.equal(page.app.state.history.length, 0, 'the diary had them: only the file was left behind');
  assert.equal(asked('save_session').at(-1).json, null);
  t.mock.timers.reset();

  page = await open(t, saved(), null, file({ ended: [null, 7, {}, { session: { task: 'x' } }] }));
  assert.equal(page.app.state.history.length, 0, 'and a damaged file breaks nothing');
});

test('"Delete my diary" takes those that wait too', async (t) => {
  const page = await open(t);
  await page.startSession(REPORT);
  await page.pass(3 * MIN);
  os.answers.save_state = full;
  await page.endSession('stopped');
  assert.equal(kept().ended.length, 1);
  await page.forgetDiary();
  await settle();
  assert.equal(asked('save_session').at(-1).json, null);
});

test('a pet that could not be saved is not half brought', async (t) => {
  const page = await open(t);
  const { adopt } = await page.part('pets');
  const bobo = { manifest: manifestFor('Bobo'), sheetUrl: 'data:image/png;base64,AA', builtin: false };
  const chosen = page.app.state.settings.petId;
  os.answers.save_state = full;
  assert.equal(await adopt(bobo), false);
  assert.deepEqual([page.app.state.customPets.length, page.app.state.settings.petId], [0, chosen], 'or the next try would bring it twice');
  os.answers.save_state = () => null;
  assert.equal(await adopt(bobo), true);
  assert.deepEqual([page.app.state.customPets.length, page.app.state.settings.petId], [1, bobo.manifest.id]);
});

test('what could not be saved is tried once more when quitting, and nothing is written when there is nothing to save', async (t) => {
  const page = await open(t);
  const calm = written();
  await tell('app-exiting', null);
  await settle();
  assert.equal(written(), calm);

  os.answers.save_state = full;
  await page.startSession(REPORT);
  const tried = written();
  await tell('app-exiting', null);
  await settle();
  assert.equal(written(), tried + 1);
  assert.equal(asked('exit_ready').length > 0, true, 'and it quits all the same');
});

test('with no room on the disk pop_OUT opens, with what the last session left', async (t) => {
  const page = await openPage(t, { now: NOW + 3 * 60 * MIN, state: saved(), session: left(5), answers: { save_state: full } });
  assert.ok(page.find('[data-k="tab:settings"]'), 'the window is drawn');
  assert.equal(page.app.state.history[0]?.focusedMs, 5 * MIN);
  assert.deepEqual(kept(), { running: undefined, ended: [[TASK, 5 * MIN]] }, 'and the minutes stay in their file');
});

test('a notice about the data of the person is not covered by the one of the disk', async (t) => {
  const state = saved();
  const page = await open(t, state, null, { load_state: () => ({ json: JSON.stringify(state), recovery: 'restored' }), save_state: full });
  await page.startSession(REPORT);
  assert.ok(page.text('#strips').includes(say('en', 'stateRestored')));
});

test('that it could not save is said in every language', () => {
  const texts = Object.values(DICT).map((d) => d.saveFailed);
  assert.equal(new Set(texts).size, texts.length);
});

// ---------- Notices ----------

test('"your session goes on" is about that session, and not about the next one', async (t) => {
  const page = await open(t, saved(), left(2));
  assert.ok(page.text('#strips').includes(say('en', 'sessionRestored')));
  await page.endSession('stopped');
  await page.startSession({ ...REPORT, task: 'Another' });
  assert.equal(page.text('#strips'), '', 'this one is new');
});

test('"your work is in another tab" goes with its session', async (t) => {
  const page = await open(t);
  await page.startSession(REPORT);
  page.app.notice = { key: 'backSameWindow' };
  await page.click('tab:settings');
  assert.ok(page.text('#strips').includes(say('en', 'backSameWindow')));
  await page.endSession('stopped');
  await page.click('tab:diary');
  assert.equal(page.text('#strips'), '');
  await page.startSession({ ...REPORT, task: 'Another' });
  assert.equal(page.text('#strips'), '');
});

// ---------- Ten minutes more ----------

test('ten minutes more are an extra, not the length the person likes', async (t) => {
  const page = await open(t);
  await page.startSession({ ...REPORT, goalMin: 2 });
  await page.pass(3 * MIN);
  assert.equal(page.app.session?.done, true);
  await page.click('almost');
  assert.equal(going(page)?.goalMin, 10);
  assert.equal(page.app.state.lastGoalMin, 2);
  assert.equal(page.app.state.recentTasks?.[0].goalMin, 2, 'and the menu by the clock offers the usual one');

  await page.pass(2 * MIN);
  await page.endSession('stopped');
  await page.click('short');
  assert.equal(going(page)?.goalMin, 10);
  assert.equal(page.app.state.lastGoalMin, 2);
  await page.pass(2 * MIN);
  await page.endSession('stopped');
  assert.deepEqual(page.app.state.tasks?.map((task) => [task.text, task.goalMin]), [[TASK, 2]], 'nor does the list of the day');
});

test('while Windows is asked about the network block there is no button that would start nothing', async (t) => {
  const page = await open(t, saved({ blockMode: 'strict' }));
  await page.startSession({ ...REPORT, goalMin: 2 });
  let answer = () => {};
  os.answers.clear_os_shield = () => new Promise((done) => (answer = () => done({ ok: true, cancelled: false, message: '', status: { ...page.app.shield, osActive: false } })));
  assert.equal(page.app.shield.osActive, true);
  await page.pass(3 * MIN);
  assert.equal(page.app.session?.done, true);
  assert.equal(page.find('[data-k="almost"]')?.disabled, true, 'Windows has not answered yet');
  await page.tell('tray-command', 'start:0');
  assert.equal(page.app.session?.done, true, 'nor does the menu by the clock throw the question away');
  answer();
  await settle();
  assert.notEqual(page.find('[data-k="almost"]')?.disabled, true);
  await page.click('almost');
  assert.equal(going(page)?.goalMin, 10);
});

// ---------- What is added and taken off ----------

const lastDialog = (page: { findAll(selector: string): El[] }) => page.findAll('dialog').at(-1) as El;

test('Enter adds what is written, and never takes it off', async (t) => {
  const page = await open(t);
  await page.click('tab:profiles');
  await page.click('block+');
  const box = lastDialog(page);
  const input = box.querySelector('input') as El;
  const blocked = () => JSON.stringify(page.app.state.settings.presets).toLowerCase();
  const write = async (text: string, times = 1) => {
    input.value = text;
    input.oninput();
    for (let i = 0; i < times; i += 1) input.onkeydown({ key: 'Enter', preventDefault() {} });
    await settle();
  };
  const before = blocked();
  for (const known of ['youtube', 'reddit', 'netflix', 'discord', 'instagram']) await write(known);
  assert.equal(blocked(), before, 'they were on the list, and there they stay');
  await write('pinterest', 2);
  assert.ok(blocked().includes('pinterest'), 'added with the first Enter, and the second changes nothing');
  await write('pinteres');
});

test('and Enter with nothing written picks nothing', async (t) => {
  const page = await open(t, saved(), null, { list_running_apps: () => [{ processName: 'code.exe', windowTitle: 'main.rs', exePath: '' }] });
  await page.click('tab:profiles');
  await page.click('block+');
  const input = lastDialog(page).querySelector('input') as El;
  const enter = async () => {
    input.onkeydown({ key: 'Enter', preventDefault() {} });
    await settle();
  };
  const works = () => JSON.stringify({ ...page.app.state.settings.presets[0], blockedIps: [] });
  const before = works();
  assert.ok(before.toLowerCase().includes('code'));
  await enter();
  assert.equal(works(), before, 'the first of the list is the app that is open');
  input.value = '8.8.8.8';
  input.oninput();
  await enter();
  assert.deepEqual(page.app.state.settings.presets[0].blockedIps, ['8.8.8.8']);
  assert.equal(input.value, '');
  await enter();
  assert.equal(works(), before, 'an address leaves the field empty');
});

test('an address the rules refuse today is not shown as if it were blocked', async (t) => {
  const state = saved();
  // 0.3.0 took it: it only looked at where the range begins.
  state.settings.presets[0].blockedIps = ['192.0.0.0/8', '8.8.8.8'];
  const page = await open(t, state);
  await page.click('tab:profiles');
  const told = page.findAll('p').filter((p) => p.textContent.includes(say('en', 'ipErrProtected')));
  assert.equal(told.length, 1);
  assert.ok(told[0].textContent.includes('192.0.0.0/8'));
  assert.equal(page.text('#view').split(say('en', 'ipErrTooBroad')).length, 1);
});

test('with the last pet of one\'s own gone, the shelf shows the others', async (t) => {
  const page = await open(t);
  await page.click('tab:pets');
  page.app.state.customPets = [{ manifest: manifestFor('Bobo'), sheetUrl: 'data:image/png;base64,AA', builtin: false }];
  await page.click('tab:home');
  await page.click('tab:pets');
  const all = page.findAll('li').length;
  const chip = page.findAll('button').find((b) => b.textContent === say('en', 'petsMine')) as El;
  chip.onclick({});
  await settle();
  assert.equal(page.findAll('li').length, 1);
  (page.findAll('button').find((b) => b.textContent.includes('Bobo')) as El).onclick({});
  await settle();
  await page.click('remove');
  const yes = lastDialog(page).querySelectorAll('button').find((b) => b.textContent === say('en', 'petRemoveYes')) as El;
  yes.onclick({});
  await settle();
  assert.equal(page.app.state.customPets.length, 0);
  assert.equal(page.findAll('li').length, all - 1);
});

// ---------- A press while the window comes to the front ----------

test('a button stays where it is from the press until the click', async (t) => {
  const page = await open(t);
  await page.startSession(REPORT);
  for (const small of [false, true]) {
    if (small) await page.click('win-');
    const button = page.find('[data-k="pause"]');
    assert.ok(button, `small: ${small}`);
    // Coming from another app: Windows says so while the button of the mouse is still down.
    await page.happens('pointerdown', 'pause');
    await page.tell('win-active-changed', { ...code, processName: 'pop-out-windows.exe', isSelf: true });
    page.app.notice = { key: 'todayFull' };
    await page.tell('win-active-changed', code);
    assert.equal(page.find('[data-k="pause"]'), button, `small: ${small}`);
    await page.happens('pointerup', 'pause');
    t.mock.timers.tick(1);
    await settle();
    if (!small) assert.ok(page.text('#strips').includes(say('en', 'todayFull')), 'and then it is drawn');
    page.app.notice = null;
  }
});

test('with a finger the click comes a moment after it goes up, and the button is still there', async (t) => {
  const page = await open(t);
  await page.startSession(REPORT);
  const button = page.find('[data-k="pause"]');
  const change = async () => {
    page.app.notice = { key: 'todayFull' };
    await page.tell('win-active-changed', { ...code, isSelf: true });
  };
  const drawn = () => page.text('#strips').includes(say('en', 'todayFull'));
  await page.happens('pointerdown', 'pause', { pointerType: 'touch' });
  await change();
  await page.happens('pointerup', 'pause', { pointerType: 'touch' });
  t.mock.timers.tick(5);
  await settle();
  assert.equal(page.find('[data-k="pause"]'), button);
  await page.happens('click', 'pause', { detail: 1 });
  t.mock.timers.tick(1);
  await settle();
  assert.ok(drawn(), 'and then it is drawn');

  // Moved away before going up: no click ever comes.
  page.app.notice = null;
  await page.happens('pointerdown', 'pause', { pointerType: 'touch' });
  await change();
  await page.happens('pointerup', 'pause', { pointerType: 'touch' });
  t.mock.timers.tick(200);
  await settle();
  assert.ok(drawn());

  // A second finger, on nothing.
  page.app.notice = null;
  await page.happens('pointerdown', 'pause', { pointerType: 'touch' });
  await change();
  await page.happens('pointerdown', null, { pointerType: 'touch' });
  t.mock.timers.tick(1);
  await settle();
  assert.ok(drawn(), 'what waited is not forgotten');
});

test('nor does the clock, once a second, take the button from under the mouse', async (t) => {
  const page = await open(t);
  await page.startSession(REPORT);
  await page.tell('win-active-changed', { ...code, processName: 'chrome.exe', windowTitle: 'YouTube - Google Chrome' });
  await page.pass(2000);
  const button = page.find('[data-k="allow"]');
  assert.ok(button);
  await page.happens('pointerdown', 'allow');
  await page.tell('win-active-changed', code);
  await page.pass(2000);
  assert.equal(page.find('[data-k="allow"]'), button);
  await page.happens('pointerup', 'allow');
  await page.pass(1000);
  assert.equal(page.find('[data-k="allow"]'), null, 'and then it goes');
});

test('"Go on" never pauses: the break may end while it is pressed', async (t) => {
  const page = await open(t);
  await page.startSession(REPORT);
  for (const small of [false, true]) {
    if (small) await page.click('win-');
    page.takeBreak(1);
    await settle();
    await page.happens('pointerdown', 'pause');
    await page.pass(2 * MIN);
    assert.notEqual(page.app.session?.status, 'paused', 'it ended by itself');
    await page.click('pause');
    assert.notEqual(page.app.session?.status, 'paused', `small: ${small}`);
    await page.happens('pointerup', 'pause');
    await page.pass(1000);
    await page.click('pause');
    assert.equal(page.app.session?.status, 'paused', 'drawn again, it says Pause and it pauses');
    await page.click('pause');
  }
});

test('the switch of "start with the computer" says what the system says when somebody looks at it', async (t) => {
  let on = true;
  const page = await open(t, saved(), null, { get_autostart: () => on });
  const says = () => page.app.state.settings.launchAtStartup;
  await page.click('tab:settings');
  assert.equal(says(), true);
  on = false;
  await page.happens('focus', null);
  assert.equal(says(), false, 'switched off in Task Manager, and back here');
  await page.click('tab:home');
  on = true;
  await page.click('tab:settings');
  assert.equal(says(), true);
});

test('a press that ends out of the window does not leave the page still', async (t) => {
  for (const [type, detail] of [['pointercancel', {}], ['blur', {}], ['pointermove', { buttons: 0 }]] as const) {
    const page = await open(t);
    await page.startSession(REPORT);
    await page.happens('pointerdown', 'pause');
    page.app.notice = { key: 'todayFull' };
    await page.tell('win-active-changed', { ...code, isSelf: true });
    await page.happens('pointermove', 'pause', { buttons: 1 });
    t.mock.timers.tick(1);
    await settle();
    assert.equal(page.text('#strips').includes(say('en', 'todayFull')), false, `${type}: it is still pressed`);
    await page.happens(type, 'pause', detail);
    t.mock.timers.tick(1);
    await settle();
    assert.ok(page.text('#strips').includes(say('en', 'todayFull')), type);
    t.mock.timers.reset();
  }
});
