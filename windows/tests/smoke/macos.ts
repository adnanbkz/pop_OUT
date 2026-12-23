// pop_OUT on a Mac, from its disk image: is it complete, does it open, does it notice that nobody is
// there, does the clock follow the app in front, does it stay offline, does it save when it is told to
// quit. It is not signed by Apple, so this does not say how Gatekeeper receives it when it comes from
// the internet.
//
// Nobody touches this computer, and it may have been alone for long. So the first part, with the
// shortest time away there is, looks at that; the rest is a day with settings that never call it away.
//
//   POP_OUT_DMG=/path/to/pop_OUT.dmg node tests/smoke/macos.ts
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { processorSeconds } from './mac-times.ts';
import {
  atTheEnd, check, checkPrivate, connections, familyOf, newHome, nextPicture, onlyOnATestComputer, OUT, putJson, readJson, result, run,
  savedSession, say, savedState, signal, sleep, smoke, step, until, writeFacts,
} from './tools.ts';

onlyOnATestComputer();

const TASK = 'Write the report';
const home = newHome();
const folder = mkdtempSync(join(tmpdir(), 'pop-out-app-'));
const app = join(folder, 'pop_OUT.app');
const session = () => readJson(join(home.data, 'session.json'));
const untilStatus = (status: string, seconds = 10) =>
  until(`the session is in "${status}"`, () => session()?.status === status, seconds);

function takePicture(name: string): void {
  try {
    run('screencapture', ['-x', nextPicture(name)]);
  } catch (error) {
    // Whether a program may look at the screen is up to this Mac, not to pop_OUT.
    result(`NO PICTURE of "${name}": ${error instanceof Error ? error.message : error}`);
  }
}

/** Asks macOS in its own scripting language. */
const ask = (script: string) => run('osascript', ['-l', 'JavaScript', '-e', script]);

/** How wide the windows of a program are. Their names would need a permission; their size does not. */
const widths = (pid: number): number[] => JSON.parse(ask(`
  ObjC.import('CoreGraphics');
  const all = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, $.kCGNullWindowID)));
  JSON.stringify(all.filter((w) => w.kCGWindowOwnerPID === ${pid}).map((w) => w.kCGWindowBounds.Width));`));

/** For how many seconds nobody has touched this computer, asked as pop_OUT asks it. */
const idleSeconds = () => Number(ask(`
  ObjC.import('CoreGraphics');
  ObjC.bindFunction('CGEventSourceSecondsSinceLastEventType', ['double', ['int', 'unsigned int']]);
  $.CGEventSourceSecondsSinceLastEventType(0, 0xffffffff);`));

/**
 * Moves the mouse, as a hand would. macOS only lets some programs do it: this asks first whether it may,
 * which shows nothing, because trying without permission would leave a question on the screen.
 */
