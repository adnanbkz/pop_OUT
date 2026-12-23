// pop_OUT promises that nothing leaves your computer. These tests keep that promise from being broken
// by accident in the Linux app: a network call, a looser security policy, a new window permission,
// an HTTP crate or an updater fails here.
//
// If one fails, ask first whether the feature can work without it. If it really can't, add it to the
// lists below with a reason, and update docs/PRIVACY.md. The lists are exact, so an entry nothing
// needs any more fails too.
//
// The guards look for mistakes, not for someone hiding code on purpose ('htt' + 'ps://').
// extension/ and windows/ have a privacy test of their own: each app is built and tested by itself.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const app = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, app), 'utf8');
const filesIn = (dir, type) => readdirSync(new URL(dir, app), { recursive: true })
  .map((file) => `${dir}${file.replaceAll('\\', '/')}`)
  .filter((file) => type.test(file))
  .sort();

// ---------- what is allowed today, and why ----------

// The web view refuses anything not listed here.
const CSP = {
  'default-src': ["'none'"], // whatever isn't listed below is refused
  'script-src': ["'self'"], // only the app's own scripts, none written inside a page
  'style-src': ["'self'"],
  'img-src': ["'self'", 'data:'], // app icons, read from this computer
  // Tauri's channel between the window and the app's own Rust code. Despite its look, the address is
  // answered inside the app and never reaches the network.
  'connect-src': ['ipc:', 'http://ipc.localhost'],
};

// What the window may ask Tauri for, besides the app's own commands.
const WINDOW_PERMISSIONS = [
  'core:event:allow-listen', // hear about the active app and waking from sleep
  'core:event:allow-unlisten',
  'core:window:allow-set-title', // the time left
  'core:window:allow-request-user-attention', // flag the window on a nudge
  'core:window:allow-destroy', // close once the session is saved
];

// HTTP crates that Cargo.lock lists, and the crates that bring them. Tauri only uses reqwest on Android
// and iOS, but a lock file covers every system: none of these is compiled into the Linux app. Check with
// `cargo tree --locked --target x86_64-unknown-linux-gnu -i reqwest`, which must print nothing.
const LOCKED_HTTP_CRATES = {
  reqwest: ['tauri'],
  hyper: ['hyper-util', 'reqwest'],
  'hyper-util': ['reqwest'],
};

// ---------- the guards: the window's code ----------

const NETWORK_CODE = new RegExp([
  // Browser functions that go online, or that load code from an address.
  String.raw`\b(?:fetch|fetchLater|XMLHttpRequest|WebSocket|WebSocketStream|WebTransport|EventSource|sendBeacon|RTCPeerConnection|importScripts|Worker|SharedWorker)\b`,
  // Web addresses, with or without "https:".
  String.raw`\b(?:https?|wss?|ftp):\/\/[^\s"'\`<>)]*`,
  String.raw`["'\`(=]\s*\/\/[\w[][^\s"'\`<>)]*`,
  // Code that isn't a file next to this one, and Tauri plugins called by name.
  String.raw`\bfrom\s*["'](?!\.\.?\/)[^"']*["']`,
  String.raw`\bimport\s*["'](?!\.\.?\/)[^"']*["']`,
  String.raw`\bimport\s*\(\s*(?!["']\.\.?\/)[^)]*\)?`,
  String.raw`["'\`]plugin:[^"'\`]*`,
].join('|'), 'g');

// Whole-line comments don't count. Anything after code on a line is still read, to never skip code.
const networkUse = (code) => [...code.replace(/^\s*\/\/.*$/gm, '').matchAll(NETWORK_CODE)].map(([found]) => found);

// ---------- the guards: Tauri's settings ----------

const parseCsp = (csp) => Object.fromEntries(csp.split(';').map((part) => part.trim().split(/\s+/))
  .filter(([name]) => name).map(([name, ...sources]) => [name, sources]));

