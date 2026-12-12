import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  copy, fill, isLanguage, isolate, languages, pageLanguage, systemLanguage,
} from '../ui/i18n.mjs';

const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
// Extra plural forms a language may add on top of English's one and other (Arabic has all three).
const extraPlurals = ['driftsTwo', 'driftsFew', 'driftsMany'];

test('pop_OUT speaks the same five languages as the Windows app', () => {
  assert.deepEqual(languages.map((language) => language.code), ['en', 'zh', 'es', 'ar', 'fr']);
  assert.deepEqual(Object.keys(copy).sort(), ['ar', 'en', 'es', 'fr', 'zh']);
});

test('every language has every string, with the same placeholders as English', () => {
  for (const [code, labels] of Object.entries(copy)) {
    for (const key of Object.keys(copy.en)) {
      assert.equal(typeof labels[key], 'string', `${code}.${key}`);
      assert.ok(labels[key].trim(), `${code}.${key}`);
      assert.deepEqual(placeholders(labels[key]), placeholders(copy.en[key]), `${code}.${key}`);
    }
    for (const key of Object.keys(labels).filter((name) => !(name in copy.en))) {
      assert.ok(extraPlurals.includes(key), `${code}.${key} is not an English string`);
      assert.ok(placeholders(labels[key]).every((name) => name === 'count'), `${code}.${key}`);
    }
  }
});

test('new languages are really translated, not copied from English', () => {
  for (const code of ['zh', 'ar', 'fr']) {
    const same = Object.keys(copy.en)
      .filter((key) => copy[code][key] === copy.en[key] && !/^\W*$/.test(copy.en[key].replace(/\{\w+\}/g, '')))
      .filter((key) => !['notifyTitle', 'pause'].includes(key));
    assert.deepEqual(same, [], code);
  }
});

test('every data-copy key in the page has a translation', async () => {
  const html = await readFile(new URL('../ui/index.html', import.meta.url), 'utf8');
  for (const [, key] of html.matchAll(/data-copy="(\w+)"/g)) {
    for (const code of Object.keys(copy)) assert.ok(key in copy[code], `${code}.${key}`);
  }
});

test('the system language picks the first one pop_OUT speaks, or English', () => {
  assert.equal(systemLanguage(['de-DE', 'fr-CA', 'en-US']), 'fr');
  assert.equal(systemLanguage(['zh-TW']), 'zh');
  assert.equal(systemLanguage(['ar_EG.UTF-8']), 'ar');
  assert.equal(systemLanguage(['ES']), 'es');
  assert.equal(systemLanguage(['C', 'pt-BR']), 'en');
  assert.equal(systemLanguage([]), 'en');
  assert.equal(systemLanguage(undefined), 'en');
});

test('Arabic turns the page right to left; the others stay left to right', () => {
  assert.deepEqual(pageLanguage('ar'), { lang: 'ar', dir: 'rtl' });
  assert.deepEqual(pageLanguage('zh'), { lang: 'zh-CN', dir: 'ltr' });
  assert.deepEqual(pageLanguage('fr'), { lang: 'fr', dir: 'ltr' });
  assert.deepEqual(pageLanguage('xx'), { lang: 'en', dir: 'ltr' });
  assert.ok(isLanguage('ar') && !isLanguage('de') && !isLanguage(null));
});

test('fill replaces known placeholders and leaves unknown ones visible', () => {
  assert.equal(fill('{minutes} min · {task}', { minutes: 24, task: 'Write report' }), '24 min · Write report');
  assert.equal(fill('{missing}', {}), '{missing}');
});

test('isolate wraps text in invisible direction marks', () => {
  assert.equal(isolate('Write report'), '\u2068Write report\u2069');
});
