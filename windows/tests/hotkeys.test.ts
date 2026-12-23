import assert from 'node:assert/strict';
import test from 'node:test';
import { trayLabels } from '../src/shared/bridge.ts';
import { cleanHotkeyMode, hotkeyCombo, refusedCombos, withHotkey } from '../src/shared/hotkeys.ts';
import { DICT, type Lang } from '../src/shared/i18n.ts';
import { defaultPersistedState, parseSavedState } from '../src/shared/storage.ts';
import { defaultSettings } from './core.ts';

test('global shortcuts are off until the user picks a combination', () => {
  assert.equal(defaultSettings('en').hotkeys, 'off');
  const defaults = defaultPersistedState();
  const old = { ...defaults, settings: { ...defaults.settings, hotkeys: undefined } };
  assert.equal(parseSavedState(JSON.stringify(old), defaults)?.settings.hotkeys, 'off', 'older files');
  const odd = { ...defaults, settings: { ...defaults.settings, hotkeys: 'win-q' } };
  assert.equal(parseSavedState(JSON.stringify(odd), defaults)?.settings.hotkeys, 'off', 'unknown values');
  assert.equal(cleanHotkeyMode('ctrl-alt'), 'ctrl-alt');
});

test('combinations are named the way Windows shows them', () => {
  assert.equal(hotkeyCombo('off', 'pause'), null);
  assert.equal(hotkeyCombo('ctrl-alt', 'pause'), 'Ctrl+Alt+P');
  assert.equal(hotkeyCombo('ctrl-alt-shift', 'bubble'), 'Ctrl+Alt+Shift+B');
  assert.equal(hotkeyCombo('ctrl-alt-shift', 'start'), 'Ctrl+Alt+Shift+F');
  assert.equal(withHotkey('Pause', null), 'Pause');
  assert.equal(withHotkey('Pause', 'Ctrl+Alt+P'), 'Pause\tCtrl+Alt+P');
  assert.deepEqual(refusedCombos('ctrl-alt', ['dismiss-bubble', 'start:0', 'nonsense']), ['Ctrl+Alt+B', 'Ctrl+Alt+F']);
});

test('the tray shows each shortcut next to its item, only when they are on', () => {
  const off = trayLabels('en', false, ['Start “Report” · 25 min', 'Start “Inbox” · 15 min'], 'off');
  assert.ok(!off.pause.includes('\t'));
  const on = trayLabels('en', false, ['Start “Report” · 25 min', 'Start “Inbox” · 15 min'], 'ctrl-alt-shift');
  assert.ok(on.pause.endsWith('\tCtrl+Alt+Shift+P'));
  assert.ok(on.dismissNudge.endsWith('\tCtrl+Alt+Shift+B'));
  assert.equal(on.recent[0], 'Start “Report” · 25 min\tCtrl+Alt+Shift+F', 'the newest task is the one F starts');
  assert.equal(on.recent[1], 'Start “Inbox” · 15 min');
});

test('the shortcut settings are translated in every language', () => {
  for (const lang of Object.keys(DICT) as Lang[]) {
    for (const key of ['hotkeysTitle', 'hotkeysOff', 'hotkeysOffHint', 'hotkeysOnHint', 'hotkeysTaken'] as const) {
      assert.ok(DICT[lang][key].trim(), `${lang}.${key}`);
    }
    assert.ok(DICT[lang].hotkeysOnHint.includes('{mods}+P'), `${lang} names the keys`);
  }
  assert.notEqual(DICT.es.hotkeysOffHint, DICT.en.hotkeysOffHint);
});
