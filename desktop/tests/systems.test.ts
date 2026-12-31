// The whole main window on each system: ui/app.ts as it is, a made-up page (systems-page.ts) and a made-up
// system that says what it can do, answers what the app asks and writes down what it is told.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after } from 'node:test';
import { trayLabels } from '../src/shared/bridge.ts';
import { cleanState } from '../src/shared/clean.ts';
import { hotkeyCombo } from '../src/shared/hotkeys.ts';
import { DICT, LANGUAGES, type Key } from '../src/shared/i18n.ts';
import { wordsHere, WINDOWS, type PlatformInfo } from '../src/shared/platform.ts';
import type { ActiveWindow, Sees } from '../src/shared/types.ts';
import { body, happens, words, type Element } from './systems-page.ts';

const LINUX: PlatformInfo = { ...WINDOWS, system: 'linux', networkBlock: false };
const MACOS: PlatformInfo = { ...WINDOWS, system: 'macos', networkBlock: false, sees: 'apps' };
/** GNOME on Wayland at its worst: nothing is known of the apps, and the pet can't come out of the window. */
const WAYLAND: PlatformInfo = {
  ...LINUX, sees: 'nothing', floatingPet: false, tray: false, putAway: false, closeApps: false, goBack: false, hotkeys: false,
};
const NOTHING: PlatformInfo = { ...WAYLAND, idle: false, autostart: false, notices: false, noticeButtons: false };

const win = (processName: string, windowTitle: string, sees: Sees): ActiveWindow => ({
  processName, windowTitle, exePath: '', isSelf: false, idleSeconds: 0, timestamp: 0, sees,
});

const os = {
  info: LINUX, front: win('', '', 'nothing'), asked: [] as Array<[string, any]>,
  /** Says which shortcuts another app has. */
  shortcuts: async (_mode: string): Promise<string[]> => [],
};
const callbacks: Array<(e: unknown) => void> = [];
const listening = new Map<string, number>();
Object.assign(globalThis, {
  __TAURI_INTERNALS__: {
    transformCallback: (cb: (e: unknown) => void) => callbacks.push(cb) - 1,
    invoke: async (command: string, args: any) => {
      if (command === 'plugin:event|listen') return void listening.set(args.event, args.handler);
      os.asked.push([command, args]);
      switch (command) {
        case 'platform_info': return os.info;
        case 'load_state':
          // The desktop answers late: what was asked first is not true any more, and nobody listens yet.
          os.info = WAYLAND;
          return { json: null, recovery: null };
        case 'get_autostart': return true;
        case 'get_active_window': return os.front;
        case 'list_running_apps': return os.info.sees === 'nothing' ? [] : [win('firefox.exe', '', os.info.sees)];
        case 'show_toast': return os.info.notices;
        case 'show_overlay': return 1;
        case 'enforce_window_shield': return true;
        case 'set_hotkeys': return os.shortcuts(args.mode);
        case 'get_shield_status': return { osActive: false, domainsCount: 0, ipsCount: 0, domains: [], ips: [], expiresAtMs: null, staleRecovery: false, isElevated: false };
        default: return null;
      }
    },
  },
  fetch: async (path: string) => {
    const from = { popout: 'crates/popout-wasm/', art: 'pets/atlas/', voices: 'pets/voices/' }[/^\w+/.exec(path)![0]];
    return new Response(readFileSync(new URL(`../../${from}${path.replace('art/', '').replace('voices/', '')}`, import.meta.url)));
  },
});

const settle = async () => {
  for (let i = 0; i < 20; i += 1) await new Promise(setImmediate);
};
const emit = async (event: string, payload: unknown) => {
  callbacks[listening.get(event)!]({ event, id: 0, payload });
  await settle();
};
const asked = (command: string) => os.asked.filter(([name]) => name === command).map(([, args]) => args);
const el = (k: string) => body.querySelector(`[data-k="${k}"]`);
const press = async (k: string) => {
  const target = el(k);
  assert.ok(target, `there is no ${k} to press`);
  (target.onclick as (e: object) => void)({});
  await settle();
};

