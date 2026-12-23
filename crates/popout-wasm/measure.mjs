// How big popout.wasm is and how long a check takes, next to the TypeScript it replaces:
//   node crates/popout-wasm/measure.mjs
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import * as ts from '../../windows/src/shared/engine.ts';
import { defaultPresets } from '../../windows/src/shared/match.ts';
import * as core from './core.ts';

const bytes = readFileSync(new URL('popout.wasm', import.meta.url));
console.log(`size: ${bytes.length} bytes, ${gzipSync(bytes, { level: 9 }).length} compressed`);

let started = performance.now();
await core.initCore(bytes);
console.log(`start: ${(performance.now() - started).toFixed(1)} ms`);

const start = new Date(2026, 11, 23, 10).getTime();
const presets = defaultPresets('en');
const settings = { presets, graceSeconds: 30, nudgeRepeatSeconds: 120, idleMinutes: 5, blockMode: 'nudge' };
const window = (processName, windowTitle) => ({ processName, windowTitle, isSelf: false, idleSeconds: 0 });
const windows = [
  window('Code.exe', 'main.ts - pop_OUT - Visual Studio Code'),
  window('chrome.exe', 'Rust documentation - Stack Overflow - Google Chrome'),
  window('chrome.exe', 'Some video - YouTube - Google Chrome'),
  window('explorer.exe', 'Documents'),
];

/** A session with some history behind it, as in the middle of an afternoon. */
function sessionOf(length) {
  const session = ts.createSession('project', 'Write the report', 120, start, presets[0]);
  session.timeline = Array.from({ length }, (_, i) => [['focused', 'distracted', 'neutral', 'idle'][i % 4], 30_000]);
  session.distractions = { YouTube: 12, Reddit: 4, X: 9 };
  return session;
}

function time(rules, segments, calls) {
  let session = sessionOf(segments);
  let now = start;
  const began = performance.now();
  for (let i = 0; i < calls; i++) {
    now += 4_000;
    // Never reaches the goal, and the bar stays the same length: every check does the same work.
    session = { ...rules.evaluateTick(session, settings, windows[i % windows.length], now).session, focusedMs: 0, timeline: session.timeline };
  }
  return ((performance.now() - began) / calls) * 1000;
}

for (const segments of [10, ts.TIMELINE_LIMIT ?? 200]) {
  for (const rules of [ts, core]) time(rules, segments, 3_000); // the first ones are slower
  const row = [ts, core].map((rules) => Math.min(...[1, 2, 3, 4, 5].map(() => time(rules, segments, 5_000))));
  console.log(`evaluateTick, ${segments} pieces in the bar: TypeScript ${row[0].toFixed(1)} µs, WebAssembly ${row[1].toFixed(1)} µs`);
}

// Where the time goes: the same question without any rule, then only the JavaScript side of it.
const session = sessionOf(200);
const of = (work) => {
  for (let i = 0; i < 2_000; i++) work();
  started = performance.now();
  for (let i = 0; i < 5_000; i++) work();
  return ((performance.now() - started) / 5_000) * 1000;
};
console.log(`JSON of that session in JavaScript, there and back: ${of(() => JSON.parse(JSON.stringify(session))).toFixed(1)} µs`);
console.log(`the smallest rule (normalizeProcess): ${of(() => core.normalizeProcess('Code.exe')).toFixed(1)} µs`);
