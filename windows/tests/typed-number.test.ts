import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { typedNumber } from '../src/ui/dom.ts';

test('the minutes are understood in the digits of every language of the app', () => {
  for (const text of ['45', ' 45 ', '٤٥', '۴۵', '４５']) assert.equal(typedNumber(text), 45, text);
  assert.equal(typedNumber('٠١٢٣٤٥٦٧٨٩'), 123456789);
  assert.equal(typedNumber('۰۱۲۳۴۵۶۷۸۹'), 123456789);
  for (const text of ['', 'abc', '٤x']) assert.ok(!typedNumber(text), text);
});

test('the field for the minutes reads them that way, here and in the extension', () => {
  for (const file of ['../src/ui/home.ts', '../../extension/src/popup/setup.ts']) {
    const code = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.ok(code.includes('onchange: () => set(typedNumber(input.value))'), file);
  }
});
