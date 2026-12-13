// Settings lists the shortcuts with the keys the browser reports. Firefox on a Mac reports the
// manifest's words, "MacCtrl+Shift+O", so Settings showed a word no keyboard has instead of ⌃⇧O.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shortcutText } from '../src/shared/shortcuts.ts';

const manifest = JSON.parse(readFileSync(new URL('../src/manifest.base.json', import.meta.url), 'utf8'));

test("Firefox's words for the Mac keys are shown as the keys' symbols", () => {
  assert.equal(shortcutText('MacCtrl+Shift+O', true), '⌃⇧O');
  // In the Mac's order (Control, Option, Shift, Command), whatever order the words came in.
  assert.equal(shortcutText('Command+Alt+P', true), '⌥⌘P');
  assert.equal(shortcutText('Shift+MacCtrl+Alt+Command+1', true), '⌃⌥⇧⌘1');
  // In a manifest, Ctrl means Command on a Mac.
  assert.equal(shortcutText('Ctrl+Shift+Comma', true), '⇧⌘Comma');
});

test('on a Mac, Firefox shows the same keys as Chrome for each suggested shortcut', () => {
  const shown = Object.values<any>(manifest.commands).map((c) => shortcutText(c.suggested_key.mac, true));
  assert.deepEqual(shown, ['⌃⇧O', '⌃⇧K', '⌃⇧J'], 'what Chrome shows on a Mac (see the e2e test)');
});

test('what Chrome and Edge report, and every shortcut off a Mac, is shown as it is', () => {
  assert.equal(shortcutText('⌃⇧O', true), '⌃⇧O');
  assert.equal(shortcutText('⌥⇧+', true), '⌥⇧+', 'a key that is itself a plus sign');
  assert.equal(shortcutText('Alt+Shift+O', false), 'Alt+Shift+O');
  assert.equal(shortcutText('Ctrl+Shift+K', false), 'Ctrl+Shift+K', 'Ctrl is Ctrl on Windows and Linux');
  assert.equal(shortcutText('F5', true), 'F5');
});
