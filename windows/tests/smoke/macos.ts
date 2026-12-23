// pop_OUT on a Mac, from its disk image: is it complete, does it open, does the clock follow the app
// in front, does it stay offline, does it save when it is told to quit. It is not signed by Apple, so
// this does not say how Gatekeeper receives it when it comes from the internet.
//
//   POP_OUT_DMG=/path/to/pop_OUT.dmg node tests/smoke/macos.ts
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { processorSeconds } from './mac-times.ts';
import {
  atTheEnd, check, checkPrivate, connections, familyOf, newHome, nextPicture, onlyOnATestComputer, OUT, putJson, readJson, result, run,
  savedSession, savedState, signal, sleep, smoke, step, until,
} from './tools.ts';

onlyOnATestComputer();

const TASK = 'Write the report';
const home = newHome();
const folder = mkdtempSync(join(tmpdir(), 'pop-out-app-'));
const app = join(folder, 'pop_OUT.app');
const session = () => readJson(join(home.data, 'session.json'));
const untilStatus = (status: string) => until(`the session is in "${status}"`, () => session()?.status === status);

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

/** The pages of a program run in others, which macOS starts for it. */
const webPages = () => run('ps', ['-A', '-o', 'pid=', '-o', 'comm=']).split('\n')
  .filter((line) => line.includes('com.apple.WebKit.')).map((line) => Number.parseInt(line, 10));

await smoke('macos', 150, async () => {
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

  const others = webPages();
  let pid = 0;
  await step('It opens', async () => {
    putJson(home, 'state.json', savedState('calculator'));
    putJson(home, 'session.json', savedSession(TASK, 'calculator'));
    const log = join(OUT, 'macos.pop_OUT.log');
    run('open', ['-n', '-a', app, '--env', `HOME=${home.env.HOME}`, '--stdout', log, '--stderr', log]);
    pid = await until('it is running', () => Number(run('pgrep', ['-f', join(app, 'Contents/MacOS/pop_OUT')], { mayFail: true }).split('\n')[0]), 20);
    atTheEnd(() => signal(pid, 'SIGKILL'));
    await until('its window is on screen', () => widths(pid).some((width) => width >= 620), 25);
    await sleep(1);
    takePicture('open');
  });
  const program = () => [...familyOf(pid), ...webPages().filter((one) => !others.includes(one))];

  await step('Work', async () => {
    run('open', ['-a', 'Terminal']);
    await untilStatus('focus');
    takePicture('working');
    const before = processorSeconds(run('ps', ['-o', 'time=', '-p', program().join(',')]));
    await sleep(20);
    const pids = program();
    const spent = processorSeconds(run('ps', ['-o', 'time=', '-p', pids.join(',')])) - before;
    const memory = run('ps', ['-o', 'rss=', '-p', pids.join(',')]).split('\n').reduce((all, kb) => all + Number(kb) / 1024, 0);
    const cpu = (spent / 20) * 100;
    result(`${memory.toFixed(0)} MB of memory (what is shared is counted more than once) and ${cpu.toFixed(1)} % of one core, in ${pids.length} processes over 20 s`);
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

  await step('Quit, as its menu does', async () => {
    run('open', ['-a', 'Terminal']);
    await untilStatus('focus');
    const asked = Date.now();
    ask(`ObjC.import('AppKit'); $.NSRunningApplication.runningApplicationWithProcessIdentifier(${pid}).terminate;`);
    await until('it quits', () => !signal(pid, 0));
    check('it saved the session as it left', session()?.task === TASK && session().lastTick >= asked - 1000);
    check('the time worked was counted', session().focusedMs > 60_000 + 18_000);
    checkPrivate(home, ['state.json', 'session.json']);
  });
}, () => takePicture('failed'));
