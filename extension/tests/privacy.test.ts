// pop_OUT promises that nothing leaves your computer, but for the leaderboard with friends and the account
// that keeps your progress, and only for who joins or signs in. These tests keep that promise from being broken by accident: a new permission, another
// network call, a remote file or an npm package at run time fails here. tests/board.test.ts and
// tests/account.test.ts look at what those two send.
//
// If one fails, ask first whether the feature can work without it. If it really can't, add it to the
// lists below with a reason, and update docs/PRIVACY.md. The lists are exact, so an entry nothing
// needs any more fails too.
//
// The guards look for mistakes, not for someone hiding code on purpose ('htt' + 'ps://').
// desktop/ has a privacy test of its own: each app is built and tested by itself.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import { boardServer, firefoxAsks } from '../board-server.mjs';
import { COPIED, IMPORTED } from '../shared-files.mjs';
import { bootBackground } from './helpers/fake-browser.ts';
import { tempTree } from './helpers/temp-tree.ts';

const extension = fileURLToPath(new URL('../', import.meta.url));

// ---------- what is allowed today, and why ----------

const PERMISSIONS: Record<string, string> = {
  storage: 'settings, profiles, pets, tasks, the session and daily totals, kept on this computer',
  tabs: "read the active tab's address, to compare it with the preset",
  alarms: 'wake up once when something is due, instead of a loop',
  idle: 'stop the timer when you step away',
  scripting: 'draw the pet on the page when it pops out',
  notifications: "say it with a notification where the pet can't be drawn",
};

const HOSTS: Record<string, string> = {
  '<all_urls>': 'you can drift to any site, and the pet is drawn on that page',
};

/**
 * Every key a manifest may have. Left out on purpose, so adding one fails: optional_permissions,
 * optional_host_permissions, content_scripts, externally_connectable, web_accessible_resources, update_url
 * and content_security_policy. Without a policy of its own the browser applies its default for
 * Manifest V3 (script-src 'self'; object-src 'self'), which already refuses remote scripts.
 */
const MANIFEST_KEYS = [
  'manifest_version', 'name', 'version', 'description', 'default_locale', 'icons', 'action', 'options_ui',
  'permissions', 'host_permissions', 'commands',
  'background', 'minimum_chrome_version', 'browser_specific_settings', // added by build.mjs
];

/** The server of the leaderboard and the accounts, once there is one. */
const SERVER = boardServer('').url;

/** The only places in the code that use a network function or write a web address. Only the first one goes online. */
const CODE_EXCEPTIONS = [
  { file: 'src/shared/server.ts', code: 'fetch(address, request)', why: 'the leaderboard and the account: only for who joined a group or signs in' },
  ...(SERVER ? [{ file: 'src/shared/board-server.ts', code: `'${SERVER}'`, why: 'the address of that server' }] : []),
  { file: 'src/shared/files.ts', code: 'fetch(chrome.runtime.getURL(path))', why: "reads the extension's own files: the pets, what they say and the letters" },
  { file: 'src/background.ts', code: '`https://${host}/`', why: 'a site the person allows from the popup, only compared with the lists; never opened' },
  { file: 'src/shared/match.ts', code: '`http://${host}/`', why: 'only parsed, to clean up a site the user typed; never opened' },
  { file: 'src/shared/match.ts', code: '`http://${hostPart}/`', why: 'only parsed, to check a site the user typed; never opened' },
  { file: 'src/shared/match.ts', code: '`https://${p}`', why: 'only compared, to see if one entry of a list covers another; never opened' },
  { file: 'src/options/settings.ts', code: "'https://github.com/adnanbkz/pop_OUT/blob/main/docs/PRIVACY.md'", why: 'the link to the privacy policy: the browser opens it in a tab of its own, only when the person clicks' },
  { file: 'src/overlay.ts', code: "'http://www.w3.org/2000/svg'", why: 'the name of the drawing language in document.createElementNS; browsers never open it' },
];

// ---------- the guards ----------

/** Browser functions that go online, or that load code from an address. */
const NETWORK_NAMES = new Set([
  'fetch', 'fetchLater', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'WebTransport', 'EventSource',
  'sendBeacon', 'RTCPeerConnection', 'importScripts', 'Worker', 'SharedWorker',
  'setUninstallURL', // opens a web page when the extension is removed, and needs no permission
  'sync', // chrome.storage.sync copies what it saves to the user's Google or Mozilla account
  'require', // loads an npm package
]);

