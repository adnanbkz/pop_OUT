import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { settingsOf, SYSTEMS } from './tauri-settings.ts';

test('the main window starts hidden; Rust shows it unless pop_OUT was started at sign-in', () => {
  for (const system of SYSTEMS) {
    const main = settingsOf(system).app.windows.find((w: { label: string }) => w.label === 'main');
    assert.equal(main.visible, false, system);
  }
  const rust = readFileSync(new URL('../src-tauri/src/main.rs', import.meta.url), 'utf8');
  assert.match(rust, /if !starts_hidden\(\) \{\s+tray::show_main_window/);
  // Without an icon next to the clock nobody could bring it back.
  assert.match(rust, /fn starts_hidden\(\) -> bool \{\s+platform::is_autostart_launch\(std::env::args\(\)\) && platform::info\(\)\.tray\s+\}/);
});

// On Linux the panel with the icons can come and go while pop_OUT runs, also while it starts.
test('a panel that comes or goes never leaves the window out of reach, nor takes the keyboard', () => {
  const source = (name: string) => readFileSync(new URL(`../src-tauri/src/${name}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const setup = source('main.rs').split('.setup(move |app| {')[1].split('.on_window_event(')[0];
  const [listens, looks] = ['platform::start_system_monitor(', 'let _ = tray::follow_panel(app.handle());'].map((call) => setup.indexOf(call));
  assert.ok(listens > 0 && looks > listens, 'what changed before anybody listened is looked at once more');

  const follow = source('tray.rs').split('pub fn follow_panel')[1].split('\n}\n')[0];
  assert.match(follow, /if !win\.is_visible\(\)[^{]*\{\s+let _ = win\.show\(\);/, 'only a hidden window has to come back');
  assert.doesNotMatch(follow, /show_main_window|set_focus|unminimize/, 'and somebody may be writing in another');
});