function moveTheMouse(): string {
  try {
    return ask(`
  ObjC.import('CoreGraphics');
  ObjC.bindFunction('CGPreflightPostEventAccess', ['bool', []]);
  (() => {
    if (!$.CGPreflightPostEventAccess()) return 'not allowed';
    for (const x of [400, 420, 440]) {
      $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent($(), $.kCGEventMouseMoved, { x, y: 300 }, 0));
    }
    return 'moved';
  })();`);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** The pages of a program run in others, which macOS starts for it. */
const webPages = () => run('ps', ['-A', '-o', 'pid=', '-o', 'comm=']).split('\n')
  .filter((line) => line.includes('com.apple.WebKit.')).map((line) => Number.parseInt(line, 10));

let pid = 0;
let others: number[] = [];
const program = () => [...familyOf(pid), ...webPages().filter((one) => !others.includes(one))];

/** Opens it with these settings and a session that was going on. */
async function openWith(settings: object): Promise<void> {
  putJson(home, 'state.json', savedState('calculator', settings));
  putJson(home, 'session.json', savedSession(TASK, 'calculator'));
  others = webPages();
  const log = join(OUT, 'macos.pop_OUT.log');
  run('open', ['-n', '-a', app, '--env', `HOME=${home.env.HOME}`, '--env', 'RUST_BACKTRACE=1', '--stdout', log, '--stderr', log]);
  pid = await until('it is running', () => Number(run('pgrep', ['-f', join(app, 'Contents/MacOS/pop_OUT')], { mayFail: true }).split('\n')[0]), 20);
  const mine = pid;
  atTheEnd(() => signal(mine, 'SIGKILL'));
  await until('its window is on screen', () => widths(pid).some((width) => width >= 620), 25);
}

/** Tells it to quit as its menu does, and waits until it has gone. */
async function quit(): Promise<number> {
  const asked = Date.now();
  try {
    const passedOn = ask(`ObjC.import('AppKit'); $.NSRunningApplication.runningApplicationWithProcessIdentifier(${pid}).terminate;`);
    say(`  macOS says it has told it: ${passedOn}`);
    await until('it quits', () => !signal(pid, 0));
  } finally {
    // If it did not go, the next step starts without it all the same.
    signal(pid, 'SIGKILL');
  }
  return asked;
}

await smoke('macos', 330, async () => {
  await step('The disk image', () => {
    const image = resolve(process.env.POP_OUT_DMG ?? '');
    check('it is there', image.endsWith('.dmg') && existsSync(image));
    const disk = join(folder, 'disk');
    mkdirSync(disk);
    run('hdiutil', ['attach', '-nobrowse', '-readonly', '-mountpoint', disk, image]);
    atTheEnd(() => run('hdiutil', ['detach', '-force', disk], { mayFail: true }));
    run('ditto', [join(disk, 'pop_OUT.app'), app]);
    const info = (key: string) => run('plutil', ['-extract', key, 'raw', join(app, 'Contents/Info.plist')]);
    check('it says which macOS it needs', info('LSMinimumSystemVersion') === '14.0');
    check('its identifier is the one of the other systems', info('CFBundleIdentifier') === 'io.github.adnanbkz.popout');
    const icon = info('CFBundleIconFile').replace(/\.icns$/, '');
    for (const file of [`${icon}.icns`, 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_LICENSES.md', 'OFL.txt']) {
      check(`${file} is inside`, existsSync(join(app, 'Contents/Resources', file)));
    }
    check('it is for Apple silicon', run('lipo', ['-archs', join(app, 'Contents/MacOS/pop_OUT')]) === 'arm64');
    run('codesign', ['--verify', '--deep', '--strict', app]);
    // codesign answers on the error output.
    const signature = run('sh', ['-c', 'codesign --display --verbose=2 "$1" 2>&1', 'sh', app]);
    check('it is signed by itself (ad hoc), so that Apple silicon runs it', signature.includes('Signature=adhoc'));
  });

  await step('It opens', () => openWith({ idleMinutes: 1 }), 'vital');
  await step('The pet is on the desktop', async () => {
    // It comes out once the page of the window has been drawn. What is narrower is the icon in the menu bar.
    await until('it is on screen', () => widths(pid).some((width) => width >= 90 && width < 300), 20);
    await sleep(1);
    takePicture('open');
  });

  await step('It notices that nobody is there', async () => {
    run('open', ['-a', 'Terminal']);
    await until('nobody has touched this computer for a minute', () => idleSeconds() > 61, 75);
    await untilStatus('idle', 40);
    const { focusedMs } = session();
    check(`and does not count that time as work (${Math.round(focusedMs / 1000)} s)`, focusedMs < 61_000);
    takePicture('away');
  });
  await step('And that they are back', async () => {
    const said = moveTheMouse();
    const alone = idleSeconds();
    if (said !== 'moved' || alone > 10) {
      // Nothing to do with pop_OUT: macOS itself does not count it as somebody touching the computer.
      result(`NOT TESTED, that it notices somebody coming back: this Mac does not let a test move the mouse (${said}; nobody for ${Math.round(alone)} s)`);
      return;
    }
    // The mouse is told at once. The keyboard is looked at every half a minute.
    await untilStatus('focus', 35);
  });
  await step('It quits with the session in progress', async () => {
    await quit();
    check('the session waits on disk', session()?.task === TASK);
  });

  await step('It opens again, for somebody who is never away', () => openWith({}), 'vital');
  await step('Work', async () => {
    run('open', ['-a', 'Terminal']);
    await untilStatus('focus');
    takePicture('working');
  });
  await step('What it costs while somebody works', async () => {
    const time = (one: number) => processorSeconds(run('ps', ['-o', 'time=', '-p', String(one)], { mayFail: true }));
    const before = program().map((one) => ({ one, spent: time(one) }));
    await sleep(20);
    const each = before.map(({ one, spent }) => ({
      name: run('ps', ['-o', 'comm=', '-p', String(one)], { mayFail: true }).split('/').pop(),
      cpu: Math.max(0, ((time(one) - spent) / 20) * 100),
      memory: Number(run('ps', ['-o', 'rss=', '-p', String(one)], { mayFail: true })) / 1024,
    }));
    const [cpu, memory] = [each.reduce((all, one) => all + one.cpu, 0), each.reduce((all, one) => all + one.memory, 0)];
    result(`${memory.toFixed(0)} MB of memory (what is shared is counted more than once) and ${cpu.toFixed(1)} % of one core, in ${each.length} processes over 20 s: `
      + each.map((one) => `${one.name} ${one.memory.toFixed(0)} MB ${one.cpu.toFixed(1)} %`).join(', '));
    check('it is still running', signal(pid, 0));
    check('memory stays under 1000 MB', memory > 20 && memory < 1000);
    check('it takes less than half of one core', cpu < 50);
  });

  await step('Off to something else', async () => {
    atTheEnd(() => run('pkill', ['-x', 'Calculator'], { mayFail: true }));
    run('open', ['-a', 'Calculator']);
    await untilStatus('distracted');
    await until('the pet says something', () => widths(pid).some((width) => width >= 300 && width < 620), 15);
    takePicture('nudge');
    await until('the nudge is counted', () => session()?.totalNudges >= 1);
  });

  await step('It is not connected to anything', () => {
    const pids = program();
    const open = connections(run('lsof', ['-nP', '-i'], { mayFail: true }), pids);
    check(`no internet sockets in its ${pids.length} processes ${open.join('\n')}`, open.length === 0);
  });

  await step('Back at work', async () => {
    run('open', ['-a', 'Terminal']);
    await untilStatus('focus');
    await until('the pet has said what it had to say', () => !widths(pid).some((width) => width >= 300 && width < 620), 15);
    takePicture('back');
  });

  await step('Quit, as its menu does', async () => {
    const asked = await quit();
    check('it saved the session as it left', session()?.task === TASK && session().lastTick >= asked - 1000);
    check('the time worked was counted', session().focusedMs > 60_000 + 18_000);
    checkPrivate(home, ['state.json', 'session.json']);
  });
}, () => {
  writeFacts(home, {
    'how long nobody has touched it': () => `${idleSeconds()} s`,
    'the app in front': () => ask("ObjC.import('AppKit'); $.NSWorkspace.sharedWorkspace.frontmostApplication.bundleIdentifier.js;"),
    'how wide its windows are': () => JSON.stringify(widths(pid)),
  });
  takePicture('failed');
});
