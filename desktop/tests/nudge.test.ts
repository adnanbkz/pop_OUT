import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { DICT, type Lang } from '../src/shared/i18n.ts';

test('the tray answers a nudge in every language', () => {
  for (const lang of Object.keys(DICT) as Lang[]) {
    for (const key of ['takeBack', 'giveMe5', 'itIsWork'] as const) assert.ok(DICT[lang][key].trim(), `${lang}.${key}`);
  }
  // The tray's own words live in Rust, next to its menu.
  const tray = readFileSync(new URL('../src-tauri/src/tray.rs', import.meta.url), 'utf8');
  for (const id of ['dismiss-nudge', 'break5']) assert.ok(tray.includes(`"${id}"`), id);
});

test('screen readers hear the nudge at once, and know the field and the state of the session', () => {
  const read = (name: string) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
  assert.match(read('overlay/overlay.html'), /id="bubble" role="alert"/);
  assert.match(read('ui/app.ts'), /'section\.strip\.warn',\s*\{ role: 'alert'/);
  assert.match(read('ui/app.ts'), /'section\.strip',\s*\{ role: 'status' \}/);
  const home = read('ui/home.ts');
  assert.match(home, /'label\.field\.big\.grow'[\s\S]{0,80}'span\.sr', \{\}, tr\('taskPlaceholder'\)/, 'the task field has a name');
  assert.match(home, /role: 'status'|'aria-live': 'polite'/, 'the state of the session is announced');
});
