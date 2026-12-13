import { fill } from './i18n.mjs';

// Each preset keeps its own work-app lists: one for X11 and one for Wayland, because the two
// name the same app differently.
export const maxPresets = 12;
export const maxPresetName = 40;

/** The presets every new install starts with. Their names follow the language until renamed. */
const builtInNames = { work: 'presetWork', study: 'presetStudy', project: 'presetProject' };

export function defaultPresets() {
  return Object.keys(builtInNames).map((id) => ({ id, name: '', apps: { x11: [], wayland: [] } }));
}

/** Trimmed, one line, at most 40 characters. */
export function cleanPresetName(value) {
  if (typeof value !== 'string') return '';
  // Array.from splits by character, so the cut never breaks an emoji in half.
  return Array.from(value.replace(/\p{Cc}+/gu, ' ').trim()).slice(0, maxPresetName).join('').trim();
}

/** What the user named it, or the translated name of a built-in preset. */
export function presetLabel(preset, labels) {
  return preset.name || labels[builtInNames[preset.id]] || labels.preset;
}

/** A new, empty preset with an unused id and a name such as "Preset 4". */
export function newPreset(presets, labels) {
  const ids = new Set(presets.map((preset) => preset.id));
  const names = new Set(presets.map((preset) => presetLabel(preset, labels).toLowerCase()));
  let id = '';
  for (let number = 1; !id || ids.has(id); number += 1) id = 'preset-' + number;
  let name = '';
  for (let number = presets.length + 1; !name || names.has(name.toLowerCase()); number += 1) {
    name = fill(labels.presetNumbered, { number });
  }
  return { id, name, apps: { x11: [], wayland: [] } };
}

/**
 * The name to store after the user types one. An empty name keeps the old one. A built-in
 * preset given back its translated name stores nothing, so it follows the language again.
 */
export function renamedTo(preset, typed, labels) {
  const name = cleanPresetName(typed);
  if (!name) return preset.name;
  return builtInNames[preset.id] && name === labels[builtInNames[preset.id]] ? '' : name;
}

/** The presets without one of them. The last preset can't be removed. */
export function withoutPreset(presets, id) {
  const rest = presets.filter((preset) => preset.id !== id);
  return rest.length ? rest : presets;
}