const { app } = await import('../src/ui/app-state.ts');
const session = await import('../src/ui/session.ts');
const { endSession, startSession } = session;
await import('../src/ui/app.ts');
// The rules and the drawings come from the disk, so the first page takes a moment.
for (let i = 0; i < 400 && !el('tab:home'); i += 1) await new Promise((done) => setTimeout(done, 5));
await settle();

// Its timers would keep the test waiting.
after(() => endSession('stopped'));

const VIEWS = ['home', 'pets', 'profiles', 'diary', 'settings'] as const;

/** The system changes under the app, as Rust tells it. Starts from new settings. */
async function on(info: PlatformInfo, settings: object = {}): Promise<void> {
  if (app.session) await endSession('stopped');
  app.ending = null;
  app.notice = null;
  Object.assign(app.state.settings, { lang: 'en', blockMode: 'nudge', tone: 'normal', desktopPetEnabled: true, shieldCloseApps: false, ...settings });
  Object.assign(os, { info, asked: [] });
  await emit('platform-changed', info);
}

/** What the view says, as one text. */
async function page(view: (typeof VIEWS)[number]): Promise<string> {
  await press(`tab:${view}`);
  return words(body.querySelector('#view')!).join('\n');
}
const text = (key: Key) => DICT.en[key];

test('the app asks what can be done before it draws anything', () => {
  assert.equal(os.asked[0][0], 'platform_info');
  assert.ok(words(body).includes(DICT[app.state.settings.lang].manualTimer), 'the first page already knows, even what changed meanwhile');
});

test('Linux: opening the app does not write again the file that starts it with the computer', () => {
  assert.equal(app.state.settings.launchAtStartup, true, 'the switch says what there is');
  assert.deepEqual(asked('set_autostart'), [], 'the person may have changed that file, and what is broken in it is put right elsewhere');
});

test('Windows: everything is there, in the words and the places of always', async () => {
  await on(WINDOWS, { blockMode: 'strict' });
  const settings = await page('settings');
  for (const key of ['deskPetHint', 'blockStrict', 'blockSafe', 'autostart', 'trayHint', 'setWindows', 'placeAutoHint', 'toneFirm', 'idleLabel'] as const) {
    assert.ok(settings.includes(text(key)), key);
  }
  assert.ok(settings.includes('Ctrl+Alt+Shift'));
  assert.equal((el('winx')!.parent!.children as Element[]).map((b) => b.dataset.k).join(), 'win-,win_,winx');
  assert.equal(body.querySelector('#bar')!.children.at(-1), el('winx')!.parent);
  assert.equal(el('win_')!.title, text('winTray'));
  assert.equal(trayLabels('en', false, [], 'ctrl-alt').pause, 'Pause\tCtrl+Alt+P');
});

test('on the other systems no page speaks of Windows, in any language', async () => {
  for (const info of [LINUX, MACOS, WAYLAND, NOTHING]) {
    for (const { code } of LANGUAGES) {
      await on(info, { lang: code, blockMode: 'strict', desktopPetEnabled: code !== 'es' });
      // "In front of your windows" is another thing.
      for (const view of VIEWS) assert.doesNotMatch(await page(view), /Windows/, `${info.system}.${code}.${view}`);
    }
  }
  // And what is only said now and then. The rest of these belong to the network block, which only Windows has.
  await on(LINUX);
  for (const { code } of LANGUAGES) {
    const left = (Object.keys(DICT.en) as Key[]).filter((key) => /Windows/.test(DICT[code][wordsHere(key)]));
    assert.deepEqual(left.sort(), [
      'addressNotHere', 'blockSafe', 'blockStrictHint', 'sessionRestoredBlock', 'shieldApplying', 'shieldUpdating',
    ], code);
  }
});

