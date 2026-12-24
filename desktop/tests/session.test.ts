// The running session as the app moves it: ui/session.ts and ui/bubbles.ts with the shared rules, and a
// made-up Windows that answers what the app asks and writes down what it is told.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { type TestContext } from 'node:test';
import type { Pet } from '../../pets/player.ts';
import type { ActiveWindow, OverlayPayload, Settings } from '../src/shared/types.ts';
import { resetForNewSession } from './core.ts';
import { defaultState } from './state.ts';
import './voices.ts';

const MINUTE = 60_000;
const START = new Date(2026, 11, 23, 10).getTime();
const mofle: Pet = { id: 'mofle', name: 'Mofle', builtin: true, sheet: { url: '', columns: 1, rows: 1, pixelated: true }, clips: {} };

const win = (processName: string, windowTitle: string): ActiveWindow => ({ processName, windowTitle, exePath: '', isSelf: false, idleSeconds: 0, timestamp: 0 });
const code = win('Code.exe', 'main.rs - Visual Studio Code');
const github = win('chrome.exe', 'pop_OUT · GitHub - Google Chrome');
const youtube = win('chrome.exe', 'lofi beats - YouTube - Google Chrome');
const paint = win('paint.exe', 'Untitled - Paint');

/** What Windows shows and what it was asked, by command. */
const os = { front: code, asked: [] as Array<[string, any]>, toasts: true, busy: false };
let shown = 0;
Object.assign(globalThis, {
  window: globalThis,
  matchMedia: () => ({ matches: false }),
  __TAURI_INTERNALS__: {
    invoke: async (command: string, args: unknown) => {
      os.asked.push([command, args]);
      if (command === 'get_active_window') return os.front;
      if (command === 'show_overlay') return (shown += 1);
      if (command === 'show_toast') return os.toasts;
      if (command === 'is_user_busy') return os.busy;
      return null;
    },
  },
});
const { app } = await import('../src/ui/app-state.ts');
const { act, actFromToast, check, endSession, startSession, togglePause, userReturned } = await import('../src/ui/session.ts');

const asked = (command: string) => os.asked.filter(([name]) => name === command).map(([, args]) => args);
const bubbles = (kind: string) => asked('show_overlay').map((a) => a.payload as OverlayPayload).filter((b) => b.kind === kind);

/** A session that has just started, working. `pass` lets time go by, with every timer on its way. */
async function working(t: TestContext, settings: Partial<Settings> = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START });
  Object.assign(os, { front: code, asked: [], toasts: true, busy: false });
  resetForNewSession();
  app.state = defaultState({ blockMode: 'nudge', motivationIntervalMin: 0, ...settings });
  app.pets = [mofle];
  app.session = null;
  app.latestWindow = null;
  const settle = async () => {
    for (let i = 0; i < 5; i += 1) await new Promise(setImmediate);
  };
  const pass = async (ms: number) => {
    // In short steps: a timer that plans the next one must find the time it was set for.
    for (let left = ms; left > 0; left -= 1000) {
      t.mock.timers.tick(Math.min(left, 1000));
      await settle();
    }
  };
  const goTo = async (next: ActiveWindow) => {
    os.front = next;
    app.latestWindow = next;
    await check(true);
    await settle();
  };
  await startSession({ task: 'Report', presetId: 'project', goalMin: 600 });
  await settle();
  assert.equal(app.session!.status, 'focus');
  t.after(async () => {
    await endSession('stopped');
    await settle();
  });
  return { pass, goTo, settle };
}

test('a forgotten pause is asked about once, after 15 minutes, and nothing runs after that', async (t) => {
  const { pass, settle } = await working(t);
  togglePause();
  await pass(15 * MINUTE - 2000);
  assert.equal(bubbles('pause').length, 0);
  await pass(4000);
  const [question, ...more] = bubbles('pause');
  assert.ok(question.text.length > 5);
  assert.doesNotMatch(question.text, /[{}]/);
  assert.equal(question.autoHide, 0, 'it waits for an answer');
  assert.equal(more.length, 0);

  os.asked = [];
  await pass(120 * MINUTE);
  assert.deepEqual(os.asked, [], 'two more hours of pause: Windows is not asked or told anything');

  act('resume');
  await settle();
  assert.equal(app.session!.status, 'focus');
  assert.ok(asked('dismiss_overlay_bubble').some((a) => a.showId === shown), 'the question goes when the pause ends');
});

