// What the smoke tests share. Each one starts the real, packaged program on a computer made for it
// (GitHub's), uses it as a person would, and looks at what can be seen from outside: its windows, its
// files, its connections. pop_OUT does not know it is being tested: there is no switch for it.
//
// They say what they do as they go. A step that fails is told with the reason, a picture and what was
// going on, and the next ones run all the same: each run on GitHub is slow, and has to tell all it can.
// They stop whatever they started, and always leave their log and pictures in $SMOKE_OUT (./smoke-out).
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import {
  appendFileSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, statSync, writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const OUT = resolve(process.env.SMOKE_OUT ?? 'smoke-out');
export const APP_ID = 'io.github.adnanbkz.popout';

export type Env = Record<string, string | undefined>;

// ---------- Saying, waiting, checking ----------

let test = 'smoke';

export function say(text: string): void {
  console.log(text);
  appendFileSync(join(OUT, `${test}.log`), `${text}\n`);
}

export function check(what: string, ok: unknown): void {
  if (!ok) throw new Error(what);
  say(`  ok: ${what}`);
}

export const sleep = (seconds: number) => new Promise<void>((done) => setTimeout(done, seconds * 1000));

/** Asks again and again until there is an answer. Fails, saying what was missing, if none comes. */
export async function until<T>(what: string, look: () => T | null | undefined | false, seconds = 10): Promise<T> {
  const start = Date.now();
  for (;;) {
    const found = look();
    if (found) {
      say(`  ok: ${what} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
      return found;
    }
    if (Date.now() - start > seconds * 1000) throw new Error(`Not after ${seconds} s: ${what}`);
    await sleep(0.15);
  }
}

/** The steps that failed, by their names. */
const failures: string[] = [];
let doing = '';
/** The time is over: whatever fails from here on fails because everything is being closed. */
let isOver = false;
let lookBack = () => {};
/** Thrown when there is no point in going on. What went wrong has been told by then. */
class Enough extends Error {}

/**
 * One part of a test. If it fails, the next ones run all the same, unless it is `vital`: without a
 * desktop, or without pop_OUT on it, they would have nothing to say. Returns whether it went well.
 */
export async function step(what: string, run: () => unknown, vital: 'vital' | '' = ''): Promise<boolean> {
  if (isOver) throw new Enough();
  doing = what;
  say(`\n${what}`);
  try {
    await run();
    return true;
  } catch (error) {
    if (isOver) throw new Enough();
    failed(what, error);
    if (vital) throw new Enough();
    return false;
  }
}

function failed(what: string, error: unknown): void {
  failures.push(what);
  const why = error instanceof Error ? error.message : String(error);
  say(`  FAILED: ${error instanceof Error ? error.stack : error}`);
  // GitHub shows these two on the page of the run, without having to open the log.
  summary(`**${what}**: ${why}`);
  if (process.env.GITHUB_ACTIONS === 'true') {
    const inOneLine = `${what}: ${why}`.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
    console.log(`::error title=${test}::${inOneLine}`);
  }
  try {
    lookBack();
  } catch (more) {
    say(`(and there is no picture of it: ${more})`);
  }
}

function summary(text: string): void {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- ${test}: ${text}\n`);
}

/** One line for the page GitHub shows of the run, too. */
export function result(text: string): void {
  say(`  ${text}`);
  summary(text);
}

const stops: Array<() => unknown> = [];
/** Done at the end, whatever happens. The last thing started is the first one stopped. */
export const atTheEnd = (stop: () => unknown) => void stops.push(stop);

/**
 * Runs a smoke test. `seconds`: what it may take at most, so that nothing hangs. `whenItFails` leaves
 * what explains a failure, right after it.
 */
export async function smoke(name: string, seconds: number, run: () => Promise<void>, whenItFails: () => void): Promise<never> {
  test = name;
  lookBack = whenItFails;
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `${test}.log`), '');
  const start = Date.now();
  let clock: NodeJS.Timeout | undefined;
  try {
    const tooLong = new Promise<never>((_, no) => {
      clock = setTimeout(() => no(new Error(`Still not done after ${seconds} s, in "${doing}"`)), seconds * 1000);
    });
    await Promise.race([run(), tooLong]);
  } catch (error) {
    if (!(error instanceof Enough)) failed('The whole test', error);
  }
  isOver = true;
  clearTimeout(clock);
  for (const stop of stops.reverse()) {
    try {
      await stop();
    } catch (error) {
      say(`Could not stop something: ${error}`);
    }
  }
  const time = `in ${Math.round((Date.now() - start) / 1000)} s`;
  say(failures.length ? `\nFAILED ${time}:\n${failures.map((what) => `  ${what}`).join('\n')}` : `\nPassed ${time}`);
  process.exit(failures.length ? 1 : 0);
}

// ---------- Other programs ----------

/** Runs a command and gives what it says. Fails if it fails, unless `mayFail`. */
export function run(command: string, args: string[], { env = process.env as Env, mayFail = false } = {}): string {
  return bytes(command, args, { env, mayFail }).toString('utf8').trim();
}

export function bytes(command: string, args: string[], { env = process.env as Env, mayFail = false } = {}): Buffer {
  const done = spawnSync(command, args, { env: env as NodeJS.ProcessEnv, timeout: 15_000, maxBuffer: 256 * 1024 * 1024 });
  if (done.error) throw new Error(`${command}: ${done.error.message}`);
  if (done.status !== 0 && !mayFail) throw new Error(`${command} ${args.join(' ')} ended with ${done.status ?? done.signal}: ${done.stderr}`);
  return done.stdout;
}

/** Sends a signal (0 only asks) to a program, or to a whole group (-pid). False if it is not there. */
export function signal(pid: number, name: NodeJS.Signals | 0): boolean {
  // To 0 it would go to this very program and to whoever started it.
  if (!pid) return false;
  try {
    return process.kill(pid, name);
  } catch {
    return false;
  }
}

export const hasEnded = (child: ChildProcess) => child.exitCode !== null || child.signalCode !== null;

/** Starts a program that stays open. What it says goes to a log of its own. */
export function start(name: string, command: string, args: string[], env: Env = process.env): ChildProcess {
  const log = openSync(join(OUT, `${test}.${name}.log`), 'a');
  // In a group of its own, so that it can be stopped together with the programs it starts.
  const child = spawn(command, args, { env: env as NodeJS.ProcessEnv, detached: true, stdio: ['ignore', log, log] });
  closeSync(log);
  child.on('error', (error) => say(`${name} did not start: ${error.message}`));
  atTheEnd(async () => {
    if (!child.pid) return;
    for (const name of ['SIGTERM', 'SIGKILL'] as const) {
      signal(-child.pid, name);
      for (let i = 0; i < 20 && signal(-child.pid, 0); i += 1) await sleep(0.1);
    }
  });
  return child;
}

export const logOf = (name: string): string => {
  const path = join(OUT, `${test}.${name}.log`);
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
};

/** A program and all the ones it started, from what `ps -A -o pid= -o ppid=` says. */
export function family(root: number, ps: string): number[] {
  const pairs = ps.trim().split('\n').map((line) => line.trim().split(/\s+/).map(Number));
  const all = [root];
  for (const pid of all) for (const [child, parent] of pairs) if (parent === pid && !all.includes(child)) all.push(child);
  return all;
}

export const familyOf = (root: number) => family(root, run('ps', ['-A', '-o', 'pid=', '-o', 'ppid=']));

// ---------- A page that dies ----------

/** Where the pet was left the day before, for the tests that look whether it goes back there. */
export const LEFT_AT = { x: 300, y: 200 };

/**
 * Ends the programs that draw its windows as soon as there is one, before the first page has come: such a page
 * cannot be loaded "again", and the window stayed empty. For right after it is started. Returns when it was.
 */
export async function pagesDieAtBirth(mine: () => number[]): Promise<number> {
  const born = await until('a program is about to draw its windows', () => [mine()].find((all) => all.length > 0));
  // Not in their very first moment: on Linux, WebKit itself then closes the program that started them.
  await sleep(0.06);
  const ended = born.filter((one) => signal(one, 'SIGKILL'));
  check(`it ends there (${ended.join(', ')})`, ended.length > 0);
  return Date.now();
}

/** The programs that draw pages, from what `ps -A -o pid= -o comm=` says. Linux keeps 15 letters of a name. */
export const pagesIn = (ps: string): number[] =>
  ps.split('\n').filter((line) => /WebKitWebProces|com\.apple\.WebKit\.WebContent$/.test(line)).map((line) => Number.parseInt(line, 10));

export const allPages = () => pagesIn(run('ps', ['-A', '-o', 'pid=', '-o', 'comm=']));

/**
 * Ends the programs that draw its two windows, one after the other, as a crash would. pop_OUT has to notice,
 * and have another one draw what is missing, and the session has to go on. On a Mac one program draws both (see
 * page_beside in crates/popout-macos), also after a crash: so there it is ended twice. `mine`: the ones of
 * this pop_OUT that are running. `back`: what has to be on the screen again after each.
 */
export async function pagesDie(mine: () => number[], home: Home, back: () => Promise<void>): Promise<void> {
  const saved = () => readJson(join(home.data, 'session.json'));
  const { startedAt } = saved();
  let at = 0;
  const atFirst = mine();
  const expected = process.platform === 'darwin' ? 1 : 2;
  check(`${expected} program(s) draw its two windows (${atFirst.join(', ')})`, atFirst.length === expected);
  for (const which of [0, 1]) {
    // The pet's page does not save: where it has a program of its own, only the end of the first one counts.
    if (expected === 1 || which === 0) at = Date.now();
    const one = expected === 1 ? mine()[0] : atFirst[which];
    signal(one, 'SIGKILL');
    await until(`${expected} program(s) draw them again`, () => mine().length === expected && !mine().includes(one), 15);
    await back();
    // The pet comes a moment after the main window, so before this it was too soon to count them.
    check(`and still ${expected}`, mine().length === expected);
  }
  // Only the page of the main window counts and saves, and the one that did it before is dead.
  await until('the session goes on', () => saved()?.lastTick > at, 15);
  check('it is the same session', saved().startedAt === startedAt);
}

// ---------- A home of its own ----------

export interface Home {
  env: Env;
  /** Where pop_OUT keeps its files in it. */
  data: string;
}

/** An empty home: the test never sees, or changes, what the person at this computer has. */
export function newHome(): Home {
  const home = mkdtempSync(join(tmpdir(), 'pop-out-smoke-'));
  if (process.platform === 'darwin') {
    return { env: { ...process.env, HOME: home }, data: join(home, 'Library', 'Application Support', APP_ID) };
  }
  return {
    env: {
      ...process.env,
      HOME: home,
      XDG_DATA_HOME: join(home, '.local/share'),
      XDG_CONFIG_HOME: join(home, '.config'),
      XDG_CACHE_HOME: join(home, '.cache'),
      LANG: 'C.UTF-8',
      // If the program breaks, its log says where.
      RUST_BACKTRACE: '1',
    },
    data: join(home, '.local/share', APP_ID),
  };
}

export function readJson(path: string): any {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null; // Not there yet.
  }
}

