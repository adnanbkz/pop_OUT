// Tauri's settings as each system gets them: tauri.conf.json with tauri.<system>.conf.json on top.
import { readFileSync } from 'node:fs';

export const SYSTEMS = ['windows', 'linux', 'macos'] as const;
export type System = (typeof SYSTEMS)[number];

const read = (name: string) => JSON.parse(readFileSync(new URL(`../src-tauri/${name}`, import.meta.url), 'utf8'));
export const commonSettings = () => read('tauri.conf.json');
export const ownSettings = (system: System) => read(`tauri.${system}.conf.json`);

const isTable = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** As Tauri does it (JSON Merge Patch, RFC 7396): tables are joined, null takes a key away, the rest is replaced whole. */
export function merge(base: unknown, patch: unknown): any {
  if (!isTable(patch)) return patch;
  const out: Record<string, unknown> = isTable(base) ? { ...base } : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete out[key];
    else out[key] = merge(out[key], value);
  }
  return out;
}

export const settingsOf = (system: System) => merge(commonSettings(), ownSettings(system));
