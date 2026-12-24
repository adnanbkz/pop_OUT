import assert from 'node:assert/strict';
import test from 'node:test';
import { readNetLog, readWindowsLog, socketOwner } from './smoke/witnesses.mjs';

// The real log of a browser has thousands of lines like these. The numbers of the kinds change with each version.
const KINDS = ['URL_REQUEST_START_JOB', 'CORS_REQUEST', 'HOST_RESOLVER_MANAGER_REQUEST', 'HOST_RESOLVER_MANAGER_JOB', 'HOST_RESOLVER_SYSTEM_TASK', 'DNS_TRANSACTION', 'TCP_CONNECT_ATTEMPT', 'UDP_CONNECT', 'UDP_BYTES_SENT'];
const [BEGIN, END] = [1, 2];
const at = (kind: string, params: object, { phase = BEGIN, id = 1, time = '1000' } = {}) => ({ type: KINDS.indexOf(kind), phase, source: { id }, time, params });

function netLog(events: object[], kinds = KINDS): string {
  const constants = {
    logEventTypes: Object.fromEntries(kinds.map((kind, i) => [kind, i])),
    logEventPhase: { PHASE_NONE: 0, PHASE_BEGIN: BEGIN, PHASE_END: END },
    clientInfo: { command_line: 'msedgewebview2.exe --remote-debugging-port=5000 ' },
  };
  return `{"constants": ${JSON.stringify(constants)},\n"events": [\n${events.map((e) => JSON.stringify(e)).join(',\n')}],\n"polledData": {}}\n`;
}

const QUIET = [
  at('CORS_REQUEST', { url: 'http://tauri.localhost/app.js' }),
  at('CORS_REQUEST', { url: 'http://ipc.localhost/load_state' }),
  // The way in for tauri.localhost: with the app's options, no name leads anywhere.
  at('HOST_RESOLVER_MANAGER_REQUEST', { host: 'http://~notfound' }),
  at('HOST_RESOLVER_MANAGER_REQUEST', { net_error: -105 }, { phase: END }),
  // "Is there IPv6?": Windows says no, and nothing is sent.
  at('UDP_CONNECT', { address: '[2603:1020:201:10::10f]:443' }, { id: 7 }),
  at('UDP_CONNECT', { net_error: -109 }, { id: 7, phase: END }),
];

test('a browser that stays at home has nothing to declare', () => {
  const seen = readNetLog(netLog(QUIET));
  assert.deepEqual(seen.out, []);
  assert.deepEqual(seen.silent, ['[2603:1020:201:10::10f]:443']);
  assert.equal(seen.own, 2);
  assert.equal(seen.whole, true);
});

test('every way out of the browser is told', () => {
  const out = (kind: string, params: object) => readNetLog(netLog([...QUIET, at(kind, params, { id: 7, time: '61400' })])).out;
  // Without what follows "?", which can hold a number that identifies the computer.
  assert.deepEqual(out('URL_REQUEST_START_JOB', { method: 'GET', url: 'https://config.edge.skype.com/config/v1?clientid=42' }), ['asked for https://config.edge.skype.com/config/v1 (60 s after it started)']);
  assert.deepEqual(out('CORS_REQUEST', { url: 'http://tauri.localhost.example.com/' }), ['asked for http://tauri.localhost.example.com/ (60 s after it started)']);
  assert.deepEqual(out('HOST_RESOLVER_MANAGER_REQUEST', { host: 'wpad:80' }), ['looked for wpad (60 s after it started)']);
  assert.deepEqual(out('HOST_RESOLVER_MANAGER_JOB', {}), ['really looked up a name (HOST_RESOLVER_MANAGER_JOB) (60 s after it started)']);
  assert.deepEqual(out('TCP_CONNECT_ATTEMPT', { address: '127.0.0.1:80' }), ['TCP to 127.0.0.1:80 (60 s after it started)']);
  assert.deepEqual(out('UDP_BYTES_SENT', { byte_count: 40 }), ['sent something by UDP to [2603:1020:201:10::10f]:443 (60 s after it started)']);
});

test('the log of a browser that was killed is read up to its last whole line', () => {
  const text = netLog([...QUIET, at('TCP_CONNECT_ATTEMPT', { address: '1.2.3.4:443' }), at('CORS_REQUEST', { url: 'http://ipc.localhost/a' })]);
  const seen = readNetLog(text.slice(0, text.lastIndexOf('ipc.localhost')));
  assert.equal(seen.whole, false);
  assert.deepEqual(seen.out, ['TCP to 1.2.3.4:443 (0 s after it started)']);
});

test('a log that cannot be understood is an error, not a quiet browser', () => {
  assert.throws(() => readNetLog(''));
  assert.throws(() => readNetLog('{"constants": {'));
  assert.throws(() => readNetLog(netLog(QUIET, KINDS.map((k) => (k === 'TCP_CONNECT_ATTEMPT' ? 'TCP_TRY' : k)))), /TCP_CONNECT_ATTEMPT/);
});

