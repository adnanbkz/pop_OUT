import assert from 'node:assert/strict';
import test from 'node:test';
import { copy, fill } from '../ui/i18n.mjs';

const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

test('Spanish and English have the same strings and placeholders', () => {
  assert.deepEqual(Object.keys(copy.es).sort(), Object.keys(copy.en).sort());
  for (const key of Object.keys(copy.en)) {
    assert.ok(copy.es[key].trim() && copy.en[key].trim(), key);
    assert.deepEqual(placeholders(copy.es[key]), placeholders(copy.en[key]), key);
  }
});

test('every data-copy key in the page has a translation', async () => {
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../ui/index.html', import.meta.url), 'utf8');
  for (const [, key] of html.matchAll(/data-copy="(\w+)"/g)) {
    assert.ok(key in copy.en && key in copy.es, key);
  }
});

test('fill replaces known placeholders and leaves unknown ones visible', () => {
  assert.equal(fill('{minutes} min · {task}', { minutes: 24, task: 'Write report' }), '24 min · Write report');
  assert.equal(fill('{missing}', {}), '{missing}');
});
