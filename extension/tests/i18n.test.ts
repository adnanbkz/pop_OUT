// EXT-13: the Spanish UI must not show English preset names or English error text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from './helpers/load-source.ts';

const { presetLabel, tf } = await loadSource<typeof import('../src/shared/i18n.ts')>('src/shared/i18n.ts');
const { DEFAULT_PRESETS } = await loadSource<typeof import('../src/shared/storage.ts')>('src/shared/storage.ts');

test('the built-in presets are shown in the current language', () => {
  assert.deepEqual(
    DEFAULT_PRESETS.map((p) => presetLabel(p, 'es')),
    ['Trabajo', 'Estudio', 'Proyecto'],
  );
  assert.deepEqual(
    DEFAULT_PRESETS.map((p) => presetLabel(p, 'en')),
    ['Work', 'Study', 'Project'],
  );
});

test('a default name saved in Spanish switches back to English too', () => {
  assert.equal(presetLabel({ id: 'work', name: 'Trabajo' }, 'en'), 'Work');
});

test('a preset the user renamed keeps its own name', () => {
  assert.equal(presetLabel({ id: 'work', name: 'Client X' }, 'es'), 'Client X');
  assert.equal(presetLabel({ id: 'mine-1', name: 'Work' }, 'es'), 'Work', 'only the built-in ids are translated');
});

test('tf fills placeholders and leaves unknown ones visible', () => {
  assert.equal(tf('en', 'brokenPatterns', { list: 'a, b' }).includes('a, b'), true);
  assert.match(tf('es', 'badSheetSize', { w: 10, h: 20 }), /10×20.*\{wantW\}/);
});
