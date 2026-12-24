// The same day on a Wayland desktop made like wlroots (sway, with no screen: it draws in memory).
// These desktops tell which window is in front, so the clock works as on X11. They choose the place of
// every window, so the pet stays inside pop_OUT's and what it has to say comes as a notification.
//
// Run as: dbus-run-session -- node tests/smoke/linux-wayland.ts
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hearNotifications, POP_OUT, sessionOf, showNotifications, untilStatus, wasAsked } from './linux.ts';
import {
  bytes, check, checkOffline, checkPrivate, familyOf, hasEnded, isDrawn, newHome, nextPicture, onlyOnATestComputer, putJson, readPpm, result,
  run, savedSession, savedState, signal, smoke, start, step, until, writeFacts, type Env,
} from './tools.ts';
import { windowsIn, type SwayWindow } from './sway.ts';

onlyOnATestComputer();

const TASK = 'Write the report';
const home = newHome();
let env: Env = home.env;

const tree = () => run('swaymsg', ['--raw', '--type', 'get_tree'], { env });
const windows = () => windowsIn(JSON.parse(tree()));
const windowOf = (is: (win: SwayWindow) => boolean) => windows().find((win) => is(win) && win.visible);
const sway = (command: string) => run('swaymsg', [command], { env });
const takePicture = (name: string) => void run('grim', [nextPicture(name)], { env });
const mainWindow = () => windowOf((win) => win.title === 'pop_OUT');
const untilDrawn = (seconds: number) => until('its page is drawn', () => {
  const win = mainWindow();
  return win && isDrawn(readPpm(bytes('grim', ['-t', 'ppm', '-'], { env })), win);
}, seconds);

await smoke('linux-wayland', 300, async () => {
  await step('A Wayland desktop', async () => {
    const runtime = mkdtempSync(join(tmpdir(), 'pop-out-run-'));
    chmodSync(runtime, 0o700);
    const settings = join(runtime, 'sway.conf');
    const found = join(runtime, 'environment');
    writeFileSync(settings, `xwayland force\noutput HEADLESS-1 resolution 1280x800\nexec env > ${found}.part && mv ${found}.part ${found}\n`);
    const { DISPLAY: _, WAYLAND_DISPLAY: __, ...rest } = home.env;
    start('sway', 'sway', ['--config', settings], {
      ...rest, XDG_RUNTIME_DIR: runtime, WLR_BACKENDS: 'headless', WLR_LIBINPUT_NO_DEVICES: '1', WLR_RENDERER: 'pixman',
    });
    const text = await until('sway is ready', () => {
      try {
        return readFileSync(found, 'utf8');
      } catch {
        return null;
      }
    }, 15);
    const told = Object.fromEntries(text.split('\n').map((line) => line.split(/=(.*)/s).slice(0, 2)));
    env = { ...rest, XDG_RUNTIME_DIR: runtime, XDG_SESSION_TYPE: 'wayland', XDG_CURRENT_DESKTOP: 'sway', DISPLAY: told.DISPLAY, WAYLAND_DISPLAY: told.WAYLAND_DISPLAY, SWAYSOCK: told.SWAYSOCK };
    check('it has a Wayland and an X11 door', env.DISPLAY && env.WAYLAND_DISPLAY && env.SWAYSOCK);
  }, 'vital');
  await showNotifications(env);
  await step('The test can hear what is asked of the notifications', () => hearNotifications(env));

  const popOut = await openHere();
  // In the first run on GitHub the clock worked, and the window stayed empty.
  const drawn = await step('Its page is drawn', () => untilDrawn(20));
  await step('Work', async () => {
    start('foot', 'foot', ['--app-id', 'foot', 'sleep', '600'], env);
    await until('the terminal is open', () => windowOf((win) => win.app === 'foot'));
    sway('[app_id="^foot$"] focus');
    await untilStatus(home, 'focus');
    takePicture('working');
  });
  await step('Off to something else', async () => {
    start('xcalc', 'xcalc', [], env);
    await until('the calculator is open', () => windowOf((win) => win.app === 'XCalc'));
    sway('[class="^XCalc$"] focus');
    await untilStatus(home, 'distracted');
    await until('the desktop is asked to show a notification', () => wasAsked('Notify'), 20);
    await until('the nudge is counted', () => sessionOf(home)?.totalNudges >= 1);
    check('the pet does not come out where it would be in the way', !windows().some((win) => win.title === 'pop_OUT Pet' && win.visible));
    check('it did not take the keyboard away', windowOf((win) => win.focused)?.app === 'XCalc');
    takePicture('nudge');
  });
  await step('Back at work', async () => {
    sway('[app_id="^foot$"] focus');
    await untilStatus(home, 'focus');
    await until('the notification is taken away', () => wasAsked('CloseNotification'));
  });
  await step('It is not connected to anything', () => checkOffline(popOut.pid as number));
  await step('The end', async () => {
    sway('[title="^pop_OUT$"] kill');
    await until('pop_OUT quits when its window is closed', () => hasEnded(popOut));
    check('the session waits on disk', sessionOf(home)?.task === TASK);
    checkPrivate(home, ['state.json', 'session.json']);
  });
  if (!drawn) await step('What would draw it', whatWouldDrawIt);
}, () => {
  writeFacts(home, { windows: tree });
  takePicture('failed');
});

async function openHere() {
  putJson(home, 'state.json', savedState('xcalc'));
  putJson(home, 'session.json', savedSession(TASK, 'xcalc'));
  const child = start('pop_OUT', POP_OUT, [], env);
  await step('pop_OUT opens', () => until('its window is on screen', () => {
    if (hasEnded(child)) throw new Error('pop_OUT ended by itself; see its log');
    return mainWindow();
  }, 25), 'vital');
  return child;
}

/** Opens it in other ways, to know who does not draw: WebKit, the X11 door of Wayland, or a window that was resized at once. */
async function whatWouldDrawIt(): Promise<void> {
  result(`WebKitGTK ${run('dpkg-query', ['-W', '-f=${Version}', 'libwebkit2gtk-4.1-0'], { mayFail: true })}`);
  const ways: Array<[string, Env]> = [
    ['opened again as it was', {}],
    ['WEBKIT_DISABLE_DMABUF_RENDERER=1', { WEBKIT_DISABLE_DMABUF_RENDERER: '1' }],
    ['WEBKIT_DISABLE_COMPOSITING_MODE=1', { WEBKIT_DISABLE_COMPOSITING_MODE: '1' }],
    ['WEBKIT_SKIA_ENABLE_CPU_RENDERING=1', { WEBKIT_SKIA_ENABLE_CPU_RENDERING: '1' }],
    ['GDK_BACKEND=wayland', { GDK_BACKEND: 'wayland' }],
    ['a floating window', {}],
  ];
  for (const [way, more] of ways) {
    if (way === 'a floating window') sway('for_window [title="^pop_OUT$"] floating enable');
    const child = start('pop_OUT', POP_OUT, [], { ...env, ...more });
    let how = 'drawn';
    try {
      await until('its window is on screen', mainWindow, 15);
      await untilDrawn(8);
    } catch (error) {
      how = `NOT drawn (${error instanceof Error ? error.message : error})`;
    }
    result(`${way}: ${how}`);
    for (const one of familyOf(child.pid as number)) signal(one, 'SIGKILL');
    await until('it is gone', () => hasEnded(child) && !mainWindow());
  }
}
