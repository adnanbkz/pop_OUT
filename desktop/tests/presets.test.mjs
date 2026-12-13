import assert from 'node:assert/strict';
import test from 'node:test';
import { copy } from '../ui/i18n.mjs';
import {
  cleanPresetName, defaultPresets, maxPresetName, newPreset, presetLabel, renamedTo, withoutPreset,
} from '../ui/presets.mjs';

const { en, es } = copy;

test('built-in presets show their name in the current language until renamed', () => {
  const [work, study, project] = defaultPresets();
  assert.deepEqual([work, study, project].map((preset) => presetLabel(preset, en)), ['Work', 'Study', 'Project']);
  assert.deepEqual([work, study, project].map((preset) => presetLabel(preset, es)), ['Trabajo', 'Estudio', 'Proyecto']);
  assert.equal(presetLabel({ ...work, name: 'Deep work' }, es), 'Deep work');
  // A custom preset that somehow lost its name still shows something.
  assert.equal(presetLabel({ id: 'preset-1', name: '' }, es), 'Perfil');
});

test('every preset starts with empty, separate X11 and Wayland lists', () => {
  const presets = defaultPresets();
  presets[0].apps.wayland.push('foot');
  assert.deepEqual(defaultPresets()[0].apps, { x11: [], wayland: [] });
  assert.notEqual(presets[1].apps, presets[0].apps);
});

test('a new preset gets an unused id and name', () => {
  const presets = defaultPresets();
  const fourth = newPreset(presets, en);
  assert.deepEqual(fourth, { id: 'preset-1', name: 'Preset 4', apps: { x11: [], wayland: [] } });
  presets.push(fourth, { id: 'preset-3', name: 'preset 5', apps: { x11: [], wayland: [] } });
  const next = newPreset(presets, es);
  assert.equal(next.id, 'preset-2');
  assert.equal(next.name, 'Perfil 6');
  assert.equal(newPreset([...presets, next], en).name, 'Preset 7');
});

test('typed names are trimmed, kept on one line and capped', () => {
  assert.equal(cleanPresetName('  Tesis\n doctoral\t '), 'Tesis  doctoral');
  assert.equal(cleanPresetName(42), '');
  assert.equal(cleanPresetName('x'.repeat(100)).length, maxPresetName);
  // The cap counts characters, so an emoji at the edge is kept whole or dropped, never split.
  const emoji = cleanPresetName('a'.repeat(39) + '📚📚');
  assert.equal(Array.from(emoji).length, 40);
  assert.ok(emoji.endsWith('📚'));
});

test('renaming keeps the old name when the new one is empty', () => {
  const custom = { id: 'preset-1', name: 'Thesis', apps: {} };
  assert.equal(renamedTo(custom, '   ', en), 'Thesis');
  assert.equal(renamedTo(custom, ' Chapter 2 ', en), 'Chapter 2');
  const work = defaultPresets()[0];
  assert.equal(renamedTo(work, '', en), '');
  assert.equal(renamedTo(work, 'Client A', en), 'Client A');
  // Typing the translated name back means "the default", so it follows the language again.
  assert.equal(renamedTo({ ...work, name: 'Client A' }, 'Trabajo', es), '');
});

test('the last preset is never removed', () => {
  const presets = defaultPresets();
  assert.deepEqual(withoutPreset(presets, 'study').map((preset) => preset.id), ['work', 'project']);
  const one = [presets[0]];
  assert.equal(withoutPreset(one, 'work'), one);
  assert.equal(withoutPreset(presets, 'missing').length, 3);
});