/** Writes a file of pop_OUT's, as a copy of it on another day would have left it. */
export function putJson(home: Home, name: string, value: unknown): void {
  mkdirSync(home.data, { recursive: true, mode: 0o700 });
  writeFileSync(join(home.data, name), JSON.stringify(value), { mode: 0o600 });
}

/**
 * The settings a test starts from: the shortest wait Settings offers, one app that is not work, and an
 * hour without touching anything before it counts as being away. Nobody touches the computer of a test:
 * it may have been alone for a long time when the test starts.
 */
export function savedState(notWork: string, settings: object = {}): object {
  return {
    version: 1,
    settings: {
      lang: 'en',
      theme: 'paper',
      graceSeconds: 5,
      idleMinutes: 60,
      soundEnabled: false,
      // Closing the window quits, also where there is an icon next to the clock.
      minimizeToTray: false,
      presets: [profile(notWork)],
      ...settings,
    },
    historyFormat: 2,
    metMofle: true,
  };
}

const profile = (notWork: string) => ({
  id: 'project', name: 'Code', emoji: '', apps: ['windowsterminal.exe'], browserKeywords: [], blockedKeywords: [notWork], allowUnknownBrowsers: false,
});

/**
 * A session that was going on a moment ago, as pop_OUT saves it when it is closed. It is of two hours
 * because being away counts after half of it at most, whatever the settings say. It says nothing of
 * what the person was doing: whatever it says later, pop_OUT has seen for itself.
 */
