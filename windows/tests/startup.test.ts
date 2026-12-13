import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

test('the main window starts hidden; Rust shows it unless Windows started pop_OUT at sign-in', () => {
  const conf = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'));
  const main = conf.app.windows.find((w: { label: string }) => w.label === 'main');
  assert.equal(main.visible, false);
  const rust = readFileSync(new URL('../src-tauri/src/main.rs', import.meta.url), 'utf8');
  assert.match(rust, /if !platform::is_autostart_launch\(std::env::args\(\)\) \{\s+tray::show_main_window/);
});