/** A web address, also without "https:" (//example.com), alone or inside a piece of HTML or CSS. */
const REMOTE = /\b(?:https?|wss?|ftp):\/\/|(?:^|["'(=])\s*\/\/(?:[\w[]|$)/i;

/** Every kind of script esbuild would bundle, not only today's .ts files. */
const SCRIPT = /\.[cm]?[jt]sx?$/;

/** Every network function, web address, npm package and synced storage in a script. Comments don't count. */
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
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && NETWORK_NAMES.has(node.text)) report(callAround(node));
    if (ts.isStringLiteralLike(node) && (REMOTE.test(node.text) || NETWORK_NAMES.has(node.text))) report(node);
    if (ts.isTemplateExpression(node) && [node.head, ...node.templateSpans.map((s) => s.literal)].some((part) => REMOTE.test(part.text))) report(node);
    // Only our own files: a package could go online without any of the names above showing up here.
    if (ts.isExternalModuleReference(node)) report(node); // import x = require('…')
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && !/^['"]\.\.?\//.test(node.moduleSpecifier.getText(source))) report(node);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && !/^['"]\.\.?\//.test(node.arguments[0]?.getText(source) ?? '')) report(node);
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

/** What a manifest allows beyond the lists above, or no longer asks for. */
function manifestProblems(manifest: any): string[] {
  const problems = Object.keys(manifest).filter((key) => !MANIFEST_KEYS.includes(key)).map((key) => `key ${key}`);
  const compare = (what: string, got: string[] = [], allowed: Record<string, string>) => {
    for (const name of got) if (!(name in allowed)) problems.push(`${what} ${name}`);
    for (const name of Object.keys(allowed)) if (!got.includes(name)) problems.push(`${what} ${name} is gone: take it off the list`);
  };
  compare('permission', manifest.permissions, PERMISSIONS);
  compare('host', manifest.host_permissions, HOSTS);
  if (manifest.manifest_version !== 3) problems.push('Manifest V3 is what refuses remote scripts by default');
  problems.push(...remoteLinks(JSON.stringify(manifest)).map((url) => `address ${url}`));
  const gecko = manifest.browser_specific_settings?.gecko;
  if (gecko && 'update_url' in gecko) problems.push('Firefox update_url');
  const collected = gecko?.data_collection_permissions;
  // Nothing without asking. With a server, what Firefox asks about when somebody joins a group or signs in.
  const asks = SERVER ? { required: ['none'], optional: firefoxAsks(boardServer('')) } : { required: ['none'] };
  if (collected && JSON.stringify(collected) !== JSON.stringify(asks)) problems.push('Firefox data collection');
  return problems;
}

const read = (path: string) => readFileSync(join(extension, path), 'utf8');
const filesIn = (dir: string, type: RegExp) =>
  (readdirSync(join(extension, dir), { recursive: true }) as string[])
    .map((file) => `${dir}/${file.replaceAll('\\', '/')}`)
    .filter((file) => type.test(file))
    .sort();

// ---------- the extension as it is ----------

test('the code goes online only for the leaderboard and the account: the rest reads its own packaged files', () => {
  // Also what it takes from the rest of the repository (shared-files.mjs).
  const files = [...filesIn('src', SCRIPT), ...IMPORTED.map((file) => `../${file}`)];
  assert.ok(files.includes('src/background.ts') && files.includes('src/overlay.ts'), 'the scan reads the real code');
  const imported = files.flatMap((file) => [...read(file).matchAll(/from '((?:\.\.\/)+(?:pets|desktop|design)\/[^']+)'/g)].map((m) => m[1].replace(/^(\.\.\/)+/, '')));
  assert.deepEqual([...new Set(imported)].sort(), [...IMPORTED].sort(), 'every shared file is on the list, so it is scanned');
  const found = files.flatMap((file) => networkUse(read(file)).map((code) => `${file}: ${code}`));
  assert.deepEqual(found.sort(), CODE_EXCEPTIONS.map(({ file, code }) => `${file}: ${code}`).sort());
});

test('pages, styles and texts load nothing from the web', () => {
  const files = [
    ...filesIn('src', /\.(html|css|json)$/),
    ...Object.keys(COPIED).flatMap((from) => (/\.\w+$/.test(from) ? [`../${from}`] : filesIn(`../${from}`, /\.json$/))).filter((file) => /\.(css|json)$/.test(file)),
  ];
  assert.ok(files.includes('src/popup/popup.html') && files.includes('../design/retro.css') && files.includes('../pets/atlas/pets.json'), 'the scan reads the real pages');
  assert.deepEqual(files.flatMap((file) => remoteLinks(read(file)).map((url) => `${file}: ${url}`)), []);
});

test('no npm package ships inside the extension', () => {
  assert.equal(JSON.parse(read('package.json')).dependencies, undefined, 'devDependencies only build and test it');
});

test('the manifest asks for exactly the listed permissions, in the source and in every build', (context) => {
  assert.deepEqual(manifestProblems(JSON.parse(read('src/manifest.base.json'))), []);

  // Built in a temporary folder: dist/ may be old, or missing.
  const tree = tempTree(context);
  tree.build();
  tree.build('--firefox-amo');
  for (const target of ['chrome', 'firefox', 'firefox-amo']) {
    const dir = tree.dist(target);
    assert.deepEqual(manifestProblems(JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))), [], target);
    // The build adds nothing to the code either. It shortens names, so those are left out of the comparison.
    const uses = (file: string) =>
      networkUse(readFileSync(join(dir, file), 'utf8'))
        .map((code) => code.replace(/\$\{\w+\}/g, '${}').replace(/getURL\(\w+\)/, 'getURL()').replace(/^fetch\(\w+, ?\w+\)$/, 'fetch(address, request)').replace(/^"(.*)"$/, "'$1'"))
        .sort();
    const ownFiles = 'fetch(chrome.runtime.getURL())';
    const typedSite = '`http://${}/`';
    const inAnother = '`https://${}`';
    const policy = "'https://github.com/adnanbkz/pop_OUT/blob/main/docs/PRIVACY.md'";
    const board = ['fetch(address, request)', ...(SERVER ? [`'${SERVER}'`] : [])];
    assert.deepEqual(uses('background.js'), [...board, ownFiles, typedSite, typedSite, '`https://${}/`', inAnother].sort(), target);
    assert.deepEqual(uses('overlay.js'), ["'http://www.w3.org/2000/svg'"], `${target}: the script drawn into web pages`);
    assert.deepEqual(uses('popup/popup.js'), [ownFiles, typedSite, inAnother].sort(), target);
    assert.deepEqual(uses('options/options.js'), [...board, ownFiles, typedSite, typedSite, inAnother, policy].sort(), target);
  }
});

test('while nudging, the background reads only files of the extension', async () => {
  const fake = await bootBackground();
  const read: string[] = [];
  const plain = globalThis.fetch;
  globalThis.fetch = ((url: string) => (read.push(url), plain(url))) as typeof fetch;
  await fake.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
  await fake.openTab('https://www.youtube.com/watch?v=1');
  await fake.advance(30_000);
  assert.equal(fake.log.injected.length, 1, 'the pet popped out');
  assert.ok(read.length > 0);
  const own = fake.chrome.runtime.getURL('');
  assert.deepEqual(read.filter((url) => !url.startsWith(own)), []);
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
    'importScripts(url)',
    'new Worker(url)',
    'chrome.runtime.setUninstallURL(url)',
    'chrome.storage.sync.set({ session })',
    "chrome.storage['sync'].set({ session })",
    'const { sync } = chrome.storage',
    "image.src = 'https://example.com/pixel.gif'",
    "script.src = '//example.com/a.js'",
    'image.src = `https://example.com/?site=${host}`',
    `el.innerHTML = '<img src="//example.com/pixel.gif">'`,
    'style.textContent = `a { background: url(//example.com/a.png) }`',
    'image.src = `//${host}/pixel.gif`',
    "import posthog from 'posthog-js'",
    "const posthog = require('posthog-js')",
    "import posthog = require('posthog-js')",
    "import 'https://example.com/a.js'",
    "await import('https://example.com/a.js')",
    'await import(url)',
  ];
  for (const code of bad) assert.notDeepEqual(networkUse(code), [], code);
  const good = [
    '// fetch() is explained at https://example.com',
    "import { t } from './i18n'",
    'const prefetch = 1; chrome.storage.local.set({ session })',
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
    '<img src="http://example.com/pixel.gif">',
    '<meta http-equiv="refresh" content="0;url=https://example.com">',
    "@import 'https://example.com/a.css';",
    "@import url('//example.com/a.css');",
    '@font-face { src: url(https://example.com/a.woff2) }',
    '{"sheet":"https://example.com/sprites.webp"}',
    '{"sheet":"//example.com/sprites.webp"}',
    'a { background: image-set("//example.com/a.png" 1x) }',
  ];
  for (const text of bad) assert.notDeepEqual(remoteLinks(text), [], text);
  const good = ['<script src="popup.js"></script><a href="#" id="settings">', 'a { background: url("data:image/png;base64,AA//BB") }'];
  for (const text of good) assert.deepEqual(remoteLinks(text), [], text);
});