test('Linux that sees everything: like Windows, without the network block', async () => {
  await on(LINUX, { blockMode: 'strict', shieldCloseApps: true });
  const settings = await page('settings');
  assert.ok(settings.includes(text('blockShield')) && !settings.includes(text('blockStrict')));
  assert.ok(settings.includes(text('blockShieldHint')) && settings.includes(text('blockClose')), 'here windows are minimized');
  assert.equal(el(`${text('blockLabel')}:shield`)!.attributes['aria-pressed'], 'true', 'the closest to what was chosen');
  assert.equal(app.state.settings.blockMode, 'strict', 'and the choice is still there');
  assert.ok(settings.includes(text('trayHintAny')) && settings.includes('Ctrl+Alt+Shift'));
  assert.equal(trayLabels('en', false, [], 'ctrl-alt').pause, 'Pause (Ctrl+Alt+P)');

  os.front = win('code.exe', 'main.rs - Visual Studio Code', 'titles');
  await startSession({ task: 'Report', presetId: 'project', goalMin: 25 });
  await settle();
  await emit('win-active-changed', win('chrome.exe', 'lofi beats - YouTube - Google Chrome', 'titles'));
  assert.deepEqual(asked('enforce_window_shield').map((a) => a.expectedProcess), ['chrome.exe'], 'put away');
  assert.equal(asked('apply_os_shield').length, 0, 'and nobody is asked for administrator rights');
});

test('the menu of the browser never opens, except to cut and paste', async () => {
  await on(LINUX);
  const pressed = (inside: string) => {
    let stopped = false;
    happens('contextmenu', { target: { closest: (what: string) => (what === inside ? {} : null) }, preventDefault: () => (stopped = true) });
    return stopped;
  };
  assert.ok(pressed('button'), '"Reload" and "Print" are not for an app');
  assert.ok(!pressed('input'), 'here one can paste');
});

test('macOS: the buttons on its side, its key names, and a browser is one app', async () => {
  await on(MACOS);
  assert.equal(body.querySelector('#bar')!.children[0], el('winx')!.parent, 'first in the bar');
  assert.equal((el('winx')!.parent!.children as Element[]).map((b) => b.dataset.k).join(), 'winx,win_,win-');
  assert.equal(hotkeyCombo('ctrl-alt-shift', 'pause'), 'Control+Option+Shift+P');
  assert.ok((await page('settings')).includes('Control+Option'));
  happens('keydown', { key: '4', metaKey: true });
  assert.equal(app.view, 'profiles', 'Cmd+4');
  assert.ok((await page('profiles')).includes(text('seesApps')));

  // Only apps are offered: a website could never be found.
  await press('allow+');
  await settle();
  const dialog = body.children.at(-1) as Element;
  const offers = words(dialog);
  assert.ok(offers.includes('Firefox') && offers.includes('VS Code'), offers.join());
  assert.ok(!offers.includes('GitHub'), 'a website');
  dialog.close();

  os.front = win('code.exe', '', 'apps');
  await startSession({ task: 'Report', presetId: 'project', goalMin: 25 });
  await settle();
  assert.equal(app.session!.status, 'focus');
  await emit('win-active-changed', win('safari.exe', '', 'apps'));
  assert.equal(app.session!.status, 'distracted');
  assert.equal(app.session!.currentTarget, 'Safari');
});

test('macOS: what is blocked is hidden, and the words say so in every language', async () => {
  for (const { code } of LANGUAGES) {
    await on(MACOS, { lang: code, blockMode: 'shield' });
    const settings = await page('settings');
    for (const key of ['blockShieldHint', 'blockClose'] as const) {
      assert.ok(settings.includes(DICT[code][`${key}Mac` as Key]) && !settings.includes(DICT[code][key]), `${code}.${key}`);
    }
  }
});

test('macOS: what is blocked can be closed, but never a browser, and Safari is one', async () => {
  await on(MACOS, { blockMode: 'shield', shieldCloseApps: true });
  const profile = app.state.settings.presets.find((p) => p.id === 'project')!;
  const before = profile.blockedKeywords;
  profile.blockedKeywords = ['safari.exe', 'steam.exe'];
  os.front = win('code.exe', '', 'apps');
  await startSession({ task: 'Report', presetId: 'project', goalMin: 25 });
  await settle();
  for (const name of ['safari.exe', 'steam.exe']) await emit('win-active-changed', win(name, '', 'apps'));
  assert.deepEqual(asked('enforce_window_shield').map((a) => [a.expectedProcess, a.closeApp]), [['safari.exe', false], ['steam.exe', true]]);
  await endSession('stopped');
  profile.blockedKeywords = before;
});