export function savedSession(task: string, notWork: string): any {
  const now = Date.now();
  return {
    presetId: 'project', task, goalMin: 120, focusedMs: 60_000, distractedMs: 0, status: 'neutral', since: now - 60_000, lastTick: now,
    startedAt: now - 60_000, currentTarget: '', currentProcess: '', currentTitle: '', distractions: {}, tempAllowed: [], streakNudges: 0,
    totalNudges: 0, lastNudgeAt: null, lastMilestone: 0, pausedUntil: null, done: false, presetSnapshot: profile(notWork),
  };
}

const modeOf = (path: string) => (statSync(path).mode & 0o777).toString(8);

/** What it keeps, only the person can open: the folder is 700 and its files 600. */
export function checkPrivate(home: Home, names: string[]): void {
  for (const name of names) {
    const mode = modeOf(join(home.data, name));
    check(`${name} can only be read by its owner (${mode})`, mode === '600');
  }
  const mode = modeOf(home.data);
  check(`the folder can only be opened by its owner (${mode})`, mode === '700');
}

/** Files under a folder that hold these words. */
export function filesWith(words: string, dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesWith(words, path);
    return entry.isFile() && readFileSync(path).includes(words) ? [path] : [];
  });
}

/** Window titles are read and forgotten: this one is in no file and in no log. */
export function checkForgotten(title: string, home: Home): void {
  const places = [home.env.HOME as string, OUT].flatMap((dir) => filesWith(title, dir));
  check(`the title of a window is written nowhere ${places.join(', ')}`, places.length === 0);
}

