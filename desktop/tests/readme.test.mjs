import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { copy, languages } from '../ui/i18n.mjs';
import { defaultPresets, presetLabel } from '../ui/presets.mjs';

// The README is the Linux app's promise to its users; these checks keep it in step with the code.
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');

test('the README names the presets a new install starts with', () => {
  for (const preset of defaultPresets()) {
    assert.ok(readme.includes(`**${presetLabel(preset, copy.en)}**`), preset.id);
  }
});

test('the README says Pip is the only pet, and the app ships no other', () => {
  assert.match(readme, /Pip is the only pet/);
  const images = readdirSync(new URL('../ui/', import.meta.url)).filter((name) => /\.(png|svg|webp|gif)$/.test(name));
  assert.deepEqual(images, ['pip-sprites.png'], 'a new pet needs the README updated too');
});

test('the README covers every package the build makes', () => {
  const { bundle } = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'));
  const names = { deb: '.deb', rpm: '.rpm', appimage: 'AppImage' };
  for (const target of bundle.targets) assert.ok(readme.includes(names[target]), target);
});

test('the README names every language the app speaks', () => {
  const names = { en: 'English', zh: 'Simplified Chinese', es: 'Spanish', ar: 'Arabic', fr: 'French' };
  for (const { code } of languages) assert.ok(names[code] && readme.includes(names[code]), code);
});

test('the README says where pop_OUT saves its files', () => {
  const { identifier } = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'));
  assert.ok(readme.includes('`~/.local/share/' + identifier + '`'));
});
