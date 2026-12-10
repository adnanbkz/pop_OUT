import assert from 'node:assert/strict';
import test from 'node:test';
import { CATALOG, resolveVisualItem } from '../src/shared/catalog.ts';

test('resolves typical Windows apps and popular websites to branded icons', () => {
  const vscode = resolveVisualItem('code.exe');
  assert.equal(vscode.known, true);
  assert.equal(vscode.label, 'VS Code');
  assert.equal(vscode.color, '#007ACC');

  const yt = resolveVisualItem('youtube', true);
  assert.equal(yt.known, true);
  assert.equal(yt.label, 'YouTube');
  assert.equal(yt.color, '#FF0033');

  const discord = resolveVisualItem('Discord.exe');
  assert.equal(discord.known, true);
  assert.equal(discord.label, 'Discord');

  const gh = resolveVisualItem('github.com', true);
  assert.equal(gh.known, true);
  assert.equal(gh.label, 'GitHub');
});

test('produces clean deterministic fallback visuals for custom apps and sites', () => {
  const customApp = resolveVisualItem('blender.exe', false);
  assert.equal(customApp.known, false);
  assert.equal(customApp.label, 'Blender');
  assert.ok(customApp.color.startsWith('#'));
  assert.ok(customApp.svg.includes('<rect'));

  const customSite = resolveVisualItem('my-docs.internal', true);
  assert.equal(customSite.known, false);
  assert.ok(customSite.svg.includes('<circle'));
});

test('catalog contains valid unique values across code, work, study, and media', () => {
  assert.ok(CATALOG.length >= 30);
  const values = new Set(CATALOG.map((c) => c.value));
  assert.equal(values.size, CATALOG.length);
});
