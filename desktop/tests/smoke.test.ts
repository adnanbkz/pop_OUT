// The smoke tests (tests/smoke) open real windows and only run on GitHub's computers. What they
// understand from other programs (a picture, a list of windows, memory) is tested here, on any computer.
import assert from 'node:assert/strict';
import test from 'node:test';
import { cpuSeconds, lastWordsStay, memoryMb, parseWindow } from './smoke/linux.ts';
import { processorSeconds } from './smoke/mac-times.ts';
import { windowsIn } from './smoke/sway.ts';
import { colourOf, coloursIn, connections, family, findBar, isAtHome, isDrawn, pagesIn, readPpm, savedSession, savedState } from './smoke/tools.ts';
import { cleanState } from '../src/shared/clean.ts';
import { defaultPersistedState } from '../src/shared/storage.ts';
import { evaluateTick, restoreSession } from './core.ts';

test('the settings and the session it writes are ones pop_OUT accepts as they are', () => {
  const now = Date.now();
  const state = cleanState(savedState('xcalc'), defaultPersistedState(), now);
  assert.equal(state.settings.graceSeconds, 5, 'the shortest wait Settings allows');
  assert.equal(state.settings.minimizeToTray, false);
  assert.deepEqual(state.settings.presets.map((preset) => [preset.id, preset.blockedKeywords]), [['project', ['xcalc']]]);
  const saved = savedSession('Write the report', 'xcalc');
  const { session } = restoreSession(saved, now);
  assert.ok(session, 'it is restored');
  assert.equal(session.task, 'Write the report');
  assert.equal(session.startedAt, saved.startedAt);
  assert.equal(session.focusedMs, 60_000);
  assert.notEqual(session.status, 'focus', 'only pop_OUT says that somebody is working');
});

test('the programs that draw the windows are told from the other ones of WebKit, on Linux and on a Mac', () => {
  const linux = '  901 pop-out-desktop\n  950 WebKitNetworkPr\n  951 WebKitWebProces\n 1003 WebKitWebProces\n';
  assert.deepEqual(pagesIn(linux), [951, 1003]);
  const inside = '/System/Library/Frameworks/WebKit.framework/Versions/A/XPCServices';
  const mac = ['WebContent', 'Networking', 'WebContent', 'GPU'].map((what, i) => `${70 + i} ${inside}/com.apple.WebKit.${what}.xpc/Contents/MacOS/com.apple.WebKit.${what}`);
  assert.deepEqual(pagesIn(mac.join('\n')), [70, 72]);
});

test('it hears whether what pop_OUT says when it closes by itself stays on the screen', () => {
  const said = (what: string, ...words: string[]) =>
    [`method call time=1.5 sender=:1.9 -> destination=:1.4 serial=7 path=/org/freedesktop/Notifications; interface=org.freedesktop.Notifications; member=${what}`, ...words, ''].join('\n');
  const nudge = said('Notify', '   string "pop_OUT"', '   uint32 0');
  const taken = said('CloseNotification', '   uint32 1');
  const goodbye = said('Notify', '   string "pop_OUT "', '   uint32 0');
  assert.equal(lastWordsStay(nudge + taken + goodbye), true);
  assert.equal(lastWordsStay(nudge + goodbye + taken), false, 'it went with pop_OUT');
  assert.equal(lastWordsStay(goodbye + nudge), false, 'another came after');
  assert.equal(lastWordsStay(''), false);
});

test('nobody touches the computer of a test: that is being away only when the test wants it', () => {
  const start = Date.now();
  const statusAfter = (settings: object, idleSeconds: number) => {
    const state = cleanState(savedState('calculator', settings), defaultPersistedState(), start);
    const { session } = restoreSession(savedSession('Write the report', 'calculator'), start);
    assert.ok(session);
    return evaluateTick(session, state.settings, {
      processName: 'system-terminal.exe', windowTitle: '', exePath: '', isSelf: false, idleSeconds, timestamp: start + 1000, sees: 'apps',
    }, start + 1000).session.status;
  };
  // A job on GitHub is stopped after 45 minutes.
  assert.equal(statusAfter({}, 45 * 60), 'focus');
  assert.equal(statusAfter({ idleMinutes: 1 }, 61), 'idle');
  assert.equal(statusAfter({ idleMinutes: 1 }, 5), 'focus');
});

