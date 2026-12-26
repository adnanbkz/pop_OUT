import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';
import { SHARED } from '../shared-files.mjs';
import { tempTree } from './helpers/temp-tree.ts';

test('Firefox local and Add-ons packages declare compatible manifests', (context) => {
  const tree = tempTree(context);
  const manifest = (target: string) => JSON.parse(readFileSync(tree.dist(target, 'manifest.json'), 'utf8'));

  tree.build();
  const local = manifest('firefox').browser_specific_settings.gecko;
  assert.equal(local.strict_min_version, '121.0');
  assert.equal(local.data_collection_permissions, undefined);
  assert.equal(manifest('chrome').browser_specific_settings, undefined);

  tree.build('--firefox-amo');
  const amo = manifest('firefox-amo').browser_specific_settings;
  assert.equal(amo.gecko.id, local.id);
  assert.equal(amo.gecko.strict_min_version, '140.0');
  // Nothing is sent without asking. A build with a server says what Firefox has to ask about.
  assert.deepEqual(amo.gecko.data_collection_permissions.required, ['none']);
  for (const [accounts, optional] of [
    [false, ['personallyIdentifyingInfo', 'technicalAndInteraction']],
    [true, ['personallyIdentifyingInfo', 'authenticationInfo', 'technicalAndInteraction']],
  ]) {
    process.env.POPOUT_BOARD = JSON.stringify({ url: 'https://board.example', key: 'k', accounts });
    try {
      tree.build('--firefox-amo');
    } finally {
      delete process.env.POPOUT_BOARD;
    }
    assert.deepEqual(manifest('firefox-amo').browser_specific_settings.gecko.data_collection_permissions, { required: ['none'], optional });
  }
  assert.equal(amo.gecko_android.strict_min_version, '142.0');
  assert.deepEqual(manifest('firefox').browser_specific_settings.gecko, local);
});

// EXT-13: the name and description in the browser's extension list follow the browser's language.
// EXT-U7: and in Chinese, Arabic and French, the other apps' languages.
test('every build ships the descriptions the manifest points to, in all five languages', (context) => {
  const tree = tempTree(context);
  tree.build();

  for (const target of ['chrome', 'firefox']) {
    const dir = tree.dist(target);
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
    // EXT-15: an exposed file lets any website detect the extension, so none is exposed.
    assert.equal(manifest.web_accessible_resources, undefined);
    assert.equal(manifest.default_locale, 'en');
    const wanted = [...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].map((m) => m[1]);
    assert.ok(wanted.includes('extDescription'));
    assert.ok(wanted.includes('focusPetCommand'), 'the shortcut has a translated description');
    // EXT-U6: open the popup and pause from the keyboard, each on its own key.
    assert.ok(wanted.includes('togglePauseCommand'));
    const suggested = (name: string) => manifest.commands[name].suggested_key;
    assert.deepEqual(suggested('_execute_action'), { default: 'Alt+Shift+O', mac: 'MacCtrl+Shift+O' });
    assert.deepEqual(suggested('toggle-pause'), { default: 'Alt+Shift+K', mac: 'MacCtrl+Shift+K' });
    assert.deepEqual(suggested('focus-pet'), { default: 'Alt+Shift+J', mac: 'MacCtrl+Shift+J' });
    for (const platform of ['default', 'mac']) {
      const keys = Object.values(manifest.commands).map((c: any) => c.suggested_key?.[platform]).filter(Boolean);
      assert.equal(new Set(keys).size, keys.length, `${platform}: no two shortcuts share a key`);
      assert.ok(keys.length <= 4, 'browsers accept at most 4 suggested shortcuts');
    }
    assert.deepEqual(readdirSync(join(dir, '_locales')).sort(), ['ar', 'en', 'es', 'fr', 'zh_CN']);
    for (const locale of ['en', 'es', 'zh_CN', 'ar', 'fr']) {
      const file = join(dir, '_locales', locale, 'messages.json');
      assert.ok(existsSync(file), `${target}: ${locale} messages`);
      const messages = JSON.parse(readFileSync(file, 'utf8'));
      for (const key of wanted) assert.ok(messages[key]?.message, `${target}/${locale}: ${key}`);
      // Chrome refuses descriptions longer than 132 characters.
      assert.ok(messages.extDescription.message.length <= 132);
    }
  }
});

