// Runs the shared cases on popout.wasm, and checks what core.ts adds to it:
//   node --test crates/popout-wasm/test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { canonical, readCases, runCases } from '../../rules/run-cases.mjs';
import { inZone } from '../../rules/typescript.mjs';
import * as core from './core.ts';

const bytes = readFileSync(new URL('popout.wasm', import.meta.url));

test('before initCore there is a clear error', () => {
  assert.throws(() => core.localDateKey(0), /initCore/);
});

test('every shared case gives the same answer', async () => {
  await core.initCore(bytes);
  const { count, failures } = runCases(() => {
    core.call('forgetLearnedBrowserProfiles', []);
    core.call('resetForNewSession', []);
    return core.call;
  });
  console.log(`${count} checks`);
  assert.deepEqual(failures.slice(0, 5), [], `${failures.length} failures`);
  assert.ok(count > 70_000);
});

test('the file imports nothing', () => {
  const module = new WebAssembly.Module(bytes);
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  assert.deepEqual(WebAssembly.Module.exports(module).map((e) => e.name).sort(), ['answer_at', 'call', 'memory', 'reserve']);
});

test('nothing about who built it is inside', () => {
  const found = /[a-z]:[\\/]\w{3}|users[\\/]|\/home\/|appdata/i.exec(bytes.toString('latin1'));
  assert.equal(found?.[0], undefined);
});

test('the constants are the same as in the library', async () => {
  await core.initCore(bytes);
  const constants = core.call('constants', []);
  for (const [name, value] of Object.entries(constants)) assert.deepEqual(core[name], value, name);
  const written = Object.keys(core).filter((name) => /^[A-Z_]+$/.test(name));
  assert.deepEqual(written.sort(), Object.keys(constants).sort());
});

test('the calendar follows the time zone of the computer, also when it changes', async () => {
  await core.initCore(bytes);
  const { groups } = readCases().find((file) => file.name === 'calendar.json');
  let count = 0;
  for (const group of groups) {
    inZone(group.zone, () => {
      for (const { fn, args, want } of group.calls) {
        assert.equal(canonical(core[fn](...args)), canonical(want), `${group.zone} ${fn} ${args}`);
        count += 1;
      }
    });
  }
  assert.ok(count > 1000);
});

test('focus over midnight on the day the clock changes', async () => {
  await core.initCore(bytes);
  inZone('America/Havana', () => {
    // 14 March 2027: the clock jumps from 00:00 to 01:00, so the day starts at one.
    const midnight = new Date(2027, 2, 14, 0).getTime();
    const preset = core.defaultPresets('en')[0];
    const settings = { presets: [preset], graceSeconds: 30, nudgeRepeatSeconds: 120, idleMinutes: 5, blockMode: 'nudge', tone: 'normal' };
    const code = { processName: 'Code.exe', windowTitle: 'a', isSelf: false, idleSeconds: 0 };
    let s = core.createSession('project', 'a', 25, midnight - 60_000, preset);
    s = core.evaluateTick(s, settings, code, midnight - 60_000).session;
    s = core.evaluateTick(s, settings, code, midnight + 120_000).session;
    assert.deepEqual(s.focusByDay, { '2027-03-13': 60_000, '2027-03-14': 120_000 });
  });
});

test('half an emoji does not break anything', async () => {
  await core.initCore(bytes);
  assert.equal(core.createSession('p', 'party 😀'.slice(0, -1), 25, 0).task, 'party \ufffd');
  assert.equal(core.topDetour({ ['video 😀'.slice(0, -1)]: 3 }), 'video \ufffd');
  assert.equal(core.shortTask('a \\ud83d literal 😀'), 'a \\ud83d literal 😀');
});

test('a damaged moment gets an answer', async () => {
  await core.initCore(bytes);
  for (const at of [1e20, -1e20, 8.64e15, -8.64e15, 1.7e308]) assert.equal(typeof core.localDateKey(at), 'string', String(at));
  assert.deepEqual(core.cleanTasks([{ id: 'a', text: 'A', day: '2026-12-23', status: 'done', doneAt: 1e20 }], 1e20).length, 1);
});

test('what it is given stays as it was', async () => {
  await core.initCore(bytes);
  const task = { id: 'a', text: 'A', day: '2026-12-23', status: 'open', focusedMs: 0, sessions: 0 };
  const tasks = Object.freeze([Object.freeze(task)]);
  assert.equal(core.setTaskDone(tasks, 'a', true, 5)[0].status, 'done');
  assert.equal(task.status, 'open');
});

test('a wrong argument says which one', async () => {
  await core.initCore(bytes);
  assert.throws(() => core.resumeSession(null, 5), /resumeSession: argument 1 is not a session/);
  assert.throws(() => core.call('nope', []), /there is no such function/);
  // And the next call works.
  assert.equal(core.normalizeEntry(' A '), 'a');
});
