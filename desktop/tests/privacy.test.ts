// pop_OUT promises that nothing leaves your computer. These tests keep that promise from being broken
// by accident in the app for Windows, Linux and macOS: a network call, a looser security policy, a new
// window permission, an HTTP crate or an updater fails here.
//
// If one fails, ask first whether the feature can work without it. If it really can't, add it to the
// lists below with a reason, and update docs/PRIVACY.md. The lists are exact, so an entry nothing
// needs any more fails too.
//
// The guards look for mistakes, not for someone hiding code on purpose ('htt' + 'ps://').
// extension/ has a privacy test of its own: each app is built and tested by itself.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { commonSettings, merge, ownSettings, settingsOf, SYSTEMS, type System } from './tauri-settings.ts';

const app = fileURLToPath(new URL('../', import.meta.url));

// ---------- what is allowed today, and why ----------

/** The only places in src/ that use a network function or write a web address. None goes online. */
const CODE_EXCEPTIONS = [
  { file: 'src/shared/brain.ts', code: 'fetch(`voices/${l}.json`)', why: 'reads what the pets say, packaged with the app' },
  { file: 'src/ui/app-state.ts', code: 'fetch(path)', why: 'reads the picture of the pet and where its head is, to put its clothes on, packaged with the app' },
  { file: 'src/ui/app.ts', code: "fetch('popout.wasm')", why: 'reads the shared rules (crates/popout-core), packaged with the app' },
  { file: 'src/ui/app.ts', code: "fetch('art/pets.json')", why: 'reads the list of pets packaged with the app' },
];

/** The packages the window's code may import: the bridge to the app's own Rust side, and nothing else. */
const PACKAGES: Record<string, string> = {
  '@tauri-apps/api': "calls the app's own Rust commands, on this computer",
};

/** The web view refuses anything not listed here. No entry names a web address. */
const CSP: Record<string, string[]> = {
  'default-src': ["'none'"], // whatever isn't listed below is refused
  // Only the app's own scripts, none written inside a page. Despite its name, 'wasm-unsafe-eval' does not
  // allow eval(): it lets the app start popout.wasm, its rules. Without 'unsafe-eval', text never runs as code.
  'script-src': ["'self'", "'wasm-unsafe-eval'"],
  'style-src': ["'self'", "'unsafe-inline'"], // pets are animated with style attributes
  // Imported pets are data: pictures. Nothing uses blob: today; it can only name data already in the app.
  'img-src': ["'self'", 'data:', 'blob:'],
  'font-src': ["'self'"], // the pixel fonts packaged with the app
  // The pets and what they say, packaged with the app, and Tauri's own channel between the window and the
  // app's Rust part: a made-up address that the web view answers inside the app and never leaves it.
  'connect-src': ["'self'", 'ipc:', 'http://ipc.localhost'],
};

/** What the windows may ask Tauri for, besides the app's own commands. */
const WINDOW_PERMISSIONS = [
  'core:default', // Tauri's basics: events, window size and position, app version
  'core:event:default', // messages between the main window, the pet and Rust
  'core:window:allow-close', // the app draws its own title bar, so it needs its buttons and dragging
  'core:window:allow-hide',
  'core:window:allow-show',
  'core:window:allow-minimize',
  'core:window:allow-set-focus',
  'core:window:allow-start-dragging',
];

const TAURI_PLUGINS: Record<string, string> = {
  'tauri-plugin-single-instance': 'keeps one pop_OUT open at a time, on this computer: a mutex and a window message (Windows), the session\'s message bus (Linux), a socket file (macOS)',
};

/**
 * HTTP crates that Cargo.lock lists, and the crates that bring them. Tauri only uses reqwest on Android
 * and iOS, but a lock file covers every system: none of these is compiled into the app. Check with
 * `cargo tree --locked --target <system> -i reqwest`, which must print nothing for x86_64-pc-windows-msvc,
 * x86_64-unknown-linux-gnu and aarch64-apple-darwin.
 */
const LOCKED_HTTP_CRATES: Record<string, string[]> = {
  reqwest: ['tauri'],
  hyper: ['hyper-util', 'reqwest'],
  'hyper-util': ['reqwest'],
};

