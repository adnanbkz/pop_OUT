// The desktop of the smoke tests on Linux: a small window manager on a screen that nobody sees (Xvfb),
// a program that joins see-through windows (picom) and one that shows notifications (dunst). The
// mouse and the keyboard are xdotool's: for pop_OUT it is a person who clicks and types.
//
// Run each test as
//   xvfb-run -a -s "-screen 0 1280x800x24" dbus-run-session -- node tests/smoke/linux-….ts
import type { ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  bytes, check, colourOf, familyOf, findBar, hasEnded, isAtHome, isDrawn, logOf, nextPicture, readJson, readPpm, result, run, signal, sleep,
  start, step, until, writeFacts, type Area, type Env, type Home,
} from './tools.ts';

/** The program as the package installs it, unless another is given (the AppImage). */
export const POP_OUT = process.env.POP_OUT ?? '/usr/bin/pop-out-desktop';

// ---------- The desktop ----------

export const hasOwner = (name: string, env: Env) =>
  run('dbus-send', ['--session', '--print-reply', '--dest=org.freedesktop.DBus', '/', 'org.freedesktop.DBus.NameHasOwner', `string:${name}`], { env })
    .endsWith('true');

export async function startDesktop({ env }: Home): Promise<void> {
  await step('A desktop', async () => {
    start('openbox', 'openbox', [], env);
    await until('there is a window manager', () => run('wmctrl', ['-m'], { env, mayFail: true }).includes('Name: Openbox'));
  }, 'vital');
  // Without it the pet stays inside the window, and the rest can still be tested.
  await step('Windows can be see-through', async () => {
    start('picom', 'picom', ['--config', '/dev/null', '--backend', 'xrender'], env);
    await until('picom is at work', () => run('xdotool', ['search', '--class', '^picom$'], { env, mayFail: true }));
  });
  await showNotifications(env);
}

/**
 * Starts the program that shows notifications. Its own ten seconds are not enough for a slow computer:
 * one that has gone by itself is not taken away by pop_OUT, which is what the tests look for.
 */
export async function showNotifications(env: Env): Promise<void> {
  await step('There are notifications', async () => {
    const settings = join(mkdtempSync(join(tmpdir(), 'pop-out-dunst-')), 'dunstrc');
    writeFileSync(settings, '[urgency_low]\n    timeout = 0\n[urgency_normal]\n    timeout = 0\n');
    start('dunst', 'dunst', ['-config', settings], env);
    await until('there is somebody to show them', () => hasOwner('org.freedesktop.Notifications', env));
  });
}

/** Listens to what is said to the program that shows notifications. */
export async function hearNotifications(env: Env): Promise<void> {
  start('bus', 'dbus-monitor', ['--session', "interface='org.freedesktop.Notifications'"], env);
  // A question of the test's own has to be heard: something harmless that pop_OUT may ask too.
  await until('the test hears the bus', () => {
    const [to, path] = ['org.freedesktop.Notifications', '/org/freedesktop/Notifications'];
    run('dbus-send', ['--session', '--print-reply', `--dest=${to}`, path, `${to}.GetServerInformation`], { env });
    return /^method call .*member=GetServerInformation\b/m.test(logOf('bus'));
  });
}

/** Whether it was asked for this, once `hearNotifications` was listening. */
export const wasAsked = (what: 'Notify' | 'CloseNotification') =>
  new RegExp(`^method call .*member=${what}\\b`, 'm').test(logOf('bus'));

/** Whether the last notification is the one of a pop_OUT that closed by itself, and nobody took it away. */
export function lastWordsStay(log = logOf('bus')): boolean {
  const last = log.slice(log.lastIndexOf('member=Notify\n'));
  // The name has a space at the end: see say_alone in crates/popout-linux.
  return last.includes('string "pop_OUT "') && !last.includes('member=CloseNotification');
}

export interface Win extends Area {
  id: string;
}