// ---------- Connections ----------

/** The lines of `lsof -nP -i` that belong to these programs. */
export const connections = (lsof: string, pids: number[]): string[] =>
  lsof.split('\n').filter((line) => pids.includes(Number(/^\S+\s+(\d+)\s/.exec(line)?.[1])));

const lsof = () => run('lsof', ['-nP', '-i'], { mayFail: true });

/** No program of pop_OUT's has an internet socket open, not even to this same computer. */
export async function checkOffline(root: number): Promise<void> {
  // First, that this way of looking does see one: ours.
  const server = createServer().listen(0, '127.0.0.1');
  await new Promise((ready) => server.once('listening', ready));
  const seen = connections(lsof(), [process.pid]);
  server.close();
  check('lsof can see an open port', seen.length > 0);
  const pids = familyOf(root);
  const open = connections(lsof(), pids);
  check(`no internet sockets in its ${pids.length} processes ${open.join('\n')}`, open.length === 0);
}

// ---------- Pictures ----------

export type Colour = [number, number, number];

export interface Picture {
  width: number;
  height: number;
  rgb: Uint8Array;
}

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A picture in PPM, the simplest format there is: "P6 width height 255" and three bytes per pixel. */
export function readPpm(file: Uint8Array): Picture {
  const head = /^P6\s(?:#.*\n)*(\d+)\s+(\d+)\s+255\s/.exec(Buffer.from(file.subarray(0, 200)).toString('latin1'));
  if (!head) throw new Error('This is not a PPM picture');
  const [width, height] = [Number(head[1]), Number(head[2])];
  const rgb = file.subarray(head[0].length);
  if (rgb.length < width * height * 3) throw new Error('The picture is cut short');
  return { width, height, rgb };
}

/**
 * The middle of the widest bar of one colour in part of a picture. The main button of a page, or its
 * text field, is the widest thing of its colour, so this finds it wherever the page puts it.
 */
export function findBar(picture: Picture, colour: Colour, area: Area): { x: number; y: number; width: number } | null {
  const at = (x: number, y: number) => {
    const i = (y * picture.width + x) * 3;
    return colour.every((part, c) => Math.abs(picture.rgb[i + c] - part) <= 3);
  };
  const right = Math.min(area.x + area.width, picture.width);
  const bottom = Math.min(area.y + area.height, picture.height);
  let best = 0;
  let rows: Array<{ x: number; y: number }> = [];
  for (let y = Math.max(0, area.y); y < bottom; y += 1) {
    let from = Math.max(0, area.x);
    for (let x = from; x <= right; x += 1) {
      if (x < right && at(x, y)) continue;
      const width = x - from;
      if (width > best) [best, rows] = [width, []];
      if (width === best && width > 0) rows.push({ x: from + Math.floor(width / 2), y });
      from = x + 1;
    }
  }
  return best > 0 ? { ...rows[Math.floor(rows.length / 2)], width: best } : null;
}

/**
 * Whether a page is drawn in this part of a picture. A window that is still empty has one or two colours,
 * and the pages of pop_OUT, with a pet and its room, have hundreds.
 */
export function isDrawn(picture: Picture, area: Area): boolean {
  const colours = new Set<number>();
  for (let y = Math.max(0, area.y); y < Math.min(area.y + area.height, picture.height); y += 1) {
    for (let x = Math.max(0, area.x); x < Math.min(area.x + area.width, picture.width); x += 1) {
      const i = (y * picture.width + x) * 3;
      colours.add((picture.rgb[i] << 16) | (picture.rgb[i + 1] << 8) | picture.rgb[i + 2]);
    }
  }
  return colours.size > 100;
}

/** A colour of a theme ("brand" of "paper"), read from the look itself: design/retro.css. */
export function colourOf(theme: string, name: string): Colour {
  const css = readFileSync(new URL('../../../design/retro.css', import.meta.url), 'utf8');
  const block = css.split(`[data-theme="${theme}"] {`)[1]?.split('}')[0] ?? '';
  const hex = new RegExp(`--${name}:\\s*#([0-9a-f]{6})\\b`, 'i').exec(block)?.[1];
  if (!hex) throw new Error(`design/retro.css has no --${name} in "${theme}"`);
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Colour;
}

/**
 * Whether the small pet stands, whole, where it lives until somebody drags it: 20 from the right and from
 * the bottom of the part of the screen that is `free` of bars (compact_size and compute_default_anchor in
 * overlay.rs). `slack` is for a bar that has changed its size since the pet came out.
 */
export function isAtHome(pet: Area, free: Area, slack = 0): boolean {
  const [x, y] = [free.x + free.width - 20 - 104, free.y + free.height - 20 - 126];
  return pet.width === 104 && pet.height === 126 && Math.abs(pet.x - x) <= slack && Math.abs(pet.y - y) <= slack;
}

/** How many colours a picture in BMP has, counting how transparent they are. `sips` of a Mac writes them. */
export function coloursIn(bmp: Uint8Array): number {
  const file = Buffer.from(bmp.buffer, bmp.byteOffset, bmp.byteLength);
  if (file.toString('latin1', 0, 2) !== 'BM' || file.readUInt16LE(28) !== 32) throw new Error('This is not a BMP picture of 32 bits');
  const colours = new Set<number>();
  for (let i = file.readUInt32LE(10); i + 4 <= file.length; i += 4) colours.add(file.readUInt32LE(i));
  return colours.size;
}

let pictures = 0;
/** Where the next picture goes. They are numbered, so that a folder of them tells the story in order. */
export function nextPicture(name: string, kind = 'png'): string {
  pictures += 1;
  const file = `${test}-${String(pictures).padStart(2, '0')}-${name}.${kind}`;
  say(`  ${kind === 'png' ? 'picture' : 'written'}: ${file}`);
  return join(OUT, file);
}

/**
 * Writes down what a picture of a failure does not show: what pop_OUT had saved, which programs were
 * there, and whatever else each system can tell. Never the titles of the windows of others: one of them
 * is a secret of the test, which must not be found in any file.
 */
export function writeFacts(home: Home, more: Record<string, () => string> = {}): void {
  const all: Record<string, () => string> = {
    'session.json': () => readFileSync(join(home.data, 'session.json'), 'utf8'),
    'state.json': () => readFileSync(join(home.data, 'state.json'), 'utf8'),
    programs: () => run('ps', ['x', '-o', 'pid,ppid,stat,time,comm']),
    ...more,
  };
  const text = Object.entries(all).map(([what, look]) => {
    try {
      return `== ${what}\n${look()}\n`;
    } catch (error) {
      return `== ${what}\n(${error instanceof Error ? error.message : error})\n`;
    }
  });
  writeFileSync(nextPicture('facts', 'txt'), text.join('\n'));
}

/** Only for a computer that is there to be used by a test: it opens windows and types. */
export function onlyOnATestComputer(): void {
  if (process.env.CI !== 'true' && process.env.SMOKE_HERE !== 'yes') {
    console.error('This opens windows, types and clicks on this computer. If that is what you want, set SMOKE_HERE=yes.');
    process.exit(2);
  }
}