// The suggested key of "Move to your pet's buttons" was Alt+Shift+P, which Chrome and Edge on Windows
// and Linux keep for "Create new tab group". Chrome never gives an extension a key the browser uses
// itself (CommandService::CanAutoAssign), so the shortcut was silently left unset there.
test('every suggested shortcut is one the browsers really give the extension, on every system', () => {
  const manifest = JSON.parse(readFileSync(new URL('../src/manifest.base.json', import.meta.url), 'utf8'));
  // Alt+Shift+letter keys the browsers keep for themselves, from their own shortcut tables:
  // - Chrome on Windows, Linux and ChromeOS: chrome/browser/ui/accelerator_table.cc. In Linux
  //   Chromium 159 an extension suggesting each of them got it unset, except D ("Duplicate tab",
  //   newer than 159) and I ("Send feedback", only in Google Chrome itself).
  // - Edge adds B, I and T (its keyboard shortcut help page).
  // - ChromeOS keeps more for the system (ash/public/cpp/accelerators.h); those reach no extension.
  // - Firefox keeps none: it has no Alt+Shift+letter shortcut.
  const taken = {
    chrome: 'A B C D I N P R T W X Z',
    edge: 'B I T',
    chromeos: 'I L M N P S V',
  };
  const takenKeys = new Set(Object.values(taken).flatMap((letters) => letters.split(' ').map((l) => `Alt+Shift+${l}`)));
  for (const [name, command] of Object.entries<any>(manifest.commands)) {
    const { default: key, mac } = command.suggested_key;
    assert.ok(!takenKeys.has(key), `${name}: ${key} is taken by a browser or ChromeOS`);
    // On a Mac, Option(+Shift)+letter types a character (Option+Shift+O is "Ø", and "Ó" on a Polish
    // keyboard): a shortcut on it would stop people typing it. Control+Shift types nothing.
    assert.match(mac, /^MacCtrl\+Shift\+[A-Z]$/, `${name}: ${mac}`);
  }
});

// An extension's shortcut reaches the browser before the web page does, so while pop_OUT is
// installed a page never sees those keys. "Move to your pet's buttons" was Control+Shift+G on a Mac,
// which is "Show Source Control" in VS Code for the web (vscode.dev and github.dev, one click away
// from github.com, a site in the default Project preset). So a Mac key must not be one of:
// - the Mac's own text-editing keys: in every text field, Control+Shift with these letters extends
//   the selection (AppKit's StandardKeyBinding.dict: ^A ^B ^E ^F ^N ^P ^V with Shift);
// - VS Code's Control+Shift+letter keys on a Mac (its default keybindings, 1.149: A and E select
//   to the start and end of the line, G shows Source Control, M makes Tab move the focus, Q steps
//   back in the views list, R is Refactor).
// Off a Mac, VS Code uses Alt+Shift with A C D F H I O R (Windows and Linux together). O ("Open
// pop_OUT") has been pop_OUT's key since v0.1 and stays, so in VS Code for the web Shift+Alt+O
// ("Organize Imports") is taken while pop_OUT is installed (BUILDING.md says so); the other two
// keys must stay off that list.
test('no suggested shortcut takes keys that web pages and text fields commonly use', () => {
  const manifest = JSON.parse(readFileSync(new URL('../src/manifest.base.json', import.meta.url), 'utf8'));
  const letter = (key: string) => key.slice(-1);
  const macTextEditing = 'A B E F N P V'.split(' ');
  const vsCodeMac = 'A E G M Q R'.split(' ');
  const vsCodeElsewhere = 'A C D F H I O R'.split(' ');
  const keptSinceV01 = new Set(['_execute_action']); // Alt+Shift+O, "Open pop_OUT"
  for (const [name, command] of Object.entries<any>(manifest.commands)) {
    const { default: key, mac } = command.suggested_key;
    assert.ok(!macTextEditing.includes(letter(mac)), `${name}: ${mac} would stop Mac users selecting text`);
    assert.ok(!vsCodeMac.includes(letter(mac)), `${name}: ${mac} is a VS Code shortcut on a Mac`);
    if (!keptSinceV01.has(name)) {
      assert.ok(!vsCodeElsewhere.includes(letter(key)), `${name}: ${key} is a VS Code shortcut on Windows and Linux`);
    }
  }
});