test('during a presentation the question about the pause waits, and then says how long it has been', async (t) => {
  const { pass, goTo } = await working(t);
  togglePause();
  os.busy = true;
  await pass(20 * 60_000);
  await goTo(paint);
  assert.equal(bubbles('pause').length, 0, 'nothing over the slides');
  os.busy = false;
  await goTo(code);
  const [question, ...more] = bubbles('pause');
  assert.equal(more.length, 0);
  assert.match(question!.text, /20/);
});

test('a question that waited is dropped if the pause ended meanwhile', async (t) => {
  const { pass, goTo } = await working(t);
  togglePause();
  os.busy = true;
  await pass(16 * 60_000);
  togglePause();
  os.busy = false;
  await goTo(code);
  assert.equal(bubbles('pause').length, 0);
});

test('nobody at the computer when the pause is due: the question waits for them, with no timer', async (t) => {
  const { pass, settle } = await working(t);
  togglePause();
  os.front = { ...code, idleSeconds: 14 * 60 };
  os.asked = [];
  await pass(16 * MINUTE);
  assert.equal(bubbles('pause').length, 0);
  assert.deepEqual(asked('watch_user_return'), [{ enabled: true }]);
  const looks = asked('get_active_window').length;
  await pass(60 * MINUTE);
  assert.equal(asked('get_active_window').length, looks, 'nobody looks while they are away');

  os.front = code;
  userReturned();
  await settle();
  assert.equal(bubbles('pause').length, 1);
  assert.deepEqual(asked('watch_user_return').at(-1), { enabled: false });
  userReturned();
  await settle();
  assert.equal(bubbles('pause').length, 1, 'once per pause');
});

test('with the pet hidden the question is a Windows notification, and its buttons work', async (t) => {
  const { pass, settle } = await working(t, { desktopPetEnabled: false });
  togglePause();
  await pass(16 * MINUTE);
  const [toast] = asked('show_toast');
  assert.deepEqual(toast.buttons.map((b: { id: string }) => b.id), ['resume', 'stop']);
  assert.equal(bubbles('pause').length, 0, 'the hidden pet stays hidden');
  actFromToast('resume');
  await settle();
  assert.equal(app.session!.status, 'focus');
  assert.deepEqual(asked('hide_toast').at(-1), { tag: 'news' });
});

test('the soft tone stops after two nudges, the others after three', async (t) => {
  for (const [tone, nudges] of [['soft', 2], ['normal', 3], ['firm', 3]] as const) {
    await t.test(tone, async (t) => {
      const { pass, goTo } = await working(t, { tone, idleMinutes: 60 });
      await goTo(youtube);
      await pass(20 * MINUTE);
      assert.equal(bubbles('nudge').length + bubbles('ask').length, nudges);
    });
  }
});

test('a program on no list is a detour, unless the profile says that they count', async (t) => {
  const { goTo } = await working(t);
  await goTo(paint);
  assert.equal(app.session!.status, 'distracted');
  const { settings } = app.state;
  settings.presets = settings.presets.map((p) => ({ ...p, allowUnknownApps: true }));
  await goTo(paint);
  assert.equal(app.session!.status, 'focus');
  await goTo(win('Discord.exe', '#general - Discord'));
  assert.equal(app.session!.status, 'distracted', 'what was put on the other list still is');
});

test('going from one work window to another is not worth a write', async (t) => {
  const { goTo, pass } = await working(t);
  await goTo(youtube);
  await goTo(code);
  os.asked = [];
  for (const next of [github, code, github, code]) {
    await pass(2000);
    await goTo(next);
  }
  assert.equal(asked('save_session').length, 0);
  await goTo(youtube);
  assert.equal(asked('save_session').length, 1, 'a detour is');
});

test('the start-up notice counts the minutes the stats got, not the whole session', () => {
  const app = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');
  const boot = app.slice(app.indexOf('if (left.bank) {'), app.indexOf("'sessionBanked'"));
  assert.match(boot, /focusForHistoryMs\(left\.bank\)/);
  assert.doesNotMatch(boot, /left\.bank\.focusedMs/);
});