function configProblems(conf) {
  const problems = [];
  const csp = parseCsp(conf.app?.security?.csp ?? '');
  for (const name of new Set([...Object.keys(CSP), ...Object.keys(csp)])) {
    if (csp[name]?.join(' ') !== CSP[name]?.join(' ')) problems.push(`csp ${name}: ${csp[name]?.join(' ') ?? 'missing'}`);
  }
  // Others here can weaken the policy, open files or add permissions outside capabilities/.
  for (const key of Object.keys(conf.app?.security ?? {})) if (key !== 'csp') problems.push(`security.${key}`);
  // The window must show the packaged pages, never a site.
  if (conf.build?.devUrl) problems.push('build.devUrl');
  if (/:\/\//.test(conf.build?.frontendDist ?? '')) problems.push('build.frontendDist');
  for (const window of conf.app?.windows ?? []) {
    if (!/^[\w-]+\.html$/.test(window.url ?? 'index.html')) problems.push(`window: ${window.url}`);
  }
  // The updater keeps its server address here. This app has no plugins.
  for (const name of Object.keys(conf.plugins ?? {})) problems.push(`plugins.${name}`);
  if (conf.bundle?.createUpdaterArtifacts) problems.push('bundle.createUpdaterArtifacts');
  return problems;
}

function capabilityProblems(capability) {
  const names = capability.permissions.map((permission) => permission.identifier ?? permission);
  return [
    ...names.filter((name) => !WINDOW_PERMISSIONS.includes(name)).map((name) => `permission ${name}`),
    ...WINDOW_PERMISSIONS.filter((name) => !names.includes(name)).map((name) => `permission ${name} is gone: take it off the list`),
    ...(capability.remote ? ['remote: a web site could use these permissions'] : []),
  ];
}

// ---------- the guards: Rust ----------

// HTTP, WebSocket and mail clients, TLS libraries, and the telemetry services with a crate of their own.
const NETWORK_CRATE = /^(?:reqwest|hyper|hyper-util|ureq|curl|curl-sys|isahc|surf|attohttpc|minreq|awc|h2|h3|quinn|tungstenite|tokio-tungstenite|async-tungstenite|websocket|ws|lettre|rustls|native-tls|openssl|openssl-sys|libp2p|sentry|posthog-rs|opentelemetry-otlp|self_update)$/;

// The crates Cargo.toml asks for by name, in any of its dependency tables.
function cargoProblems(toml) {
  const problems = [];
  let inTable = false;
  for (const line of toml.split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue;
    const table = /^\[(.+)\]\s*$/.exec(line)?.[1];
    if (table) inTable = /(?:^|\.)(?:dev-|build-)?dependencies$/.test(table);
    const alone = /(?:^|\.)(?:dev-|build-)?dependencies\.["']?([\w-]+)["']?$/.exec(table ?? '')?.[1];
    // package = "…" gives a crate another name: check the real one too.
    const names = [alone, inTable && /^([\w-]+)(?:\.\w+)?\s*=/.exec(line)?.[1], /\bpackage\s*=\s*"([^"]+)"/.exec(line)?.[1]];
    for (const name of names) if (name && (NETWORK_CRATE.test(name) || name.startsWith('tauri-plugin-'))) problems.push(name);
  }
  return problems;
}

// HTTP crates in Cargo.lock that something new brings in, and any Tauri plugin.
function lockProblems(lock) {
  const packages = lock.replace(/\r/g, '').split('[[package]]').slice(1).map((block) => ({
    name: /^name = "(.+)"$/m.exec(block)[1],
    needs: [...(/^dependencies = \[([\s\S]*?)^\]/m.exec(block)?.[1] ?? '').matchAll(/"([^" ]+)/g)].map((match) => match[1]),
  }));
  const problems = packages.filter(({ name }) => name.startsWith('tauri-plugin-')).map(({ name }) => `plugin ${name}`);
  for (const { name } of packages.filter((pkg) => NETWORK_CRATE.test(pkg.name))) {
    for (const user of packages.filter((pkg) => pkg.needs.includes(name))) {
      if (!LOCKED_HTTP_CRATES[name]?.includes(user.name)) problems.push(`${user.name} uses ${name}`);
    }
  }
  return problems;
}

