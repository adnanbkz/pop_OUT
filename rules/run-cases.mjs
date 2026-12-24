// Runs the shared cases against any copy of the rules: whatever answers `call(name, args)`. See README.md for the format. No packages, no network.
import { readdirSync, readFileSync } from 'node:fs';

const folder = new URL('cases/', import.meta.url);

export function readCases() {
  const files = readdirSync(folder).filter((name) => name.endsWith('.json')).sort();
  return files.map((name) => ({ name, ...JSON.parse(readFileSync(new URL(name, folder), 'utf8')) }));
}

/** The same value always gives the same text: names in order, nothing undefined. */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map((v) => canonical(v ?? null)).join(',')}]`;
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  const names = Object.keys(value).filter((name) => value[name] !== undefined).sort();
  return `{${names.map((name) => `${JSON.stringify(name)}:${canonical(value[name])}`).join(',')}}`;
}

/** 32-bit FNV-1a of the canonical text, as 8 hexadecimal digits. */
export function digest(value) {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(canonical(value))) hash = Math.imul(hash ^ byte, 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Does `got` contain everything in `want`? Fields it does not mention can be anything. */
export function has(got, want) {
  if (Array.isArray(want)) return Array.isArray(got) && got.length === want.length && want.every((w, i) => has(got[i], w));
  if (want === null) return got === null || got === undefined;
  if (typeof want !== 'object') return got === want;
  return got !== null && typeof got === 'object' && Object.keys(want).every((name) => has(got[name], want[name]));
}

/** Puts shared values and kept results where the arguments say {"$": "name"}. */
export function fill(value, shared) {
  if (Array.isArray(value)) return value.map((v) => fill(v, shared));
  if (value === null || typeof value !== 'object') return value;
  if (typeof value.$ === 'string') {
    if (!(value.$ in shared)) throw new Error(`nothing is called ${value.$}`);
    return value.with ? { ...fill(shared[value.$], shared), ...fill(value.with, shared) } : fill(shared[value.$], shared);
  }
  return Object.fromEntries(Object.entries(value).map(([name, v]) => [name, fill(v, shared)]));
}

/** What a look at a window gives, in one line. */
export const lineOf = (seen, clean) => [seen.verdict, seen.explicitlyBlocked, seen.target, seen.statsKey, clean].join(' ¦ ');

/**
 * One random session. After every step the whole state goes to `onStep`, to compare its digest.
 * With a `tone` the same steps run with the rules of 0.4.
 */
export function walk(call, file, w, tone, onStep) {
  const settingsOf = (name) => ({ ...fill({ $: name }, file.shared), ...(tone ? { tone } : {}) });
  // The only trace the new rules may leave in a walk through listed windows.
  const plain = ({ detourBlocked: _, ...s }) => s;
  let settings = settingsOf(w.settings);
  let [presetId, goalMin, now] = w.start;
  const start = () => call('createSession', [presetId, w.name, goalMin, now, settings.presets.find((p) => p.id === presetId)]);
  let s = start();
  let win = null;
  let history = [];
  let asleep = false;
  w.steps.forEach((step, i) => {
    const [op, dt, value] = typeof step[0] === 'number' ? ['look', step[0]] : step;
    now += dt;
    let out = null;
    if (op === 'look') {
      const [, at, idleSeconds = 0] = step;
      win = at < 0 ? null : { ...file.shared.windows[at], idleSeconds };
      if (asleep) s = call('skipUnobservedTime', [s, now]);
      asleep = false;
      const { session, ...rest } = call('evaluateTick', [s, settings, win, now]);
      s = session;
      out = rest;
    } else if (op === 'pause') s = call('pauseSession', [s, value, now, settings.idleMinutes]);
    else if (op === 'resume') s = call('resumeSession', [s, now]);
    else if (op === 'allow') s = call('allowTargetInSession', [s, s.currentTarget]);
    else if (op === 'forget') s = call('forgetSessionHistory', [s, settings, now]);
    else if (op === 'settings') settings = settingsOf(value);
    else if (op === 'sleep') {
      s = call('checkpointSession', [s, settings, now]);
      asleep = true;
    } else if (op === 'restart') {
      const { session, bank, discard } = call('restoreSession', [call('sessionForDisk', [s, value]), now, null]);
      s = session ?? s;
      out = { resumed: session !== null, bank: bank && plain(bank), discard };
    } else if (op === 'next') {
      out = history = call('mergeSessionIntoHistory', [history, s, s.done, now]);
      [presetId, goalMin] = value;
      s = start();
    } else throw new Error(`unknown step ${op}`);
    onStep(i, {
      s: plain(s),
      out,
      deadline: call('nextDeadlineMs', [s, settings, win, now]),
      nudge: call('secondsUntilNudge', [s, settings, now]),
      live: call('liveFocusedMs', [s, now, settings.idleMinutes]),
    });
  });
  history = call('mergeSessionIntoHistory', [history, s, s.done, now]);
  return {
    session: plain(s),
    history,
    insights: call('computeInsights', [history, now]),
    recap: call('recapOf', [s.timeline ?? []]),
    top: call('topDetour', [s.distractions]),
    score: call('focusScorePercent', [s]),
  };
}

/**
 * One history from start to end, as the app for the computer lives it: it looks when something in front
 * changes, and when the rules say it is time to look again. All the times it gives are seconds from the start.
 */
export function play(call, shared, { name, start, goalMin, settings: chosen, moments, end }) {
  const settings = { ...shared.settings, ...chosen };
  const [preset] = settings.presets;
  const seconds = (ms) => (ms - start) / 1000;
  const says = [];
  let goal = null;
  let win = null;
  let awaySince = null;
  let now = start;
  let s = call('createSession', [preset.id, name, goalMin, start, preset]);
  const look = () => {
    win = { ...win, idleSeconds: awaySince === null ? 0 : (now - awaySince) / 1000 };
    const out = call('evaluateTick', [s, settings, win, now]);
    s = out.session;
    for (const { kind, soft } of out.events) {
      if (kind === 'distracted') says.push([seconds(now), soft ? 'asks' : 'tells']);
      if (kind === 'done') goal = seconds(now);
    }
  };
  for (const [after, what, minutes] of [...moments, [end, 'end']]) {
    const at = start + after * 1000;
    for (;;) {
      const next = call('nextDeadlineMs', [s, settings, win, now]);
      if (!next || now + next.delayMs >= at) break;
      now += next.delayMs;
      look();
    }
    if (s.done) break;
    now = at;
    if (what === 'break') {
      s = call('pauseSession', [s, minutes, now, settings.idleMinutes]);
      continue;
    }
    if (what !== 'end') {
      awaySince = what === 'nobody' ? now : null;
      win = shared[what] ?? win;
    }
    look();
  }
  const focus = Object.fromEntries(Object.entries(s.focusByDay ?? {}).map(([day, ms]) => [day, ms / 1000]));
  return { says, focus, goal };
}

/** Runs every case. `newCaller()` gives a `call` with an empty memory. Returns {count, failures}. */
export function runCases(newCaller, files = readCases()) {
  let count = 0;
  const failures = [];
  const text = (value) => (JSON.stringify(value) ?? 'nothing').slice(0, 2000);
  const fail = (where, got, want) => failures.push({ where, got: text(got), want: text(want) });
  for (const file of files) {
    for (const group of file.groups ?? []) {
      const call = newCaller();
      call('setZone', [file.zones?.[group.zone] ?? []]);
      const shared = { ...file.shared };
      group.calls.forEach((c, i) => {
        const where = `${file.name} › ${group.name} › ${i + 1} ${c.fn}`;
        count += 1;
        let got;
        try {
          got = call(c.fn, fill(c.args, shared));
        } catch (error) {
          return fail(where, String(error), c.want ?? c.has);
        }
        for (const [name, path] of Object.entries(c.keep ?? {})) shared[name] = path ? got?.[path] : got;
        if ('has' in c && !has(got, fill(c.has, shared))) fail(where, got, c.has);
        if ('digest' in c && digest(got) !== c.digest) fail(where, got, c.digest);
        if ('want' in c && canonical(got) !== canonical(fill(c.want, shared))) fail(where, got, c.want);
      });
    }
    for (const group of file.looks ?? []) {
      // In order and with one memory: an Edge profile learned from one title changes the next ones.
      const call = newCaller();
      const preset = fill(group.preset, file.shared);
      group.rows.forEach(([processName, windowTitle, want], i) => {
        const win = { processName, windowTitle, exePath: '', isSelf: false, idleSeconds: 0, timestamp: 0 };
        count += 1;
        const got = lineOf(call('evaluateActiveWindow', [win, preset, group.tempAllowed]), call('cleanBrowserTitle', [windowTitle]));
        if (got !== want) fail(`${file.name} › ${group.name} › ${i + 1} ${processName} ${windowTitle}`, got, want);
      });
    }
    for (const h of file.histories ?? []) {
      const call = newCaller();
      call('setZone', [file.zones[h.zone]]);
      count += 1;
      const got = play(call, file.shared, h);
      if (canonical(got) !== canonical(h.want)) fail(`${file.name} › ${h.name}`, got, h.want);
    }
    for (const w of file.walks ?? []) {
      // Through listed windows only, the rules of 0.4 must not change anything.
      for (const tone of w.listedOnly ? [null, 'normal', 'firm'] : [null]) {
        const call = newCaller();
        call('setZone', [file.zones[w.zone]]);
        let broken = false;
        const end = walk(call, file, w, tone, (i, seen) => {
          count += 1;
          const want = w.digests.slice(i * 4, i * 4 + 4);
          if (broken || digest(seen).startsWith(want)) return;
          broken = true; // the steps after a wrong one are wrong too
          fail(`${file.name} › ${w.name} › step ${i + 1} ${tone ?? ''}`, seen, want);
        });
        if (!broken && digest(end) !== w.end) fail(`${file.name} › ${w.name} › end ${tone ?? ''}`, end, w.end);
      }
    }
  }
  return { count, failures };
}