/** What `xwininfo -id` says of a window: where it is, and if it can be seen. */
export function parseWindow(id: string, text: string): Win | null {
  const number = (what: string) => Number(new RegExp(`${what}:\\s+(-?\\d+)`).exec(text)?.[1] ?? NaN);
  const win = {
    id, x: number('Absolute upper-left X'), y: number('Absolute upper-left Y'), width: number('Width'), height: number('Height'),
  };
  return /Map State: IsViewable/.test(text) && !Number.isNaN(win.x + win.y + win.width + win.height) ? win : null;
}

/** The window that is on screen with exactly this title, or of this class. */
function windowBy(what: '--name' | '--class', words: string): Win | null {
  const ids = run('xdotool', ['search', '--onlyvisible', what, `^${words}$`], { mayFail: true }).split('\n').filter(Boolean);
  for (const id of ids) {
    const win = parseWindow(id, run('xwininfo', ['-id', id], { mayFail: true }));
    if (win) return win;
  }
  return null;
}

export const windowNamed = (title: string) => windowBy('--name', title);
export const mainWindow = () => windowNamed('pop_OUT');
export const petWindow = () => windowNamed('pop_OUT Pet');
/** By its class: its title is not the same everywhere. */
export const calculator = () => windowBy('--class', 'XCalc');

/** The small pet is in its corner, all of it. This desktop has no panel: the whole screen is free. */
export async function petAtHome(): Promise<void> {
  const [width, height] = run('xdotool', ['getdisplaygeometry']).split(' ').map(Number);
  await until('the pet is in its corner, all of it', () => {
    const pet = petWindow();
    return pet && isAtHome(pet, { x: 0, y: 0, width, height });
  }, 20);
}

/** The pet alone is at most 200 wide; what it says needs a window of 376. */
export const bubble = () => {
  const pet = petWindow();
  return pet && pet.width >= 300 ? pet : null;
};

/** What it says, once it stands still: the pet may walk to the middle of the screen with it. */
export function bubbleAtRest(): Promise<Win> {
  let before = '';
  return until('the pet stands still', () => {
    const pet = bubble();
    const now = JSON.stringify(pet);
    const rests = now === before;
    before = now;
    return rests ? pet : null;
  });
}

export const inFront = () => run('xdotool', ['getactivewindow'], { mayFail: true });

export async function bringToFront(win: Win): Promise<void> {
  run('xdotool', ['windowactivate', win.id]);
  await until('it is in front', () => inFront() === win.id);
}

/** Opens another program and puts it in front. */
export async function openApp(name: string, args: string[], find: () => Win | null, env: Env): Promise<Win> {
  start(name, name, args, env);
  const win = await until(`${name} is open`, find);
  await bringToFront(win);
  return win;
}

export async function click(x: number, y: number): Promise<void> {
  run('xdotool', ['mousemove', String(x), String(y)]);
  await sleep(0.2); // A person's hand rests before pressing, and the page sees where it is.
  run('xdotool', ['mousedown', '1']);
  await sleep(0.12); // Nor does it let go at once: what the press changes must not take the button away.
  run('xdotool', ['mouseup', '1']);
}

// ---------- What is on the screen ----------

export const takePicture = (name: string) => void run('import', ['-window', 'root', nextPicture(name)]);

