// The desktop of the smoke tests on Linux: a small window manager on a screen that nobody sees (Xvfb),
// a program that joins see-through windows (picom) and one that shows notifications (dunst). The
// mouse and the keyboard are xdotool's: for pop_OUT it is a person who clicks and types.
//
// Run each test as
//   xvfb-run -a -s "-screen 0 1280x800x24" dbus-run-session -- node tests/smoke/linux-….ts
import type { ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  bytes, check, colourOf, familyOf, findBar, hasEnded, logOf, nextPicture, readJson, readPpm, result, run, signal, sleep, start, until,
  type Area, type Env, type Home,
} from './tools.ts';

/** The program as the package installs it, unless another is given (the AppImage). */
export const POP_OUT = process.env.POP_OUT ?? '/usr/bin/pop-out-desktop';

// ---------- The desktop ----------

export const hasOwner = (name: string, env: Env) =>
  run('dbus-send', ['--session', '--print-reply', '--dest=org.freedesktop.DBus', '/', 'org.freedesktop.DBus.NameHasOwner', `string:${name}`], { env })
    .endsWith('true');

export async function startDesktop({ env }: Home): Promise<void> {
  start('openbox', 'openbox', [], env);
  await until('there is a window manager', () => run('wmctrl', ['-m'], { env, mayFail: true }).includes('Name: Openbox'));
  start('picom', 'picom', ['--config', '/dev/null', '--backend', 'xrender'], env);
  start('dunst', 'dunst', [], env);
  await until('there is somebody to show notifications', () => hasOwner('org.freedesktop.Notifications', env));
}

/** Listens to what is said to the program that shows notifications. */
export async function hearNotifications(env: Env): Promise<void> {
  start('bus', 'dbus-monitor', ['--session', "interface='org.freedesktop.Notifications'"], env);
  await until('the test hears the bus', () => logOf('bus'));
}

/** Whether it was asked for this, once `hearNotifications` was listening. */
export const wasAsked = (what: 'Notify' | 'CloseNotification') =>
  new RegExp(`^method call .*member=${what}\\b`, 'm').test(logOf('bus'));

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

/** The window that is on screen with exactly this title. */
export function windowNamed(title: string): Win | null {
  const ids = run('xdotool', ['search', '--onlyvisible', '--name', `^${title}$`], { mayFail: true }).split('\n').filter(Boolean);
  for (const id of ids) {
    const win = parseWindow(id, run('xwininfo', ['-id', id], { mayFail: true }));
    if (win) return win;
  }
  return null;
}

export const mainWindow = () => windowNamed('pop_OUT');
export const petWindow = () => windowNamed('pop_OUT Pet');
/** The pet alone is at most 200 wide; what it says needs a window of 376. */
export const bubble = () => {
  const pet = petWindow();
  return pet && pet.width >= 300 ? pet : null;
};

export const inFront = () => run('xdotool', ['getactivewindow'], { mayFail: true });

export function bringToFront(win: Win): void {
  run('xdotool', ['windowactivate', '--sync', win.id]);
}

/** Opens another program and puts it in front. */
export async function openApp(name: string, args: string[], title: string, env: Env): Promise<Win> {
  start(name, name, args, env);
  // Without the title: one of them is a secret of the test.
  const win = await until(`${name} is open`, () => windowNamed(title));
  bringToFront(win);
  return win;
}

export async function click(x: number, y: number): Promise<void> {
  run('xdotool', ['mousemove', String(x), String(y)]);
  await sleep(0.2); // A person's hand rests before pressing, and the page sees where it is.
  run('xdotool', ['click', '1']);
}

// ---------- What is on the screen ----------

export const takePicture = (name: string) => void run('import', ['-window', 'root', nextPicture(name)]);

/** The middle of the widest bar of this colour of the theme "paper" in a window. */
export function barIn(win: Area, colour: string, atLeast: number): { x: number; y: number } | null {
  const bar = findBar(readPpm(bytes('import', ['-window', 'root', '-depth', '8', 'ppm:-'])), colourOf('paper', colour), win);
  return bar && bar.width >= atLeast ? bar : null;
}

// ---------- pop_OUT ----------

export interface Running {
  child: ChildProcess;
  pid: number;
}

export async function openPopOut(home: Home, seconds = 25): Promise<Running> {
  const child = start('pop_OUT', POP_OUT, [], home.env);
  const win = await until('its window is on screen', () => {
    if (hasEnded(child)) throw new Error(`pop_OUT ended by itself (${child.exitCode ?? child.signalCode}); see its log`);
    return mainWindow();
  }, seconds);
  bringToFront(win);
  return { child, pid: child.pid as number };
}

/** Closes its window as a person would. It has to save and go, with all the programs it started. */
export async function quitPopOut({ child, pid }: Running): Promise<void> {
  const pids = familyOf(pid);
  const win = mainWindow();
  if (!win) throw new Error('pop_OUT has no window to close');
  run('wmctrl', ['-i', '-c', win.id]);
  await until('pop_OUT quits when its window is closed', () => hasEnded(child));
  check(`it says that all went well (${child.exitCode ?? child.signalCode})`, child.exitCode === 0);
  await until('nothing of it is left running', () => pids.every((one) => !signal(one, 0)));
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
  return (Number(fields[11]) + Number(fields[12])) / 100;
}

const sum = (pids: number[], file: string, read: (text: string) => number) => pids.reduce((total, pid) => {
  try {
    return total + read(readFileSync(`/proc/${pid}/${file}`, 'utf8'));
  } catch {
    return total; // It ended meanwhile.
  }
}, 0);

/**
 * Memory and processor while somebody works. A screen without a graphics card makes both higher than on
 * a real computer, so the limits only catch something that went very wrong, like a loop that never rests.
 */
export async function measure(root: number, seconds: number): Promise<void> {
  const pids = familyOf(root);
  const before = sum(pids, 'stat', cpuSeconds);
  await sleep(seconds);
  const cpu = ((sum(pids, 'stat', cpuSeconds) - before) / seconds) * 100;
  const memory = sum(pids, 'smaps_rollup', memoryMb);
  result(`${memory.toFixed(0)} MB of memory and ${cpu.toFixed(1)} % of one processor core, in ${pids.length} processes over ${seconds} s`);
  check('the numbers are real', memory > 20);
  check('memory stays under 700 MB', memory < 700);
  check('it takes less than half of one core', cpu < 50);
}