// EXT-07: Mozilla's reviewers rebuild the Add-ons package from source and compare. It must be
// readable (not minified) and come out byte for byte the same every time (see BUILDING.md).
test('the Firefox Add-ons package is readable and the same on every build', (context) => {
  const builds = [0, 1].map(() => {
    const tree = tempTree(context);
    tree.build('--firefox-amo');
    return tree.dist('firefox-amo');
  });
  for (const file of ['background.js', 'overlay.js', 'popup/popup.js', 'options/options.js', 'manifest.json']) {
    const [a, b] = builds.map((dir) => readFileSync(join(dir, file)));
    assert.ok(a.equals(b), `${file} differs between two builds`);
  }
  const background = readFileSync(join(builds[0], 'background.js'), 'utf8');
  assert.match(background, /async function evaluateNow\(/, 'function names are kept');
  assert.match(background, /\/\/ src\/shared\/engine\.ts/, 'each source file is marked');
});

test('every build ships the look, the letters with their licence, the icons and all the pets', (context) => {
  const tree = tempTree(context);
  tree.build();
  for (const target of ['chrome', 'firefox']) {
    const manifest = JSON.parse(readFileSync(tree.dist(target, 'manifest.json'), 'utf8'));
    for (const [size, file] of Object.entries<string>(manifest.icons)) {
      const png = readFileSync(tree.dist(target, file));
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [Number(size), Number(size)], file);
    }
    assert.match(readFileSync(tree.dist(target, 'fonts/OFL.txt'), 'utf8'), /SIL OPEN FONT LICENSE/i);
    // What the shared style sheet asks for has to be next to it.
    const css = readFileSync(tree.dist(target, 'retro.css'), 'utf8');
    const files = [...css.matchAll(/url\(\s*["']?(?!data:)([^"')]+)/g)].map((m) => m[1]);
    assert.ok(files.length > 3);
    for (const file of new Set(files)) assert.ok(existsSync(tree.dist(target, file)), `${target}: ${file}`);
    const { pets } = JSON.parse(readFileSync(tree.dist(target, 'art/pets.json'), 'utf8'));
    for (const { id } of pets) assert.ok(existsSync(tree.dist(target, 'art', `${id}.png`)), id);
    // Nothing that only the people who work on pop_OUT need.
    const extra = (readdirSync(tree.dist(target), { recursive: true }) as string[]).filter((f) => /\.(ts|map|md)$/.test(f));
    assert.deepEqual(extra, []);
  }
});

// P3 of the second review: the archive for Mozilla's reviewers was written to a path that depended on the
// folder the script was started from.
test('the source archive lands in extension/dist from any folder', (context) => {
  const tree = tempTree(context);
  const extension = fileURLToPath(new URL('../', import.meta.url));
  for (const file of ['build.mjs', 'shared-files.mjs', 'scripts/source-zip.mjs']) {
    cpSync(join(extension, file), join(tree.root, 'extension', file), { recursive: true });
  }
  writeFileSync(join(tree.root, 'LICENSE'), 'MIT');
  writeFileSync(join(tree.root, 'secret.txt'), 'not part of the extension');
  // The archive holds what is committed, so this copy becomes a repository of its own.
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { cwd: tree.root, stdio: 'pipe' });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'test');

  const elsewhere = join(tree.root, 'some', 'where');
  mkdirSync(elsewhere, { recursive: true });
  for (const cwd of [elsewhere, tmpdir()]) {
    execFileSync(process.execPath, [join(tree.root, 'extension/scripts/source-zip.mjs')], { cwd, stdio: 'pipe' });
    const zip = tree.dist('pop_OUT-extension-source.zip');
    const names = readFileSync(zip).toString('latin1');
    for (const file of ['extension/build.mjs', 'LICENSE', ...SHARED.filter((f) => /\.\w+$/.test(f))]) {
      assert.ok(names.includes(`pop_OUT-extension-source/${file}`), file);
    }
    assert.ok(!names.includes('secret.txt'));
  }
  assert.ok(!existsSync(join(elsewhere, 'dist')) && !existsSync(join(tree.root, 'some', 'dist')));
});