test('a manual timer says so, watches nothing and claims nothing', async () => {
  await on(WAYLAND);
  assert.ok((await page('home')).includes(text('manualTimer')));
  assert.ok((await page('profiles')).includes(text('manualTimer')));
  assert.ok((await page('diary')).includes(text('manualTimer')));
  assert.ok(!(await page('diary')).includes(text('detoursNone')), 'it cannot know');

  const settings = await page('settings');
  for (const key of ['petStays', 'manualTimer', 'idleLabel', 'autostartAny', 'soundLabel', 'languageLabel', 'kindWords'] as const) {
    assert.ok(settings.includes(text(key)), key);
  }
  for (const key of ['deskPet', 'cornerLabel', 'toneLabel', 'graceLabel', 'repeatLabel', 'setBlock', 'blockLabel', 'trayLabel', 'hotkeysTitle'] as const) {
    assert.ok(!settings.includes(text(key)), `a switch that does nothing: ${key}`);
  }
  assert.equal(el('win_')!.title, text('winMinimize'), 'there is no clock to hide next to');

  os.front = win('', '', 'nothing');
  await startSession({ task: 'Report', presetId: 'project', goalMin: 25 });
  await settle();
  assert.equal(app.session!.status, 'focus');
  await emit('win-active-changed', win('steam.exe', 'Steam', 'nothing'));
  assert.equal(app.session!.status, 'focus', 'whatever is in front');
  const during = await page('home');
  assert.ok(during.includes(text('whereManual')) && !during.includes(text('status_focus')));
  for (const command of ['show_toast', 'show_overlay', 'enforce_window_shield']) assert.equal(asked(command).length, 0, command);
  assert.equal(asked('sync_desktop_pet').at(-1).state.visible, false, 'the pet stays in the window');
  assert.ok(asked('update_tray').every((a) => !a.tooltip.includes(text('status_focus'))));

  // The time is up: how it went is not something it can say.
  const session = app.session!;
  app.session = { ...session, done: true };
  const over = await page('home');
  app.session = session;
  assert.ok(over.includes(text('finishYes')) && !over.includes(text('neverAway')));
});

test('a system with nothing at all still has a working window', async () => {
  await on(NOTHING);
  const settings = await page('settings');
  assert.ok(settings.includes(text('petStaysQuiet')) && settings.includes(text('languageLabel')) && settings.includes(text('privacyTitle')));
  for (const key of ['petStays', 'autostartAny', 'idleLabel', 'kindWords', 'toneTry'] as const) assert.ok(!settings.includes(text(key)), key);
});

test('a pet that cannot come out sends notifications, and never opens its own window', async () => {
  const { speak, nudgeInWindow } = await import('../src/ui/bubbles.ts');
  const nudge = { kind: 'distracted', target: 'Steam', task: 'Report', streakNudges: 0, visits: 1, focusedMin: 5 } as const;
  const stays = { ...LINUX, floatingPet: false };
  await on(stays, { tone: 'firm' });
  assert.ok(!(await page('settings')).includes(text('toneFirm')), 'it cannot walk to the middle of the screen');
  await speak(nudge);
  await speak({ kind: 'test', target: 'YouTube', task: 'Report' }, { userAsked: true });
  await speak({ kind: 'motivate' }, { userAsked: true });
  assert.deepEqual(asked('show_toast').map((a) => [a.tag, a.buttons.length]), [['nudge', 3], ['news', 2], ['news', 0]]);
  await speak({ kind: 'back', task: 'Report', leftMin: 5 });
  await speak({ kind: 'back', task: 'Report', leftMin: 5 });
  assert.deepEqual(asked('hide_toast'), [{ tag: 'nudge' }], 'being back takes the nudge away, and says no more');
  assert.equal(asked('show_toast').length, 3);
  assert.equal(asked('show_overlay').length, 0);

  await on({ ...stays, noticeButtons: false });
  await speak(nudge);
  assert.deepEqual(asked('show_toast')[0].buttons, []);

  await on({ ...stays, notices: false });
  await speak(nudge);
  assert.equal(nudgeInWindow()?.allowTarget, 'Steam', 'the window has it');
  assert.equal(asked('show_overlay').length, 0);
});

