// pop_OUT on a Mac, from its disk image: is it complete, does it open, does it notice that nobody is
// there, does the clock follow the app in front, does it stay offline, does it save when it is told to
// quit. It is not signed by Apple, so this does not say how Gatekeeper receives it when it comes from
// the internet.
//
// Nobody touches this computer, and it may have been alone for long. So the first part, with the
// shortest time away there is, looks at that; the rest are days with settings that never call it away:
// one with Instant Shield, which is how pop_OUT comes, and one where the pet only speaks.
//
//   POP_OUT_DMG=/path/to/pop_OUT.dmg node tests/smoke/macos.ts
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { processorSeconds } from './mac-times.ts';
import {
  allPages, atTheEnd, check, checkPrivate, coloursIn, connections, familyOf, isAtHome, LEFT_AT, newHome, nextPicture, onlyOnATestComputer, OUT, pagesDie, pagesDieAtBirth,
  putJson, readJson, result, run, savedSession, say, savedState, signal, sleep, smoke, step, until, writeFacts, type Area,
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

/** Where the windows of a program are. Their names would need a permission; their place does not. */
const windowsOf = (pid: number): Array<Area & { id: number }> => JSON.parse(ask(`
  ObjC.import('CoreGraphics');
  const all = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, $.kCGNullWindowID)));
  JSON.stringify(all.filter((w) => w.kCGWindowOwnerPID === ${pid}).map((w) => [w.kCGWindowNumber, w.kCGWindowBounds])
    .map(([id, b]) => ({ id, x: b.X, y: b.Y, width: b.Width, height: b.Height })));`));

/** The pet alone. The icon of the menu bar is a window of pop_OUT too. */
const petWindow = () => windowsOf(pid).find(({ width, height }) => width === 104 && height === 126);

/**
 * Whether there is a pet in the pet's window, and not an empty window where it should be. Undefined if this
 * Mac does not let a program look at the screen.
 */
function petIsDrawn(): boolean | undefined {
  const pet = petWindow();
  if (!pet) return false;
  const [png, bmp] = [join(folder, 'pet.png'), join(folder, 'pet.bmp')];
  run('rm', ['-f', png, bmp]);
  // Only this window: what is behind an empty one does not count.
  run('screencapture', ['-x', '-o', `-l${pet.id}`, png], { mayFail: true });
  if (!existsSync(png)) return undefined;
  run('sips', ['-s', 'format', 'bmp', png, '--out', bmp]);
  return coloursIn(readFileSync(bmp)) > 8;
}
/** What the pet says needs a window this wide; the pet alone is narrower, and the main window wider. */
const petSpeaks = () => windowsOf(pid).some(({ width }) => width >= 300 && width < 620);

/** What the menu bar and the Dock leave of the screen, counted from the top as the windows are: macOS counts it from the bottom. */
const freeArea = (): Area => JSON.parse(ask(`
  ObjC.import('AppKit');
  const screen = $.NSScreen.screens.objectAtIndex(0);
  const [whole, free] = [screen.frame, screen.visibleFrame];
  JSON.stringify({
    x: free.origin.x, y: whole.size.height - free.origin.y - free.size.height, width: free.size.width, height: free.size.height,
  });`));
/** The small pet is in its corner, all of it. The Dock gets lower as more apps open, and the pet does not follow it. */
const petAtHome = () => until('the pet is in its corner, all of it', () => {
  const free = freeArea();
  return windowsOf(pid).some((win) => isAtHome(win, free, 8));
}, 20);

const inFront = () => ask("ObjC.import('AppKit'); $.NSWorkspace.sharedWorkspace.frontmostApplication.bundleIdentifier.js;");
/** "true" or "false". Nothing if macOS does not know the Calculator yet. */
const calculatorIsHidden = () => run('osascript', ['-l', 'JavaScript', '-e',
  "ObjC.import('AppKit'); $.NSRunningApplication.runningApplicationsWithBundleIdentifier('com.apple.calculator').objectAtIndex(0).isHidden;",
], { mayFail: true });

/**
 * Opens the Calculator and asks macOS to hide it as soon as it is in front, as pop_OUT does. All in one
 * script: starting another one to ask would be too late, with the Calculator already open.
 */
const openAndHide = () => run('osascript', ['-l', 'JavaScript', '-e', `
  ObjC.import('AppKit');
  const me = Application.currentApplication();
  me.includeStandardAdditions = true;
  me.doShellScript('open -a Calculator > /dev/null 2>&1 &');
  const start = Date.now();
  let app, id;
  do {
    // What a program knows of the others only changes while it lets macOS speak.
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.01));
    app = $.NSWorkspace.sharedWorkspace.frontmostApplication;
    id = ObjC.unwrap(app.bundleIdentifier);
  } while (id !== 'com.apple.calculator' && Date.now() - start < 10000);
  const was = app.isFinishedLaunching ? 'had finished opening' : 'was still opening';
  id === 'com.apple.calculator' ? 'the Calculator ' + was + ', and macOS answered ' + app.hide : 'the Calculator did not come to the front';
`], { mayFail: true });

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
/**
 * The programs that draw its windows. macOS starts them, not pop_OUT, but it knows for whom: it is what the
 * Activity Monitor shows. Another program of this Mac may open a page of its own at any moment.
 */
const itsPages = (): number[] => {
  const all = allPages().filter((one) => !others.includes(one));
  if (!all.length) return all;
  const owners: number[] = JSON.parse(ask(`
    ObjC.bindFunction('responsibility_get_pid_responsible_for_pid', ['int', ['int']]);
    JSON.stringify(${JSON.stringify(all)}.map((one) => $.responsibility_get_pid_responsible_for_pid(one)));`));
  return all.filter((_, i) => owners[i] === pid);
};
const program = () => [...familyOf(pid), ...webPages().filter((one) => !others.includes(one))];

/** Whether this Mac lets a test look at the screen: known once there is a pet to look at. */
let canLook = false;

/** Opens it with these settings and a session that was going on. `meanwhile`: before its window comes out. */
async function openWith(settings: object, meanwhile = async () => {}): Promise<void> {
  putJson(home, 'state.json', savedState('calculator', settings));
  putJson(home, 'session.json', savedSession(TASK, 'calculator'));
  others = webPages();
  const log = join(OUT, 'macos.pop_OUT.log');
  run('open', ['-n', '-a', app, '--env', `HOME=${home.env.HOME}`, '--env', 'RUST_BACKTRACE=1', '--stdout', log, '--stderr', log]);
  pid = await until('it is running', () => Number(run('pgrep', ['-f', join(app, 'Contents/MacOS/pop_OUT')], { mayFail: true }).split('\n')[0]), 20);
  const mine = pid;
  atTheEnd(() => signal(mine, 'SIGKILL'));
  await meanwhile();
  await until('its window is on screen', () => windowsOf(pid).some(({ width }) => width >= 620), 25);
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

await smoke('macos', 360, async () => {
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
    // It comes out once the page of the window has been drawn.
    await petAtHome();
    await sleep(3); // The room and the clock are drawn a moment later.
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
  // Before the rest, which then says whether everything works as it did.
  await step('Its pages crash, and come back by themselves', async () => {
    canLook = petIsDrawn() !== undefined;
    if (!canLook) result('NOT TESTED, that the pet is drawn: this Mac does not let a test look at the screen');
    let last = petWindow()?.id;
    await pagesDie(itsPages, home, async () => {
      await until('its window is on screen', () => windowsOf(pid).some(({ width }) => width >= 620));
      // Not the picture that the one before left behind.
      last = await until('the pet has another window', () => [petWindow()?.id].find((id) => id !== last));
      await petAtHome();
      if (canLook) await until('the pet is drawn, and not only its window', petIsDrawn);
    });
    await sleep(2); // The room and the clock are drawn a moment later.
    takePicture('crashed');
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

  await step('Off to something else: it is put away, and the pet says so', async () => {
    atTheEnd(() => run('pkill', ['-x', 'Calculator'], { mayFail: true }));
    run('open', ['-a', 'Calculator']);
    // It may be gone before anybody sees it, so what is looked for is what is left.
    await until('the Calculator is hidden', () => calculatorIsHidden() === 'true');
    await until('it is counted', () => session()?.shieldBlocks >= 1);
    await until('the pet says something', petSpeaks, 15);
    takePicture('put-away');
    await until('the work is in front', () => inFront() === 'com.apple.Terminal');
    await until('the pet has said what it had to say', () => !petSpeaks(), 15);
    await petAtHome();
  });

  await step('It is not connected to anything', () => {
    const pids = program();
    const open = connections(run('lsof', ['-nP', '-i'], { mayFail: true }), pids);
    check(`no internet sockets in its ${pids.length} processes ${open.join('\n')}`, open.length === 0);
  });

  await step('Quit, as its menu does', async () => {
    const asked = await quit();
    check('it saved the session as it left', session()?.task === TASK && session().lastTick >= asked - 1000);
    check('the time worked was counted', session().focusedMs > 60_000 + 18_000);
    checkPrivate(home, ['state.json', 'session.json']);
  });

  await step('What macOS answers when an app that has just opened is hidden', async () => {
    // Nothing to do with pop_OUT, which is closed: it is why it does not believe a no (goes_away in rules.rs).
    run('pkill', ['-x', 'Calculator'], { mayFail: true });
    await until('the Calculator is closed', () => !run('pgrep', ['-x', 'Calculator'], { mayFail: true }));
    const answer = openAndHide();
    await sleep(1);
    result(`Asked to hide it at once: ${answer || 'no answer'}. A second later, hidden is "${calculatorIsHidden()}"`);
  });

  await step('Its pages crash while it opens, and come back by themselves', async () => {
    let died = 0;
    await openWith({ petPosition: LEFT_AT }, async () => void (died = await pagesDieAtBirth(itsPages)));
    await until('the session goes on', () => session()?.lastTick > died, 20);
    // pop_OUT saves it in the dots of the screen, and macOS tells it in points.
    const dots = Number(ask("ObjC.import('AppKit'); $.NSScreen.screens.objectAtIndex(0).backingScaleFactor;"));
    await until('the pet is where it was left', () => [petWindow()].some((pet) => pet && pet.x * dots === LEFT_AT.x && pet.y * dots === LEFT_AT.y));
    if (canLook) await until('the pet is drawn, and not only its window', petIsDrawn);
    takePicture('crashed-early');
    await quit();
  });

  const nudges = await step('It opens again, for somebody who only wants to be told', () => openWith({ blockMode: 'nudge' }));
  if (nudges) {
    await step('Off to something else: the pet says so', async () => {
      run('open', ['-a', 'Terminal']);
      await untilStatus('focus');
      run('open', ['-a', 'Calculator']);
      await untilStatus('distracted');
      await until('the pet says something', petSpeaks, 15);
      await until('the nudge is counted', () => session()?.totalNudges >= 1);
      takePicture('nudge');
      check('the Calculator is still there', calculatorIsHidden() === 'false');
    });
    await step('Back at work', async () => {
      run('open', ['-a', 'Terminal']);
      await untilStatus('focus');
      await until('the pet has said what it had to say', () => !petSpeaks(), 15);
      await petAtHome();
      takePicture('back');
    });
    await step('Quit again', quit);
  }
}, () => {
  writeFacts(home, {
    'how long nobody has touched it': () => `${idleSeconds()} s`,
    'the app in front': inFront,
    'the Calculator is hidden': () => calculatorIsHidden(),
    'where its windows are': () => JSON.stringify(windowsOf(pid)),
    'the free part of the screen': () => JSON.stringify(freeArea()),
  });
  takePicture('failed');
});