// ---------- the guards: the window's code ----------

/** Browser functions that go online, or that load code from an address. */
const NETWORK_NAMES = new Set([
  'fetch', 'fetchLater', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'WebTransport', 'EventSource',
  'sendBeacon', 'RTCPeerConnection', 'importScripts', 'Worker', 'SharedWorker',
  'require', // loads an npm package
]);

/** A web address, also without "https:" (//example.com), alone or inside a piece of HTML or CSS. */
const REMOTE = /\b(?:https?|wss?|ftp):\/\/|(?:^|["'(=])\s*\/\/(?:[\w[]|$)/i;

/** Every kind of script esbuild would bundle, not only today's .ts files. */
const SCRIPT = /\.[cm]?[jt]sx?$/;

/** Every network function, web address and unlisted npm package in a script. Comments don't count. */
function networkUse(code: string): string[] {
  const source = ts.createSourceFile('file.ts', code, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const report = (node: ts.Node) => found.push(node.getText(source).replace(/\s+/g, ' '));

  /** The whole call around a name: fetch(url) for fetch, new WebSocket(url) for WebSocket. */
  const callAround = (name: ts.Node): ts.Node => {
    let node = name;
    while (ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) node = node.parent;
    const { parent } = node;
    return (ts.isCallExpression(parent) || ts.isNewExpression(parent)) && parent.expression === node ? parent : node;
  };
  const allowedImport = (from: ts.Node | undefined) => {
    const name = from && ts.isStringLiteralLike(from) ? from.text : '';
    return /^\.\.?\//.test(name) || Object.keys(PACKAGES).some((pkg) => name === pkg || name.startsWith(`${pkg}/`));
  };
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && NETWORK_NAMES.has(node.text)) report(callAround(node));
    // "plugin:http|fetch" is how a window calls a Tauri plugin without importing its package.
    if (ts.isStringLiteralLike(node) && (REMOTE.test(node.text) || NETWORK_NAMES.has(node.text) || /^plugin:/.test(node.text))) report(node);
    if (ts.isTemplateExpression(node) && [node.head, ...node.templateSpans.map((s) => s.literal)].some((part) => REMOTE.test(part.text))) report(node);
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && !allowedImport(node.moduleSpecifier)) report(node);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && !allowedImport(node.arguments[0])) report(node);
    if (ts.isExternalModuleReference(node)) report(node); // import x = require('…')
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** Addresses in a page, style sheet or JSON file that don't point to a file packaged next to it. */
function remoteLinks(text: string): string[] {
  const links = [
    ...[...text.matchAll(/\b(?:src|href|srcset|action|formaction|poster|data|ping)\s*=\s*["']?([^"'\s>]*)/gi)].map((m) => m[1]),
    ...[...text.matchAll(/\burl\(\s*["']?([^"')]*)/gi)].map((m) => m[1]),
    ...[...text.matchAll(/@import\s+["']([^"']*)/gi)].map((m) => m[1]),
  ].filter((link) => /^\s*(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(link) && !/^data:/i.test(link));
  // Anywhere else too: a <meta> refresh, a script inside the page, a value in a JSON file.
  const addresses = [...text.matchAll(/(?:\b(?:https?|wss?|ftp):|(?<=["'(=]\s*))\/\/[\w[][^\s"'<>)]*/gi)].map((m) => m[0]);
  return [...new Set([...links, ...addresses])];
}

// ---------- the guards: Tauri's settings ----------

const parseCsp = (csp: string): Record<string, string[]> =>
  Object.fromEntries(csp.split(';').map((part) => part.trim().split(/\s+/)).filter(([name]) => name).map(([name, ...sources]) => [name, sources]));

/**
 * How WebView2, which draws the windows, is started. It is a whole Edge, and left alone it goes online
 * by itself: on its first start it asks Microsoft for its settings, with a number that identifies it, a
 * minute after each start it looks for new parts of itself, it looks for a proxy in the local network, and
 * when a part of it crashes it sends Microsoft a report, with a copy of some of that part's memory.
 */
const WEBVIEW_ARGS = [
  // Tauri's own two, repeated because custom options replace them. This one turns off SmartScreen's online checks.
  '--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection',
  '--autoplay-policy=no-user-gesture-required',
  '--disable-component-update',
  '--disable-background-networking',
  '--no-proxy-server',
  // And whatever is left finds nobody: no name leads to an address. The app's own pages do not need one.
  '--host-resolver-rules="MAP * ~NOTFOUND"',
  // Its crash reporter is another program, that none of the above reaches. This is what Microsoft's own option
  // for it (IsCustomCrashReportingEnabled, which Tauri has no setting for) puts here: a report stays on this computer.
  '--edge-webview-disable-crash-reporting=1',
].join(' ');

/** What the settings of a system open up beyond today's. */
function configProblems(conf: any, system: System): string[] {
  const problems: string[] = [];
  const csp = parseCsp(conf.app?.security?.csp ?? '');
  for (const name of new Set([...Object.keys(CSP), ...Object.keys(csp)])) {
    if (csp[name]?.join(' ') !== CSP[name]?.join(' ')) problems.push(`csp ${name}: ${csp[name]?.join(' ') ?? 'missing'}`);
  }
  // Others here can weaken the policy (dangerousDisableAssetCspModification), replace it while developing
  // (devCsp), open files (assetProtocol) or add permissions outside capabilities/ (capabilities).
  for (const key of Object.keys(conf.app?.security ?? {})) if (key !== 'csp') problems.push(`security.${key}`);
  // The window must show the packaged pages, never a site.
  if (conf.build?.devUrl) problems.push('build.devUrl');
  if (/:\/\//.test(conf.build?.frontendDist ?? '')) problems.push('build.frontendDist');
  for (const window of conf.app?.windows ?? []) {
    if (!/^[\w-]+\.html$/.test(window.url ?? 'index.html')) problems.push(`window ${window.label}: ${window.url}`);
    if (window.additionalBrowserArgs !== WEBVIEW_ARGS) problems.push(`window ${window.label}: additionalBrowserArgs`);
  }
  // The updater keeps its server address here. No plugin of this app needs settings.
  for (const name of Object.keys(conf.plugins ?? {})) problems.push(`plugins.${name}`);
  if (conf.bundle?.createUpdaterArtifacts) problems.push('bundle.createUpdaterArtifacts');
  // The one download there is, and the installer makes it, not the app: a PC without Microsoft's WebView2,
  // which draws the window, gets it from Microsoft. docs/PRIVACY.md says so.
  const webview = conf.bundle?.windows?.webviewInstallMode;
  if (system === 'windows' && JSON.stringify(webview) !== '{"type":"downloadBootstrapper"}') problems.push('bundle.windows.webviewInstallMode');
  // Linux packages can carry scripts that run as administrator. There is nothing for them to do.
  for (const [kind, linux] of Object.entries<any>(conf.bundle?.linux ?? {})) {
    for (const key of Object.keys(linux ?? {})) if (/Script$/.test(key)) problems.push(`bundle.linux.${kind}.${key}`);
  }
  // This one lets the window load a site without encryption on a Mac.
  if (conf.bundle?.macOS?.exceptionDomain) problems.push('bundle.macOS.exceptionDomain');
  return problems;
}

/**
 * What a system may have for itself: how it is packaged, and the name of the program. The windows, the
 * policy and the permissions are the same everywhere, so they stay in tauri.conf.json.
 */
const OWN_SETTINGS = ['$schema', 'bundle', 'mainBinaryName'];
const ownProblems = (own: object) => Object.keys(own).filter((key) => !OWN_SETTINGS.includes(key));

/** What a capability file allows beyond the list above, or no longer asks for. */
function capabilityProblems(capability: any): string[] {
  const names: string[] = capability.permissions.map((p: any) => (typeof p === 'string' ? p : p.identifier));
  return [
    ...names.filter((name) => !WINDOW_PERMISSIONS.includes(name)).map((name) => `permission ${name}`),
    ...WINDOW_PERMISSIONS.filter((name) => !names.includes(name)).map((name) => `permission ${name} is gone: take it off the list`),
    ...(capability.remote ? ['remote: a web site could use these permissions'] : []),
  ];
}

// ---------- the guards: Rust ----------

/** HTTP, WebSocket and mail clients, TLS libraries, and the telemetry services with a crate of their own. */
const NETWORK_CRATE =
  /^(?:reqwest|hyper|hyper-util|ureq|curl|curl-sys|isahc|surf|attohttpc|minreq|awc|h2|h3|quinn|tungstenite|tokio-tungstenite|async-tungstenite|websocket|ws|lettre|rustls|native-tls|openssl|openssl-sys|schannel|libp2p|sentry|posthog-rs|opentelemetry-otlp|self_update)$/;

/** The network libraries of Linux desktops and macOS. The web view brings its own, so only our tables are looked at. */
const SYSTEM_NETWORK_CRATE = /^(?:soup\d?(?:-sys)?|gio-sys|objc2-(?:network|cf-network))$/;

/** Crates named in any dependency table of a Cargo.toml, with the text of their entry. */
function directCrates(toml: string): { name: string; entry: string }[] {
  const crates: { name: string; entry: string }[] = [];
  // Entries can span lines ("features = [ … ]"), so each runs until the next entry or table.
  for (const [, table, body] of toml.replace(/\r/g, '').replace(/^\s*#.*$/gm, '').matchAll(/^\[([^\n]+)\]\n([\s\S]*?)(?=^\[|(?![\s\S]))/gm)) {
    const alone = /(?:^|\.)(?:dev-|build-)?dependencies\.["']?([\w-]+)["']?$/.exec(table);
    if (alone) crates.push({ name: alone[1], entry: body });
    else if (/(?:^|\.)(?:dev-|build-)?dependencies$/.test(table)) {
      for (const [entry, name] of body.matchAll(/^([\w-]+)(?:\.\w+)?\s*=[\s\S]*?(?=^[\w-]+(?:\.\w+)?\s*=|(?![\s\S]))/gm)) crates.push({ name, entry });
    }
  }
  // package = "…" gives a crate another name: check the real one.
  return crates.map(({ name, entry }) => ({ name: /\bpackage\s*=\s*"([^"]+)"/.exec(entry)?.[1] ?? name, entry }));
}

function cargoProblems(toml: string): string[] {
  return directCrates(toml).flatMap(({ name, entry }) => [
    ...(NETWORK_CRATE.test(name) || SYSTEM_NETWORK_CRATE.test(name) ? [`crate ${name}`] : []),
    ...(name.startsWith('tauri-plugin-') && !(name in TAURI_PLUGINS) ? [`plugin ${name}`] : []),
    // Windows has HTTP and sockets built in; the Microsoft crates only offer them when asked.
    ...[...entry.matchAll(/"((?:Win32_)?(?:Networking|Web)(?:_\w+)?|Win32_System_Com_Urlmon)"/g)].map((m) => `${name} feature ${m[1]}`),
    // So does Apple's Foundation.
    ...[...entry.matchAll(/"(NSURL(?:Session|Connection|Download|Protocol|Request|Response)\w*)"/g)].map((m) => `${name} feature ${m[1]}`),
    // These only set up HTTPS for Tauri's own HTTP client.
    ...(name === 'tauri' ? [...entry.matchAll(/"((?:native|rustls)-tls[\w-]*)"/g)].map((m) => `tauri feature ${m[1]}`) : []),
  ]);
}

/** HTTP crates in Cargo.lock that something new brings in. */
function lockProblems(lock: string): string[] {
  const packages = lock.replace(/\r/g, '').split('[[package]]').slice(1).map((block) => ({
    name: /^name = "(.+)"$/m.exec(block)![1],
    needs: [...(/^dependencies = \[([\s\S]*?)^\]/m.exec(block)?.[1] ?? '').matchAll(/"([^" ]+)/g)].map((m) => m[1]),
  }));
  const problems: string[] = [];
  for (const { name } of packages.filter((p) => NETWORK_CRATE.test(p.name))) {
    for (const user of packages.filter((p) => p.needs.includes(name))) {
      if (!LOCKED_HTTP_CRATES[name]?.includes(user.name)) problems.push(`${user.name} uses ${name}`);
    }
  }
  for (const { name } of packages) if (name.startsWith('tauri-plugin-') && !(name in TAURI_PLUGINS)) problems.push(`plugin ${name}`);
  return problems;
}

/**
 * Sockets, the HTTP functions of Windows and macOS, download tools, message buses over the network and
 * web addresses in Rust code.
 */
const RUST_NETWORK =
  /\b(?:TcpStream|TcpListener|UdpSocket|ToSocketAddrs|WSAStartup|WinHttp\w*|Internet(?:Open|Connect|ReadFile)\w*|HttpOpenRequest\w*|URLDownloadToFile\w*|NSURL(?:Session|Connection|Download|Request)\w*|CFHTTP\w*|CFStreamCreatePair\w*|nw_connection\w*|tcp:host=)|"(?:curl|wget|nc|ncat|socat|ssh|scp|bitsadmin|certutil|powershell|pwsh)(?:\.exe)?"|\b(?:https?|wss?|ftp):\/\/[^\s"]*/gi;

/** The only web address in the Rust code: the button that opens the policy hands it to the person's browser. */
const RUST_EXCEPTIONS = ['src-tauri/src/main.rs: https://github.com/adnanbkz/pop_OUT/blob/main/docs/PRIVACY.md'];

const rustNetworkUse = (code: string): string[] => [...code.replace(/^\s*\/\/.*$/gm, '').matchAll(RUST_NETWORK)].map((m) => m[0]);

/**
 * Crates written in this repo that end up inside the app: Cargo.lock names no "source" for them.
 * They live in crates/<name>, and their code has to keep the promise too.
 */
const localCrates = (lock: string): string[] =>
  lock.replace(/\r/g, '').split('[[package]]').slice(1)
    .filter((block) => !/^source = /m.test(block))
    .map((block) => /^name = "(.+)"$/m.exec(block)![1])
    .filter((name) => name !== 'pop-out-windows');

const read = (path: string) => readFileSync(`${app}${path}`, 'utf8');
const filesIn = (dir: string, type: RegExp) =>
  (readdirSync(`${app}${dir}`, { recursive: true }) as string[])
    .map((file) => `${dir}/${file.replaceAll('\\', '/')}`)
    .filter((file) => type.test(file))
    .sort();

// ---------- the app as it is ----------

/** Everything build.mjs puts inside the app. */
const SHIPPED = ['src', 'public', '../design', '../pets'];
/** The door to the shared rules. The rest of its folder builds and tests it. */
const RULES = '../crates/popout-wasm/core.ts';

test('the window code goes online nowhere: it only reads its own packaged files', () => {
  const files = [...SHIPPED.flatMap((folder) => filesIn(folder, SCRIPT)), RULES];
  assert.ok(files.includes('src/ui/app.ts') && files.includes('src/overlay/overlay.ts') && files.includes('../pets/player.ts'), 'the scan reads the real code');
  const found = files.flatMap((file) => networkUse(read(file)).map((code) => `${file}: ${code}`));
  assert.deepEqual(found.sort(), CODE_EXCEPTIONS.map(({ file, code }) => `${file}: ${code}`).sort());
});

test('the rules are given everything they know: popout.wasm can ask for nothing', () => {
  const module = new WebAssembly.Module(readFileSync(`${app}../crates/popout-wasm/popout.wasm`));
  assert.deepEqual(WebAssembly.Module.imports(module), []);
});

test('pages, styles and pet files load nothing from the web', () => {
  const files = SHIPPED.flatMap((folder) => filesIn(folder, /\.(html|css|json|svg)$/));
  for (const file of ['src/ui/index.html', '../design/retro.css', '../pets/atlas/pets.json', '../pets/voices/en.json']) {
    assert.ok(files.includes(file), `the scan reads ${file}`);
  }
  const found = files.flatMap((file) => remoteLinks(read(file)).map((url) => `${file}: ${url}`));
  assert.deepEqual(found, []);
});

test('only the listed npm packages ship inside the app', () => {
  assert.deepEqual(Object.keys(JSON.parse(read('package.json')).dependencies), Object.keys(PACKAGES));
});

test('the web view refuses every web address, and there is no updater', () => {
  // Tauri merges the settings of the system over tauri.conf.json, and reads other formats: they would need the same check.
  const files = readdirSync(`${app}src-tauri`).filter((file) => /^tauri\..*(?:json5?|toml)$/i.test(file));
  assert.deepEqual(files.sort(), ['tauri.conf.json', ...SYSTEMS.map((system) => `tauri.${system}.conf.json`)].sort());
  for (const system of SYSTEMS) {
    assert.deepEqual(ownProblems(ownSettings(system)), [], `tauri.${system}.conf.json`);
    assert.deepEqual(configProblems(settingsOf(system), system), [], system);
    assert.deepEqual(settingsOf(system).app, commonSettings().app, `${system}: the same windows and the same policy`);
  }
});

test('the windows have exactly the listed Tauri permissions', () => {
  assert.deepEqual(readdirSync(`${app}src-tauri/capabilities`), ['default.json'], 'a new file needs its own list here');
  assert.deepEqual(capabilityProblems(JSON.parse(read('src-tauri/capabilities/default.json'))), []);
});

test('no HTTP crate and no network plugin is built into the app', () => {
  const toml = read('src-tauri/Cargo.toml');
  assert.ok(directCrates(toml).some(({ name }) => name === 'windows-sys'), 'the scan reads the real tables');
  assert.deepEqual(cargoProblems(toml), []);
  const lock = read('src-tauri/Cargo.lock');
  assert.deepEqual(lockProblems(lock), []);
  for (const name of Object.keys(LOCKED_HTTP_CRATES)) assert.ok(lock.includes(`name = "${name}"`), `${name} is gone: take it off the list`);
});

test('the Rust code opens no connection, and neither do the installer scripts', () => {
  const shared = localCrates(read('src-tauri/Cargo.lock')).map((name) => `../crates/${name}`);
  for (const name of ['popout-linux', 'popout-macos']) assert.ok(shared.includes(`../crates/${name}`), `the scan reads ${name}`);
  const rust = ['src-tauri', ...shared].flatMap((crate) => [
    ...filesIn(`${crate}/src`, /\.rs$/),
    ...readdirSync(`${app}${crate}`).filter((file) => file === 'build.rs').map((file) => `${crate}/${file}`),
  ]);
  assert.ok(rust.includes('src-tauri/src/main.rs') && rust.includes('src-tauri/build.rs'), 'the scan reads the real code');
  assert.deepEqual(shared.flatMap((crate) => cargoProblems(read(`${crate}/Cargo.toml`))), []);
  assert.deepEqual(rust.flatMap((file) => rustNetworkUse(read(file)).map((code) => `${file}: ${code}`)), RUST_EXCEPTIONS);
  // The plugins an NSIS installer downloads with.
  for (const file of filesIn('src-tauri/nsis', /\.ns[hi]$/)) assert.doesNotMatch(read(file), /inetc|nsisdl|https?:/i, file);
});

// ---------- the guards really catch it: small bad examples ----------

test('the code guard catches each way of going online', () => {
  const bad = [
    "fetch('/stats')",
    'const send = globalThis.fetch; send(url)',
    "window['fetch'](url)",
    'new XMLHttpRequest()',
    'new WebSocket(url)',
    'new EventSource(url)',
    'navigator.sendBeacon(url, data)',
    'new RTCPeerConnection()',
    'new Worker(url)',
    "image.src = 'https://example.com/pixel.gif'",
    "script.src = '//example.com/a.js'",
    'image.src = `https://example.com/?app=${name}`',
    `el.innerHTML = '<img src="//example.com/pixel.gif">'`,
    'style.textContent = `a { background: url(//example.com/a.png) }`',
    'image.src = `//${host}/pixel.gif`',
    "import { fetch as get } from '@tauri-apps/plugin-http'",
    "import { check } from '@tauri-apps/plugin-updater'",
    "import posthog from 'posthog-js'",
    "const posthog = require('posthog-js')",
    "import posthog = require('posthog-js')",
    "await import('https://example.com/a.js')",
    'await import(url)',
    "invoke('plugin:http|fetch', { url })",
  ];
  for (const code of bad) assert.notDeepEqual(networkUse(code), [], code);
  const good = [
    '// fetch() is explained at https://example.com',
    "import { invoke } from '@tauri-apps/api/core'; import { t } from './i18n.ts'",
    "const prefetch = 1; invoke('save_state', { json })",
    "const sites = ['github.com', 'localhost']; // a preset",
  ];
  for (const code of good) assert.deepEqual(networkUse(code), [], code);
  for (const file of ['a.ts', 'a.js', 'a.mjs', 'a.tsx']) assert.match(file, SCRIPT);
  assert.doesNotMatch('pet.json', SCRIPT);
});

test('the page guard catches remote scripts, styles, pictures and fonts', () => {
  const bad = [
    '<script src="https://example.com/a.js"></script>',
    '<script src="//example.com/a.js"></script>',
    '<link rel="stylesheet" href=https://example.com/a.css>',
    '<meta http-equiv="refresh" content="0;url=https://example.com">',
    "@import 'https://example.com/a.css';",
    '@font-face { src: url(//example.com/a.woff2) }',
    '{"sheet":"https://example.com/sprites.png"}',
    '{"sheet":"//example.com/sprites.png"}',
    'a { background: image-set("//example.com/a.png" 1x) }',
  ];
  for (const text of bad) assert.notDeepEqual(remoteLinks(text), [], text);
  const good = ['<script type="module" src="app.js"></script>', 'a { fill: url(#ring); background: url("data:image/png;base64,AA//BB") }'];
  for (const text of good) assert.deepEqual(remoteLinks(text), [], text);
});

test('the settings guard catches a looser policy, a remote page and an updater', () => {
  const change = (edit: (conf: any) => void, system: System = 'windows') => {
    const conf = settingsOf(system);
    edit(conf);
    return configProblems(conf, system);
  };
  const withCsp = (from: string, to: string) => change((c) => (c.app.security.csp = c.app.security.csp.replace(from, to)));
  assert.deepEqual(withCsp('http://ipc.localhost', 'http://ipc.localhost https://example.com'), ["csp connect-src: 'self' ipc: http://ipc.localhost https://example.com"]);
  assert.deepEqual(withCsp("'wasm-unsafe-eval'", "'wasm-unsafe-eval' 'unsafe-eval'"), ["csp script-src: 'self' 'wasm-unsafe-eval' 'unsafe-eval'"]);
  assert.deepEqual(withCsp("default-src 'none'; ", ''), ['csp default-src: missing']);
  assert.deepEqual(withCsp("default-src 'none'", "default-src 'none'; frame-src https:"), ['csp frame-src: https:']);
  assert.equal(change((c) => (c.app.security.csp = null)).length, Object.keys(CSP).length);
  assert.deepEqual(change((c) => (c.app.security.dangerousDisableAssetCspModification = true)), ['security.dangerousDisableAssetCspModification']);
  assert.deepEqual(change((c) => (c.build.frontendDist = 'https://example.com')), ['build.frontendDist']);
  assert.deepEqual(change((c) => (c.app.windows[1].url = 'https://example.com')), ['window overlay: https://example.com']);
  // WebView2 would go back to talking to Microsoft.
  assert.deepEqual(change((c) => delete c.app.windows[0].additionalBrowserArgs), ['window main: additionalBrowserArgs']);
  assert.deepEqual(change((c) => (c.plugins = { updater: { endpoints: ['https://example.com'] } })), ['plugins.updater']);
  assert.deepEqual(change((c) => (c.bundle.createUpdaterArtifacts = true)), ['bundle.createUpdaterArtifacts']);
  assert.deepEqual(change((c) => (c.bundle.windows.webviewInstallMode = { type: 'skip' })), ['bundle.windows.webviewInstallMode']);
  assert.deepEqual(change((c) => (c.bundle.linux = { deb: { postInstallScript: 'setup.sh' } }), 'linux'), ['bundle.linux.deb.postInstallScript']);
  assert.deepEqual(change((c) => (c.bundle.macOS = { exceptionDomain: 'example.com' }), 'macos'), ['bundle.macOS.exceptionDomain']);
  // A system can't have a policy or windows of its own, not even the same ones.
  assert.deepEqual(ownProblems({ bundle: {}, app: {}, build: {}, plugins: {}, identifier: 'x' }), ['app', 'build', 'plugins', 'identifier']);
  assert.deepEqual(merge({ a: { b: 1, c: 2 }, d: [1, 2] }, { a: { b: null, e: 3 }, d: [4] }), { a: { c: 2, e: 3 }, d: [4] }, 'joined as Tauri does');
});

test('the permission guard catches a new permission and a remote site', () => {
  const base = JSON.parse(read('src-tauri/capabilities/default.json'));
  const http = { identifier: 'http:default', allow: [{ url: 'https://example.com' }] };
  assert.deepEqual(capabilityProblems({ ...base, permissions: [...base.permissions, http, 'updater:default'] }), [
    'permission http:default',
    'permission updater:default',
  ]);
  assert.equal(capabilityProblems({ ...base, remote: { urls: ['https://example.com'] } }).length, 1);
  assert.equal(capabilityProblems({ ...base, permissions: base.permissions.slice(1) }).length, 1);
});

test('the crate guard catches HTTP crates, plugins and Windows network functions', () => {
  const toml = [
    '[dependencies]',
    'serde = "1"',
    'ureq = "3"',
    'net = { package = "reqwest", version = "0.12" }',
    'tauri = { version = "2", features = ["tray-icon", "rustls-tls"] }',
    'tauri-plugin-updater = "2"',
    '# hyper = "1"',
    '[dependencies.curl]',
    'version = "0.4"',
    "[target.'cfg(windows)'.dependencies]",
    'windows-sys = { version = "0.59", features = [',
    '  "Win32_Foundation",',
    '  "Win32_Networking_WinHttp",',
    '] }',
    'windows = { version = "0.62", features = ["Web_Http"] }',
    'soup3 = "0.9"',
    'objc2-foundation = { version = "0.3", features = ["NSURL", "NSURLSession"] }',
    '[profile.release]',
    'strip = true',
  ].join('\r\n');
  assert.deepEqual(cargoProblems(toml), [
    'crate ureq',
    'crate reqwest',
    'tauri feature rustls-tls',
    'plugin tauri-plugin-updater',
    'crate curl',
    'windows-sys feature Win32_Networking_WinHttp',
    'windows feature Web_Http',
    'crate soup3',
    'objc2-foundation feature NSURLSession',
  ]);

  const entry = (name: string, needs: string[]) => `[[package]]\r\nname = "${name}"\r\nversion = "1.0.0"\r\ndependencies = [\r\n${needs.map((n) => ` "${n}",\r\n`).join('')}]\r\n`;
  const lock = [entry('tauri', ['reqwest', 'serde']), entry('some-helper', ['reqwest 0.12.0']), entry('reqwest', ['hyper']), entry('hyper', []), entry('tauri-plugin-http', [])].join('\r\n');
  assert.deepEqual(lockProblems(lock), ['some-helper uses reqwest', 'plugin tauri-plugin-http']);
});

test("the Rust guard also reads this repo's own crates once the app uses them", () => {
  const entry = (name: string, source = '') => `[[package]]\r\nname = "${name}"\r\nversion = "1.0.0"\r\n${source}`;
  const downloaded = 'source = "registry+https://github.com/rust-lang/crates.io-index"\r\n';
  assert.deepEqual(localCrates([entry('pop-out-windows'), entry('popout-pets'), entry('serde', downloaded)].join('\r\n')), ['popout-pets']);
});

test('the Rust guard catches sockets, Windows HTTP functions and download tools', () => {
  const bad = [
    'TcpStream::connect(addr)', 'std::net::UdpSocket::bind(a)', 'WinHttpOpen(p)', 'URLDownloadToFileW(p)', 'Command::new("powershell")',
    'let u = "https://example.com";', 'NSURLSession::sharedSession()', 'Command::new("curl")', 'open("tcp:host=example.com,port=1")',
    'Command::new("xdg-open").arg("https://example.com")',
  ];
  for (const code of bad) assert.equal(rustNetworkUse(code).length, 1, code);
  const good = ['use std::net::{IpAddr, Ipv4Addr};', '// see https://example.com', 'Command::new("netsh")', 'NSURL::fileURLWithPath(&dir)', 'UnixStream::connect(path)'];
  for (const code of good) assert.deepEqual(rustNetworkUse(code), [], code);
});