test('the manifest guard catches new permissions, hosts and settings', () => {
  const base = JSON.parse(read('src/manifest.base.json'));
  const bad: Record<string, object> = {
    'permission history': { permissions: [...base.permissions, 'history'] },
    'permission webRequest': { permissions: [...base.permissions, 'webRequest'] },
    'host https://example.com/*': { host_permissions: [...base.host_permissions, 'https://example.com/*'] },
    'key optional_permissions': { optional_permissions: ['downloads'] },
    'key externally_connectable': { externally_connectable: { matches: ['*://*.example.com/*'] } },
    'key content_security_policy': { content_security_policy: { extension_pages: "script-src 'self' https://example.com" } },
    'key update_url': { update_url: 'https://example.com/updates.xml' },
    'Firefox update_url': { browser_specific_settings: { gecko: { update_url: 'https://example.com/u.json' } } },
    'Firefox data collection': { browser_specific_settings: { gecko: { data_collection_permissions: { required: ['browsingActivity'] } } } },
  };
  for (const [problem, change] of Object.entries(bad)) {
    assert.ok(manifestProblems({ ...base, ...change }).includes(problem), problem);
  }
  const { storage, ...fewer } = PERMISSIONS;
  assert.ok(manifestProblems({ ...base, permissions: Object.keys(fewer) }).some((p) => p.startsWith('permission storage is gone')));
});
