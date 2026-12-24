// The rules, called by name: popout.wasm, the same file the apps use.
import { readFileSync } from 'node:fs';
import { call, initCore } from '../crates/popout-wasm/core.ts';
import { clockChanges } from './zones.mjs';

await initCore(readFileSync(new URL('../crates/popout-wasm/popout.wasm', import.meta.url)));

const FROM = Date.parse('2023-10-01T00:00:00Z');
const TO = Date.parse('2028-01-15T00:00:00Z');
const tables = new Map();

/** Asks the library, in the time zone the computer has now (see inZone). */
export function callLibrary(name, args) {
  const zone = process.env.TZ ?? 'UTC';
  if (!tables.has(zone)) tables.set(zone, clockChanges(zone, FROM, TO));
  call('setZone', [tables.get(zone)]);
  return call(name, args);
}