test('for the rules, a terminal is work and the calculator is not: the pet speaks after 5 seconds', () => {
  for (const [notWork, program] of [['xcalc', 'xcalc.exe'], ['calculator', 'calculator.exe']]) {
    const start = Date.now();
    const { settings } = cleanState(savedState(notWork), defaultPersistedState(), start);
    const { session } = restoreSession(savedSession('Write the report', notWork), start);
    assert.ok(session);
    const look = (from: typeof session, processName: string, seconds: number) => evaluateTick(from, settings, {
      processName, windowTitle: '', exePath: '', isSelf: false, idleSeconds: 0, timestamp: start + seconds * 1000, sees: 'titles',
    }, start + seconds * 1000);
    const working = look(session, 'system-terminal.exe', 1);
    assert.equal(working.session.status, 'focus');
    const away = look(working.session, program, 2);
    assert.equal(away.session.status, 'distracted', program);
    assert.equal(away.session.totalNudges, 0);
    assert.equal(look(away.session, program, 8).session.totalNudges, 1, program);
  }
});

test('it finds a button by its colour, whatever is around it', () => {
  const [width, height] = [40, 20];
  const rgb = new Uint8Array(width * height * 3).fill(255);
  const paint = (x: number, y: number, w: number, h: number, colour: number[]) => {
    for (let row = y; row < y + h; row += 1) for (let col = x; col < x + w; col += 1) rgb.set(colour, (row * width + col) * 3);
  };
  const brand = colourOf('paper', 'brand');
  assert.deepEqual(brand, [0xff, 0x94, 0x74]);
  paint(2, 1, 6, 2, brand); // Something small of the same colour.
  paint(10, 8, 24, 8, brand);
  paint(20, 11, 3, 2, [0, 0, 0]); // Its text.
  const file = Buffer.concat([Buffer.from(`P6\n${width} ${height}\n255\n`), rgb]);
  const picture = readPpm(file);
  const all = { x: 0, y: 0, width, height };
  const bar = findBar(picture, brand, all);
  assert.ok(bar && bar.width === 24 && bar.x === 22 && bar.y >= 8 && bar.y < 16, JSON.stringify(bar));
  assert.equal(findBar(picture, brand, { ...all, height: 6 })?.width, 6, 'only looks where it is told');
  assert.equal(findBar(picture, [9, 90, 200], all), null);
  assert.throws(() => readPpm(file.subarray(0, 500)), /cut short/);
  assert.throws(() => readPpm(Buffer.from('PNG')), /not a PPM/);
});

test('it tells a page from a window that is still empty', () => {
  const [width, height] = [40, 30];
  const picture = { width, height, rgb: new Uint8Array(width * height * 3).fill(246) };
  const page = { x: 10, y: 5, width: 20, height: 20 };
  // The desktop around it does not count.
  for (let i = 0; i < width * 4 * 3; i += 1) picture.rgb[i] = i % 251;
  assert.equal(isDrawn(picture, page), false, 'one colour');
  for (let y = 5; y < 25; y += 1) for (let x = 10; x < 30; x += 1) picture.rgb.set([x * 8, y * 9, 40], (y * width + x) * 3);
  assert.equal(isDrawn(picture, page), true);
  assert.equal(isDrawn(picture, { ...page, x: 30 }), false, 'only looks where it is told');
  assert.equal(isDrawn(picture, { ...page, x: 35, y: 28 }), false, 'nor outside the picture');
});

test('it counts the colours of a picture of a Mac, also the transparent one', () => {
  const picture = (pixels: number[], bits = 32) => {
    const file = Buffer.alloc(54 + pixels.length * 4);
    file.write('BM');
    file.writeUInt32LE(54, 10);
    file.writeUInt16LE(bits, 28);
    pixels.forEach((pixel, i) => file.writeUInt32LE(pixel, 54 + i * 4));
    return file;
  };
  assert.equal(coloursIn(picture([0, 0, 0, 0])), 1, 'an empty window');
  assert.equal(coloursIn(picture([0, 0xff102030, 0xff102030, 0x80102030])), 3);
  assert.throws(() => coloursIn(picture([0], 24)), /not a BMP/);
  assert.throws(() => coloursIn(Buffer.from('PNG and so on, but long enough to have a head')), /not a BMP/);
});

test('the calculator is a nudge or is put away, as the settings say', () => {
  const start = Date.now();
  const withMode = (settings: object) => {
    const state = cleanState(savedState('xcalc', settings), defaultPersistedState(), start);
    const { session } = restoreSession(savedSession('Write the report', 'xcalc'), start);
    assert.ok(session);
    return evaluateTick(session, state.settings, {
      processName: 'xcalc.exe', windowTitle: '', exePath: '', isSelf: false, idleSeconds: 0, timestamp: start + 1000, sees: 'titles',
    }, start + 1000).shieldIntercept;
  };
  assert.ok(withMode({}), 'pop_OUT comes with Instant Shield: the calculator is not there to be found');
  assert.equal(withMode({ blockMode: 'nudge' }), null);
});

