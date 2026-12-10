import assert from 'node:assert/strict';
import test from 'node:test';
import { CATALOG, resolveVisualItem, scopeSvgIds } from '../src/shared/catalog.ts';

test('resolves typical Windows apps and popular websites to authentic brand icons', () => {
  const vscode = resolveVisualItem('code.exe');
  assert.equal(vscode.known, true);
  assert.equal(vscode.label, 'VS Code');
  assert.equal(vscode.color, '#007ACC');
  assert.ok(vscode.viewBox.length > 0);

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

  const blender = resolveVisualItem('blender.exe');
  assert.equal(blender.known, true);
  assert.equal(blender.label, 'Blender');

  const ig = resolveVisualItem('instagram', true);
  assert.equal(ig.known, true);
  assert.equal(ig.label, 'Instagram');
  assert.ok(ig.svg.includes('radialGradient'));
});

test('produces clean deterministic fallback visuals for custom apps and sites', () => {
  const customApp = resolveVisualItem('my-custom-tool.exe', false);
  assert.equal(customApp.known, false);
  assert.equal(customApp.label, 'My-custom-tool');
  assert.ok(customApp.color.startsWith('#'));
  assert.ok(customApp.svg.includes('<rect'));

  const customSite = resolveVisualItem('my-docs.internal', true);
  assert.equal(customSite.known, false);
  assert.ok(customSite.svg.includes('<circle'));
});

test('scopes internal SVG gradient and clipPath IDs uniquely per instance', () => {
  const sample = '<defs><linearGradient id="g1"></linearGradient></defs><path fill="url(#g1)"/><use href="#g1"/>';
  const a = scopeSvgIds(sample, '1');
  const b = scopeSvgIds(sample, '2');
  assert.ok(a.includes('id="g1_1"'));
  assert.ok(a.includes('url(#g1_1)'));
  assert.ok(a.includes('href="#g1_1"'));
  assert.notEqual(a, b);
});

test('catalog contains 60+ authentic unique entries with valid viewBoxes', () => {
  assert.ok(CATALOG.length >= 60);
  const values = new Set(CATALOG.map((c) => c.value));
  assert.equal(values.size, CATALOG.length);
  for (const item of CATALOG) {
    assert.ok(/^\d+\s+\d+\s+\d+\s+\d+$/.test(item.viewBox), `Invalid viewBox for ${item.value}: ${item.viewBox}`);
    assert.ok(item.svg.length > 20, `Empty SVG for ${item.value}`);
  }
});
