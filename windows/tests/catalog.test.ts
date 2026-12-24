import assert from 'node:assert/strict';
import test from 'node:test';
import { CATALOG, catalogItem, entryLabel } from '../src/shared/catalog.ts';

test('a well-known app or site gets its name, whatever it was saved under', () => {
  assert.equal(entryLabel('code.exe'), 'VS Code');
  assert.equal(entryLabel('Discord.exe'), 'Discord');
  assert.equal(entryLabel('discord'), 'Discord');
  assert.equal(entryLabel('youtube.com'), 'YouTube');
  assert.equal(entryLabel('github.com'), 'GitHub');
  assert.equal(catalogItem('twitter')?.label, 'X / Twitter');
});

test('an unknown one is written so that it can be read', () => {
  assert.equal(entryLabel('my-custom-tool.exe'), 'My-custom-tool');
  assert.equal(entryLabel('my-docs.internal'), 'my-docs.internal');
  assert.equal(catalogItem('my-docs.internal'), null);
  assert.equal(entryLabel(''), '');
});

test('every entry is its own, and no name points at two of them', () => {
  assert.ok(CATALOG.length >= 60);
  const owner = new Map<string, string>();
  for (const { value, label, aliases = [] } of CATALOG) {
    assert.ok(label.trim(), value);
    for (const name of new Set([value, ...aliases].map((n) => n.replace(/\.exe$/, '')))) {
      assert.equal(name, name.trim().toLowerCase(), 'entries are compared in lower case');
      assert.equal(owner.get(name), undefined, `"${name}" is ${owner.get(name)} and ${label}`);
      owner.set(name, label);
    }
  }
});