/** What a failure leaves: what was going on, and a picture. */
export function lookAround(home: Home): void {
  writeFacts(home, {
    'the window in front': inFront,
    // Every window there is, without the titles of the other programs.
    windows: () => run('xwininfo', ['-root', '-tree']).replace(/^(\s*0x[0-9a-f]+) "(.*)": \(/gm, (all, id, title) =>
      (title.startsWith('pop_OUT') ? all : `${id} "…": (`)),
  });
  takePicture('failed');
}

const screen = () => readPpm(bytes('import', ['-window', 'root', '-depth', '8', 'ppm:-']));

/** The window comes up before its page: a picture taken at once is empty. */
export const untilDrawn = () => until('its page is drawn', () => {
  const win = mainWindow();
  return win && isDrawn(screen(), win);
}, 20);

/** The middle of the widest bar of this colour of the theme "paper" in a window. */
export function barIn(win: Area, colour: string, atLeast: number): { x: number; y: number } | null {
  const bar = findBar(screen(), colourOf('paper', colour), win);
  return bar && bar.width >= atLeast ? bar : null;
}

// ---------- pop_OUT ----------

export interface Running {
  child: ChildProcess;
  pid: number;
}

/** `meanwhile`: before its window comes out. */
export async function openPopOut(home: Home, seconds = 25, meanwhile = async (_pid: number) => {}): Promise<Running> {
  const child = start('pop_OUT', POP_OUT, [], home.env);
  try {
    await meanwhile(child.pid as number);
    const win = await until('its window is on screen', () => {
      if (hasEnded(child)) throw new Error(`pop_OUT ended by itself (${child.exitCode ?? child.signalCode}); see its log`);
      return mainWindow();
    }, seconds);
    await bringToFront(win);
  } catch (error) {
    // Opened again while this one is there, it would only show this one.
    if (child.pid) signal(-child.pid, 'SIGKILL');
    throw error;
  }
  return { child, pid: child.pid as number };
}

/** Closes its window as a person would. It has to save and go, with all the programs it started. */
export async function quitPopOut(running: Running | undefined): Promise<void> {
  if (!running) throw new Error('pop_OUT did not open');
  const { child, pid } = running;
  const pids = familyOf(pid);
  try {
    const win = mainWindow();
    if (!win) throw new Error('pop_OUT has no window to close');
    run('wmctrl', ['-i', '-c', win.id]);
    await until('pop_OUT quits when its window is closed', () => hasEnded(child));
    check(`it says that all went well (${child.exitCode ?? child.signalCode})`, child.exitCode === 0);
    await until('nothing of it is left running', () => pids.every((one) => !signal(one, 0)));
  } finally {
    // If it did not go, the next step starts without it all the same.
    for (const one of pids) signal(one, 'SIGKILL');
  }
}

export const sessionOf = (home: Home) => readJson(join(home.data, 'session.json'));
export const stateOf = (home: Home) => readJson(join(home.data, 'state.json'));

export const untilStatus = (home: Home, status: string, seconds = 10) =>
  until(`the session is in "${status}"`, () => sessionOf(home)?.status === status, seconds);

// ---------- What it costs ----------

/** Memory of a program in MB, from /proc/PID/smaps_rollup: what is shared is counted once, split between those who share it. */
export const memoryMb = (smaps: string) => Number(/^Pss:\s+(\d+) kB$/m.exec(smaps)?.[1] ?? 0) / 1024;

/** Processor time in seconds, from /proc/PID/stat. The name comes in brackets and may hold spaces. */
export function cpuSeconds(stat: string): number {
  const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  return (Number(fields[11] ?? 0) + Number(fields[12] ?? 0)) / 100;
}

function read(pid: number, file: string): string {
  try {
    return readFileSync(`/proc/${pid}/${file}`, 'utf8');
  } catch {
    return ''; // It ended meanwhile.
  }
}

/**
 * Memory and processor while somebody works. A screen without a graphics card makes both higher than on
 * a real computer, so the limits only catch something that went very wrong, like a loop that never rests.
 */
export async function measure(root: number, seconds: number): Promise<void> {
  const time = (pid: number) => cpuSeconds(read(pid, 'stat'));
  const before = familyOf(root).map((pid) => ({ pid, spent: time(pid) }));
  await sleep(seconds);
  const each = before.map(({ pid, spent }) => ({
    name: read(pid, 'comm').trim(), cpu: Math.max(0, ((time(pid) - spent) / seconds) * 100), memory: memoryMb(read(pid, 'smaps_rollup')),
  }));
  const [cpu, memory] = [each.reduce((all, one) => all + one.cpu, 0), each.reduce((all, one) => all + one.memory, 0)];
  result(`${memory.toFixed(0)} MB of memory and ${cpu.toFixed(1)} % of one processor core, in ${each.length} processes over ${seconds} s: `
    + each.map((one) => `${one.name} ${one.memory.toFixed(0)} MB ${one.cpu.toFixed(1)} %`).join(', '));
  check('the numbers are real', memory > 20);
  check('memory stays under 700 MB', memory < 700);
  check('it takes less than half of one core', cpu < 50);
}