test('a window counts only if it can be seen', () => {
  const text = (state: string) => `
xwininfo: Window id: 0x1400003 "pop_OUT Pet"

  Absolute upper-left X:  1112
  Absolute upper-left Y:  -4
  Relative upper-left X:  0
  Width: 152
  Height: 174
  Depth: 32
  Map State: ${state}
`;
  assert.deepEqual(parseWindow('20971523', text('IsViewable')), { id: '20971523', x: 1112, y: -4, width: 152, height: 174 });
  assert.equal(parseWindow('20971523', text('IsUnMapped')), null);
  assert.equal(parseWindow('1', ''), null);
});

test('the pet is at home only whole and in its corner', () => {
  // GitHub's Linux, without a panel. The unit test of overlay.rs has the same place.
  const free = { x: 0, y: 0, width: 1280, height: 800 };
  const home = { x: 1156, y: 654, width: 104, height: 126 };
  assert.equal(isAtHome(home, free), true);
  assert.equal(isAtHome({ ...home, width: 200, height: 200 }, free), false, 'as GTK made it, with the pet off the screen');
  for (const [where, place] of Object.entries({
    'where it speaks': { x: 588, y: 8 }, 'the way in': { x: 1160, y: 8 }, 'another corner': { x: 20, y: 654 }, 'a bit off': { x: 1156, y: 655 },
  })) assert.equal(isAtHome({ ...home, ...place }, free), false, where);

  // GitHub's Mac, under its menu bar, with a Dock that got 2 lower when it had more icons.
  const mac = { x: 0, y: 24, width: 1024, height: 685 };
  const onTheMac = { x: 900, y: 563, width: 104, height: 126 };
  assert.equal(isAtHome(onTheMac, mac), true);
  assert.equal(isAtHome(onTheMac, { ...mac, height: 687 }), false);
  assert.equal(isAtHome(onTheMac, { ...mac, height: 687 }, 8), true);
  assert.equal(isAtHome({ ...onTheMac, y: 539 }, mac, 8), false, 'the menu bar counted twice');
});

test('it reads the windows of sway, wherever they hang', () => {
  const leaf = { pid: 7, rect: { width: 376, height: 413 }, visible: true };
  const tree = {
    name: 'root', nodes: [{
      name: 'HEADLESS-1', nodes: [{
        name: '1',
        nodes: [{ ...leaf, name: 'sleep', app_id: 'foot', focused: true }],
        floating_nodes: [{ ...leaf, name: 'pop_OUT Pet', app_id: null, window_properties: { class: 'Pop-out-desktop' } }],
      }],
    }],
  };
  assert.deepEqual(windowsIn(tree).map((win) => [win.app, win.title, win.width, win.focused]), [
    ['foot', 'sleep', 376, true], ['Pop-out-desktop', 'pop_OUT Pet', 376, false],
  ]);
});

test('it knows the programs that pop_OUT starts, and their connections from everybody else\'s', () => {
  assert.deepEqual(family(10, '    1     0\n   10     1\n   11    10\n   12    11\n   20     1\n'), [10, 11, 12]);
  const lsof = [
    'COMMAND   PID   USER   FD   TYPE DEVICE SIZE/OFF NODE NAME',
    'WebKitNet  12 runner   20u  IPv4  99999      0t0  TCP 10.0.0.1:5000->93.184.216.34:443 (ESTABLISHED)',
    'node      120 runner   21u  IPv4  99998      0t0  TCP 127.0.0.1:4000 (LISTEN)',
  ].join('\n');
  assert.deepEqual(connections(lsof, [10, 11, 12]).length, 1);
  assert.deepEqual(connections(lsof, [10, 11]), []);
});

test('it reads memory and processor time', () => {
  assert.equal(memoryMb('55d0-7ffc ---p 00000000 00:00 0 [rollup]\nRss:  204800 kB\nPss:  102400 kB\nPss_Anon: 5 kB\n'), 100);
  assert.equal(memoryMb(''), 0);
  assert.equal(cpuSeconds('42 (Web (x) 1) S 1 42 42 0 -1 4194304 900 0 0 0 250 50 0 0 20 0 9 0 1 2 3'), 3);
  assert.equal(processorSeconds('  0:01.50\n  1:02:03\n'), 1.5 + 3723);
});