test('the greeting at sign-in names Windows only there', async () => {
  const { react } = await import('../src/shared/brain.ts');
  await on(WINDOWS);
  assert.match(react({ kind: 'trayHello' }, 'en').text, /Windows/);
  await on(MACOS);
  assert.doesNotMatch(react({ kind: 'trayHello' }, 'en').text, /Windows/);
});

test('a desktop that can have shortcuts only later is asked for them again', async () => {
  await on({ ...LINUX, hotkeys: false }, { hotkeys: 'ctrl-alt' });
  assert.deepEqual(asked('set_hotkeys'), [], 'it cannot yet');
  await emit('platform-changed', LINUX);
  assert.deepEqual(asked('set_hotkeys'), [{ mode: 'ctrl-alt' }]);
  await emit('platform-changed', { ...LINUX, notices: false });
  assert.equal(asked('set_hotkeys').length, 1, 'once is enough');
  await on({ ...LINUX, hotkeys: false }, { hotkeys: 'off' });
  await emit('platform-changed', LINUX);
  assert.deepEqual(asked('set_hotkeys'), [], 'and never if nobody wants them');
});

test('of two changes of the shortcuts the last one counts, however late the system answers the first', async () => {
  await on(LINUX, { hotkeys: 'ctrl-alt' });
  os.asked = [];
  const answers: Array<(refused: string[]) => void> = [];
  os.shortcuts = () => new Promise((answer) => answers.push(answer));
  const first = session.applyHotkeys();
  await settle();
  app.state.settings.hotkeys = 'ctrl-alt-shift';
  const second = session.applyHotkeys();
  await settle();
  assert.deepEqual(asked('set_hotkeys'), [{ mode: 'ctrl-alt' }], 'the system does one at a time');
  answers[0](['pause']);
  await first;
  await settle();
  answers[1]([]);
  await second;
  assert.deepEqual(asked('set_hotkeys').map(({ mode }) => mode), ['ctrl-alt', 'ctrl-alt-shift']);
  assert.deepEqual(session.refusedHotkeys, []);
  os.shortcuts = async () => [];
});

test('cleaning saved desktop state drops expired purse dates and meals', () => {
  const now = new Date(2026, 11, 30, 12).getTime();
  const old = new Date(2026, 9, 1, 12).getTime();
  const recent = new Date(2026, 11, 20, 12).getTime();
  const expired = cleanState(
    {
      purse: {
        coins: 120,
        owned: ['cap'],
        outfits: { pip: { head: 'cap' } },
        today: { day: '2026-10-01', coins: 999 },
        last: { session: old, coins: 40 },
        fed: {
          pip: { full: 100, at: now - 25 * 3_600_000 },
          miso: { full: 100, at: now + 3_600_000 },
          kuma: { full: 50, at: now - 3_600_000 },
        },
      },
    },
    app.state,
    now,
  );
  assert.deepEqual(expired.purse, {
    coins: 120,
    owned: ['cap'],
    outfits: { pip: { head: 'cap' } },
    fed: { kuma: { full: 50, at: now - 3_600_000 } },
  });

  const fresh = cleanState(
    { purse: { coins: 120, today: { day: '2026-12-20', coins: 999 }, last: { session: recent, coins: 40 } } },
    app.state,
    now,
  );
  assert.deepEqual(fresh.purse?.today, { day: '2026-12-20', coins: 240 });
  assert.deepEqual(fresh.purse?.last, { session: recent, coins: 40 });
});