const EXE = 'C:\\Users\\somebody\\AppData\\Local\\pop_OUT\\pop-out-windows.exe';
const event = (id: number, fields: Record<string, string | number>) =>
  `<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System><EventID>${id}</EventID></System><EventData>${Object.entries(fields)
    .map(([name, value]) => `<Data Name='${name}'>${value}</Data>`)
    .join('')}</EventData></Event>`;
const started = (pid: number, by: number, file: string) => event(4688, { NewProcessId: `0x${pid.toString(16)}`, NewProcessName: file, ProcessId: `0x${by.toString(16)}` });
const connected = (pid: number, file: string, to: string, port: number, more = {}) =>
  event(5156, { ProcessID: pid, Application: `\\device\\harddiskvolume3\\${file}`, SourceAddress: '10.0.0.4', SourcePort: 50_000, DestAddress: to, DestPort: port, Protocol: 6, ...more });
const WEBVIEW = 'msedgewebview2.exe';

test("in the log of Windows, the app is followed through everything it starts, and nobody else's traffic counts", () => {
  const xml = [
    started(100, 4, 'C:\\Other\\other.exe'),
    started(200, 4, EXE),
    started(300, 200, `C:\\Edge\\${WEBVIEW}`),
    started(400, 300, `C:\\Edge\\${WEBVIEW}`),
    started(500, 100, `C:\\Edge\\${WEBVIEW}`),
    connected(300, WEBVIEW, '127.0.0.1', 50_001, { SourceAddress: '127.0.0.1', SourcePort: 9222 }),
    connected(400, WEBVIEW, '1.2.3.4', 443),
    connected(500, WEBVIEW, '5.6.7.8', 443),
    connected(100, 'other.exe', '5.6.7.8', 443),
    connected(300, WEBVIEW, '::1', 80, { SourceAddress: '::1' }),
    connected(200, 'pop-out-windows.exe', '2603::1', 443, { Protocol: 17 }),
    // The number of a program that ended goes to another one.
    started(400, 100, `C:\\Edge\\${WEBVIEW}`),
    connected(400, WEBVIEW, '9.9.9.9', 443),
  ].join('\n');
  const seen = readWindowsLog(xml, EXE, [9222]);
  assert.equal(seen.starts, 1);
  assert.deepEqual([...seen.heard], [9222]);
  assert.deepEqual(
    seen.found.map((f) => f.line),
    [`${WEBVIEW} TCP 10.0.0.4 -> 1.2.3.4:443`, `${WEBVIEW} TCP ::1 -> ::1:80`, 'pop-out-windows.exe UDP 10.0.0.4 -> 2603::1:443'],
  );
  assert.equal(seen.found[2].to, '[2603::1]:443', 'written as in the log of the browser');
});

test('a log of Windows about other programs says nothing about the app', () => {
  const seen = readWindowsLog(connected(100, 'other.exe', '5.6.7.8', 443), EXE, [9222]);
  assert.deepEqual([seen.events, seen.starts, seen.heard.size, seen.found.length], [1, 0, 0, 0]);
});

test('an open socket is only blamed on the app if its owner is still the app, or its own WebView2', () => {
  const folder = 'C:\\Users\\somebody\\AppData\\Local\\Temp\\pop-out-smoke-work-1\\webview';
  const part = (options: string) => ({ file: `C:\\Edge\\${WEBVIEW}`, options: `"C:\\Edge\\${WEBVIEW}" ${options}` });
  const owner = (is: object | undefined, was = 'WebView2') => socketOwner(is, was, EXE, folder);
  assert.equal(owner({ file: EXE.toUpperCase(), options: EXE }, 'the app'), 'the app');
  assert.equal(owner(part(`--embedded-browser-webview=1 --user-data-dir="${folder}\\EBWebView" --lang=es`)), 'WebView2 (browser)');
  // The one that nobody expected: its folder comes without quotes.
  assert.equal(owner(part(`--type=crashpad-handler --user-data-dir=${folder}\\EBWebView /prefetch:4`)), 'WebView2 (crashpad-handler)');
  assert.equal(owner(part(`--type=utility --utility-sub-type=network.mojom.NetworkService --user-data-dir="${folder}\\EBWebView"`)), 'WebView2 (utility network.mojom.NetworkService)');
  // Windows gave the number to somebody else: another app's WebView2, or any other program.
  assert.equal(owner(part('--type=utility --user-data-dir="C:\\Users\\somebody\\AppData\\Local\\Other\\EBWebView"')), null);
  assert.equal(owner({ file: 'C:\\Other\\other.exe', options: `other.exe ${folder}\\EBWebView` }), null);
  assert.equal(owner({ file: 'C:\\Other\\other.exe', options: null }, 'the app'), null);
  // Nobody to ask is no proof that it was somebody else.
  assert.equal(owner(undefined), 'WebView2 (it has ended)');
});