// Network sockets, download tools and web addresses. D-Bus and Wayland use local sockets of the system.
const RUST_NETWORK = /\b(?:TcpStream|TcpListener|UdpSocket|ToSocketAddrs)\b|"(?:curl|wget|nc|xdg-open)"|\b(?:https?|wss?|ftp):\/\/[^\s"]*/g;

const rustNetworkUse = (code) => [...code.replace(/^\s*\/\/.*$/gm, '').matchAll(RUST_NETWORK)].map(([found]) => found);

// Crates written in this repo that end up inside the app: Cargo.lock names no "source" for them.
// They live in crates/<name>, and their code has to keep the promise too.
const localCrates = (lock) => lock.replace(/\r/g, '').split('[[package]]').slice(1)
  .filter((block) => !/^source = /m.test(block))
  .map((block) => /^name = "(.+)"$/m.exec(block)[1])
  .filter((name) => name !== 'pop-out-desktop');

// ---------- the app as it is ----------

test('the window code, page and styles go online nowhere', () => {
  const files = filesIn('ui/', /\.(mjs|js|html|css|json|svg)$/);
  for (const file of ['ui/app.mjs', 'ui/index.html', 'ui/style.css']) assert.ok(files.includes(file), `the scan reads ${file}`);
  assert.deepEqual(files.flatMap((file) => networkUse(read(file)).map((found) => `${file}: ${found}`)), []);
});

test('no npm package ships inside the app', () => {
  assert.equal(JSON.parse(read('package.json')).dependencies, undefined, 'devDependencies only build it');
});

test('the web view refuses every web address, and there is no updater', () => {
  assert.deepEqual(configProblems(JSON.parse(read('src-tauri/tauri.conf.json'))), []);
  // Tauri merges tauri.linux.conf.json over this one, and reads other formats: they would need the same check.
  const settings = readdirSync(new URL('src-tauri/', app)).filter((file) => /^tauri\..*(?:json5?|toml)$/i.test(file));
  assert.deepEqual(settings, ['tauri.conf.json']);
});

test('the window has exactly the listed Tauri permissions', () => {
  assert.deepEqual(readdirSync(new URL('src-tauri/capabilities/', app)), ['main.json'], 'a new file needs its own list here');
  assert.deepEqual(capabilityProblems(JSON.parse(read('src-tauri/capabilities/main.json'))), []);
});

test('no HTTP crate and no plugin is built into the app', () => {
  const toml = read('src-tauri/Cargo.toml');
  assert.match(toml, /^\[dependencies\]\r?$/m, 'the scan reads the real tables');
  assert.deepEqual(cargoProblems(toml), []);
  const lock = read('src-tauri/Cargo.lock');
  assert.deepEqual(lockProblems(lock), []);
  for (const name of Object.keys(LOCKED_HTTP_CRATES)) assert.ok(lock.includes(`name = "${name}"`), `${name} is gone: take it off the list`);
});

test('the Rust code opens no network connection', () => {
  const shared = localCrates(read('src-tauri/Cargo.lock')).map((name) => `../crates/${name}/`);
  const files = ['src-tauri/', ...shared].flatMap((crate) => [
    ...filesIn(`${crate}src/`, /\.rs$/),
    ...readdirSync(new URL(crate, app)).filter((file) => file === 'build.rs').map((file) => `${crate}${file}`),
  ]);
  assert.ok(files.includes('src-tauri/src/main.rs') && files.includes('src-tauri/build.rs'), 'the scan reads the real code');
  assert.deepEqual(shared.flatMap((crate) => cargoProblems(read(`${crate}Cargo.toml`))), []);
  assert.deepEqual(files.flatMap((file) => rustNetworkUse(read(file)).map((found) => `${file}: ${found}`)), []);
});

// ---------- the guards really catch it: small bad examples ----------

test('the code guard catches each way of going online', () => {
  const bad = [
    "fetch('/stats')",
    "window['fetch'](url)",
    'new XMLHttpRequest()',
    'new WebSocket(url)',
    'new EventSource(url)',
    'navigator.sendBeacon(url, data)',
    'new Worker(url)',
    "image.src = 'https://example.com/pixel.gif'",
    'image.src = `https://example.com/?app=${name}`',
    "import posthog from 'posthog-js'",
    "import 'posthog-js'",
    "await import('https://example.com/a.js')",
    'await import(url)',
    "invoke('plugin:http|fetch', { url })",
    '<script src="//example.com/a.js"></script>',
    '<script src=//example.com/a.js></script>',
    '<link rel="stylesheet" href="https://example.com/a.css">',
    "@import url('//example.com/a.css');",
    '@font-face { src: url(//example.com/a.woff2) }',
  ];
  for (const code of bad) assert.notDeepEqual(networkUse(code), [], code);
  const good = [
    '  // fetch() is explained at https://example.com',
    "import { fill } from './i18n.mjs'; await import('./stats.mjs')",
    "const prefetch = 1; // a comment after code",
    '<script type="module" src="app.mjs"></script>',
    '.pip { background: url(pip-sprites.png) }',
  ];
  for (const code of good) assert.deepEqual(networkUse(code), [], code);
});

test('the settings guard catches a looser policy, a remote page and an updater', () => {
  const change = (edit) => {
    const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
    edit(conf);
    return configProblems(conf);
  };
  const withCsp = (from, to) => change((c) => (c.app.security.csp = c.app.security.csp.replace(from, to)));
  // Looks like Tauri's own address, but is somebody's site.
  assert.deepEqual(withCsp('http://ipc.localhost', 'http://ipc.localhost.example.com'), ['csp connect-src: ipc: http://ipc.localhost.example.com']);
  assert.deepEqual(withCsp("script-src 'self'", "script-src 'self' https:"), ["csp script-src: 'self' https:"]);
  assert.deepEqual(withCsp("default-src 'none'; ", ''), ['csp default-src: missing']);
  assert.equal(change((c) => (c.app.security.csp = null)).length, Object.keys(CSP).length);
  assert.deepEqual(change((c) => (c.app.security.dangerousDisableAssetCspModification = true)), ['security.dangerousDisableAssetCspModification']);
  assert.deepEqual(change((c) => (c.build.frontendDist = 'https://example.com')), ['build.frontendDist']);
  assert.deepEqual(change((c) => (c.app.windows[0].url = 'https://example.com')), ['window: https://example.com']);
  assert.deepEqual(change((c) => (c.plugins = { updater: { endpoints: ['https://example.com'] } })), ['plugins.updater']);
});

test('the permission guard catches a new permission and a remote site', () => {
  const base = JSON.parse(read('src-tauri/capabilities/main.json'));
  const http = { identifier: 'http:default', allow: [{ url: 'https://example.com' }] };
  assert.deepEqual(capabilityProblems({ ...base, permissions: [...base.permissions, http] }), ['permission http:default']);
  assert.equal(capabilityProblems({ ...base, remote: { urls: ['https://example.com'] } }).length, 1);
  assert.equal(capabilityProblems({ ...base, permissions: base.permissions.slice(1) }).length, 1);
});

test('the crate guard catches HTTP crates and plugins', () => {
  const toml = [
    '[dependencies]', 'serde = "1"', 'ureq = "3"', 'net = { package = "reqwest", version = "0.12" }', '# hyper = "1"',
    '[dependencies.curl]', 'version = "0.4"',
    '[target.\'cfg(target_os = "linux")\'.dependencies]', 'tauri-plugin-updater = "2"', 'dbus = "0.9"',
    '[features]', 'ws = []',
  ].join('\r\n');
  assert.deepEqual(cargoProblems(toml), ['ureq', 'reqwest', 'curl', 'tauri-plugin-updater']);

  const entry = (name, needs) => `[[package]]\r\nname = "${name}"\r\nversion = "1.0.0"\r\ndependencies = [\r\n${needs.map((need) => ` "${need}",\r\n`).join('')}]\r\n`;
  const lock = [
    entry('tauri', ['reqwest', 'serde']), entry('some-helper', ['reqwest 0.12.0']), entry('reqwest', ['hyper']),
    entry('hyper', []), entry('tauri-plugin-http', []),
  ].join('\r\n');
  assert.deepEqual(lockProblems(lock), ['plugin tauri-plugin-http', 'some-helper uses reqwest']);
});

test("the Rust guard also reads this repo's own crates once the app uses them", () => {
  const entry = (name, source = '') => `[[package]]\r\nname = "${name}"\r\nversion = "1.0.0"\r\n${source}`;
  const downloaded = 'source = "registry+https://github.com/rust-lang/crates.io-index"\r\n';
  assert.deepEqual(localCrates([entry('pop-out-desktop'), entry('popout-pets'), entry('serde', downloaded)].join('\r\n')), ['popout-pets']);
});

test('the Rust guard catches sockets, download tools and web addresses', () => {
  const bad = ['TcpStream::connect(addr)', 'std::net::UdpSocket::bind(a)', 'Command::new("curl")', 'let u = "https://example.com";'];
  for (const code of bad) assert.equal(rustNetworkUse(code).length, 1, code);
  const good = ['use std::os::unix::net::UnixStream;', '  // see https://example.com', 'Connection::new_session()'];
  for (const code of good) assert.deepEqual(rustNetworkUse(code), [], code);
});
