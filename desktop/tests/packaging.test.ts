// The packages for Linux and macOS: what they are called, what they carry, and the workflows that make
// them and give them out. Building one needs that system, so this looks at what the bundler is told.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { licensesIn } from '../packaging/licenses.mjs';
import { settingsOf } from './tauri-settings.ts';

const tauriDir = new URL('../src-tauri/', import.meta.url);
const fromTauri = (path: string) => new URL(path, tauriDir);
const read = (path: string) => readFileSync(fromTauri(path), 'utf8');
const linux = settingsOf('linux');
const macos = settingsOf('macos');

// ---------- Linux ----------

test('Linux gets a .deb, an .rpm and an AppImage that take the place of 0.3.0', () => {
  assert.deepEqual([...linux.bundle.targets].sort(), ['appimage', 'deb', 'rpm']);
  // The package is called after productName (pop-out), and the program, its launcher and its icons after
  // mainBinaryName. With other names, both versions would be installed side by side.
  assert.equal(linux.productName, 'pop_OUT');
  assert.equal(linux.mainBinaryName, 'pop-out-desktop');
  assert.equal(linux.identifier, 'io.github.adnanbkz.popout');
});

test('package metadata names the project, not a piece of the identifier', () => {
  const { bundle } = linux;
  // Without a publisher, Tauri writes "Maintainer: github" (from io.github.…) into the .deb.
  assert.equal(bundle.publisher, 'pop_OUT contributors');
  assert.doesNotMatch(bundle.publisher, /@/);
  assert.equal(bundle.homepage, 'https://github.com/adnanbkz/pop_OUT');
  assert.equal(bundle.license, 'MIT');
  assert.ok(bundle.longDescription.length > bundle.shortDescription.length);
  // Debian asks for a short description under 80 characters.
  assert.ok(bundle.shortDescription.length < 80);
});

test('every package carries the license, the notices and the licenses of what is inside', () => {
  const { deb, rpm, appimage } = linux.bundle.linux;
  const license = '../../LICENSE';
  assert.match(read(license), /^MIT License/);
  assert.equal(linux.bundle.licenseFile, license);
  assert.equal(deb.files['/usr/share/doc/pop-out/copyright'], license);
  assert.equal(rpm.files['/usr/share/licenses/pop-out/LICENSE'], license);
  assert.equal(appimage.files['/usr/share/doc/pop-out/LICENSE'], license);
  assert.equal(macos.bundle.macOS.files['Resources/LICENSE'], license);
  // A dmg with a license file asks to accept it before opening; ours only has to be inside.
  assert.equal(macos.bundle.licenseFile, undefined);
  const places: Array<[Record<string, string>, string, string]> = [
    ...[deb, rpm, appimage].map(({ files }) => [files, '/usr/share/doc/pop-out/', 'linux'] as [Record<string, string>, string, string]),
    [macos.bundle.macOS.files, 'Resources/', 'macos'],
  ];
  for (const [files, folder, system] of places) {
    assert.equal(files[`${folder}THIRD_PARTY_NOTICES.md`], `../packaging/${system}/THIRD_PARTY_NOTICES.md`);
    assert.equal(files[`${folder}THIRD_PARTY_LICENSES.md`], '../packaging/THIRD_PARTY_LICENSES.md');
    assert.equal(files[`${folder}OFL.txt`], '../../design/fonts/OFL.txt');
    for (const path of Object.values(files)) assert.ok(existsSync(fromTauri(path)), path);
  }
});

for (const system of ['linux', 'macos']) {
  test(`the notices for ${system} name what is not a crate: the letters and Tauri's JavaScript`, () => {
    const notices = read(`../packaging/${system}/THIRD_PARTY_NOTICES.md`);
    const part = (title: string) => notices.split(`## ${title}`)[1].split('\n## ')[0];
    assert.match(part('Letters'), /SIL Open Font License 1\.1/);
    const [copyright] = read('../../design/fonts/OFL.txt').split('\n');
    assert.ok(part('Letters').replace(/\s+/g, ' ').includes(copyright.trim()), copyright);
    assert.match(part("Tauri's JavaScript"), /Copyright \(c\) 2017 - Present Tauri Apps Contributors/);
    assert.deepEqual(licensesIn(part("Tauri's JavaScript")), ['MIT']);
    assert.match(notices, /THIRD_PARTY_LICENSES\.md/);
  });
}

test('the notices tell AppImage users where the licenses and the source code are', () => {
  const appImage = read('../packaging/linux/THIRD_PARTY_NOTICES.md').split('### In the AppImage')[1].split('\n## ')[0];
  for (const words of ['usr/share/common-licenses/', 'LGPL-2.1', '.sources.txt', 'https://github.com/adnanbkz/pop_OUT/releases', '--appimage-help']) {
    assert.ok(appImage.includes(words), words);
  }
});

test('the launcher entry is translated and lets docks match the window', () => {
  const { deb, rpm } = linux.bundle.linux;
  const template = read(deb.desktopTemplate);
  assert.equal(rpm.desktopTemplate, deb.desktopTemplate);
  for (const line of ['Exec={{exec}}{{exec_arg}}', 'Icon={{icon}}', 'Name={{name}}', 'StartupWMClass={{exec}}']) {
    assert.ok(template.includes(line + '\n'), line);
  }
  // The same languages as the app. Simplified Chinese is tagged zh_CN in launcher files, and plain
  // zh too: the app shows Simplified Chinese for every zh-* system language, while a launcher under
  // zh_TW, zh_HK or zh_SG looks up [zh_TW] and then [zh], never [zh_CN].
  for (const locale of ['es', 'zh_CN', 'zh', 'ar', 'fr']) {
    for (const key of ['GenericName', 'Comment']) {
      assert.match(template, new RegExp(`^${key}\\[${locale}\\]=\\S`, 'm'), `${key}[${locale}]`);
    }
    assert.match(template, new RegExp(`^Keywords\\[${locale}\\]=.+;$`, 'm'), `Keywords[${locale}]`);
  }
  const value = (key: string, locale: string) => template.match(new RegExp(`^${key}\\[${locale}\\]=(.*)$`, 'm'))?.[1];
  for (const key of ['GenericName', 'Comment', 'Keywords']) {
    assert.equal(value(key, 'zh'), value(key, 'zh_CN'), `${key}[zh] matches ${key}[zh_CN]`);
  }
});

test('icons have the square sizes the icon theme expects', () => {
  const widths = linux.bundle.icon.map((path: string) => {
    // Tauri reads "@2x" in a name as a HiDPI icon and installs it in a folder no theme reads.
    assert.doesNotMatch(path, /@\dx/, path);
    const png = readFileSync(fromTauri(path));
    assert.equal(png.readUInt32BE(20), png.readUInt32BE(16), path);
    return png.readUInt32BE(16);
  });
  assert.deepEqual([...widths].sort((a, b) => a - b), [32, 64, 128, 256, 512]);
  // The first one is also the icon of the window, which some docks show large.
  assert.ok(widths[0] >= 128);
});

test('the copy of the 256 px icon, under a name Linux understands, is the real one', () => {
  const copy = readFileSync(fromTauri('../packaging/linux/icons/256x256.png'));
  const real = readFileSync(fromTauri('../../design/icon/128x128@2x.png'));
  assert.ok(copy.equals(real), 'copy design/icon/128x128@2x.png over desktop/packaging/linux/icons/256x256.png');
});

// ---------- macOS ----------

test('macOS gets an app and a disk image, signed only by themselves', () => {
  const { targets, icon, macOS } = macos.bundle;
  assert.deepEqual([...targets].sort(), ['app', 'dmg']);
  assert.ok(icon.some((path: string) => path.endsWith('.icns')));
  for (const path of icon) assert.ok(existsSync(fromTauri(path)), path);
  // Apple silicon runs nothing without a signature. "-" is one that needs no account and proves nothing.
  assert.equal(macOS.signingIdentity, '-');
  // The clock of a session runs in the window, also when it is closed. Before macOS 14 nothing stops
  // WebKit from putting a page nobody sees to sleep, and the clock with it.
  assert.equal(macOS.minimumSystemVersion, '14.0');
  for (const { label, backgroundThrottling } of macos.app.windows) assert.equal(backgroundThrottling, 'disabled', label);
  // The pet's buttons answer the first click, without bringing pop_OUT to the front before.
  assert.equal(macos.app.windows.find((window: { label: string }) => window.label === 'overlay').acceptFirstMouse, true);
  // Otherwise the program inside would be called pop-out-windows.
  assert.equal(macos.mainBinaryName, 'pop_OUT');
});

// ---------- The workflow that makes them ----------

const workflow = read('../../.github/workflows/desktop-apps.yml');

test('the workflow can only read, and uses nothing secret', () => {
  assert.match(workflow, /^permissions:\n  contents: read\n/m);
  assert.equal(workflow.match(/permissions:/g)?.length, 1, 'no job asks for more');
  assert.doesNotMatch(workflow, /secrets\.|github\.token|GITHUB_TOKEN|gh release|pull_request_target/);
  assert.equal(workflow.match(/persist-credentials: false/g)?.length, workflow.match(/uses: actions\/checkout@/g)?.length);
});

test('it uses the same pinned actions and the same Rust as the other workflows', () => {
  const others = ['windows-desktop', 'release'].map((name) => read(`../../.github/workflows/${name}.yml`)).join('\n');
  const used = [...workflow.matchAll(/uses: (\S+)/g)].map((match) => match[1]);
  assert.ok(used.length >= 10);
  for (const action of used) {
    assert.match(action, /@[0-9a-f]{40}$/, `${action} is pinned by commit`);
    assert.ok(others.includes(action), `${action} is the version the others use`);
  }
  const rust = (text: string) => [...new Set([...text.matchAll(/toolchain: (\S+)/g)].map((match) => match[1]))];
  assert.deepEqual(rust(workflow), rust(others));
});

test('it runs every smoke test there is, and keeps every kind of package', () => {
  const folder = new URL('./smoke/', import.meta.url);
  const scripts = readdirSync(folder).filter((name) => name.endsWith('.sh') || /await smoke\(/.test(readFileSync(new URL(name, folder), 'utf8')));
  assert.ok(scripts.length >= 6, 'the scan finds them');
  for (const name of scripts) assert.ok(workflow.includes(`tests/smoke/${name}`), name);
  for (const kind of ['deb/*.deb', 'rpm/*.rpm', 'appimage/*.AppImage', 'appimage/*.sources.txt', 'dmg/*.dmg']) {
    assert.ok(workflow.includes(`desktop/src-tauri/target/release/bundle/${kind}`), kind);
  }
  // The AppImage's LGPL libraries need their source offer: the list must be made after the build.
  const build = workflow.indexOf('npx tauri build');
  assert.ok(build > 0 && workflow.indexOf('npm run appimage-sources') > build);
});

// ---------- The release ----------

const release = read('../../.github/workflows/release.yml');
const { version } = JSON.parse(read('tauri.conf.json')) as { version: string };
/** The files a release must have, by name, as the workflow lists them. */
const files = (release.match(/<<'?FILES'?\n([\s\S]*?)\n\s*FILES\n/)?.[1] ?? '')
  .split('\n').map((line) => line.trim().replaceAll('${version}', version)).filter(Boolean);

test('a release is built by the same workflows that check the apps, on a pull request too', () => {
  for (const name of ['desktop-apps', 'windows-desktop']) {
    assert.match(read(`../../.github/workflows/${name}.yml`), /^  workflow_call:/m, name);
    assert.ok(release.includes(`uses: ./.github/workflows/${name}.yml`), name);
    assert.ok(release.includes(`- '.github/workflows/${name}.yml'`), `a pull request that changes ${name}.yml tries the release`);
  }
  // Only the job that makes the draft may write, and only when a tag is pushed: a run by hand can also be
  // told to use a tag, and it must release nothing.
  assert.equal(release.match(/contents: write/g)?.length, 1);
  assert.match(
    release.split('\n  publish:\n')[1],
    /^ {4}if: github\.event_name == 'push' && startsWith\(github\.ref, 'refs\/tags\/v'\)$[\s\S]*contents: write[\s\S]*--draft/m,
  );
});

test('release builds compile from scratch, never from a cache that another run wrote', () => {
  for (const name of ['desktop-apps', 'windows-desktop']) {
    const text = read(`../../.github/workflows/${name}.yml`);
    const caches = text.match(/uses: Swatinem\/rust-cache@/g)?.length;
    assert.ok(caches, name);
    assert.equal(text.match(/if: \$\{\{ !startsWith\(github\.ref, 'refs\/tags\/'\) \}\}\n\s+uses: Swatinem\/rust-cache@/g)?.length, caches, name);
  }
});

test('Windows packages are signed only for a release, and nothing unsigned slips into one', () => {
  const windows = read('../../.github/workflows/windows-desktop.yml');
  // The order is what keeps the signature whole: app, signature, installers, signature, check.
  const steps = [
    'npx tauri build --no-bundle -- --locked', 'artifact-configuration-slug: app', 'cp signed/app/',
    'npx tauri bundle --no-binary-patching', 'artifact-configuration-slug: installers', 'cp signed/installers/nsis/',
    'check-packages.ps1 -Signing', 'name: pop_OUT-windows-x64-installers',
  ].map((step) => windows.indexOf(step));
  assert.ok(steps[0] > 0);
  assert.deepEqual(steps, [...steps].sort((a, b) => a - b));
  // Whoever opens a pull request must not get anything signed: only a tag and a run by hand ask for it.
  assert.match(windows, /signing:\n\s+type: string\n\s+default: ''/);
  assert.match(release, /signing: \$\{\{ vars\.SIGNPATH_ORGANIZATION_ID != '' && \(github\.event_name == 'push' && 'release-signing' \|\| github\.event_name == 'workflow_dispatch' && 'test-signing'\) \|\| '' \}\}/);
  // SignPath gets the token, so it is pinned like the others.
  assert.equal(windows.match(/uses: signpath\/github-action-submit-signing-request@[0-9a-f]{40} /g)?.length, 2);
  // The unsigned copies have the same names as the signed files.
  const handed = [...windows.matchAll(/^ {10}name: (unsigned-\S+)$/gm)].map((match) => match[1]);
  assert.deepEqual(handed, ['unsigned-app', 'unsigned-installers']);
  const cleaned = release.indexOf('rm -rf artifacts/unsigned-*');
  assert.ok(cleaned > 0 && cleaned < release.indexOf('find artifacts'));
});

test('version 0.3.0 had Linux packages for two kinds of processor, so an update has them too', () => {
  for (const runner of ['ubuntu-22.04', 'ubuntu-22.04-arm']) assert.match(workflow, new RegExp(`runner: ${runner}$`, 'm'));
  for (const [arch, deb, rpm] of [['amd64', 'amd64', 'x86_64'], ['aarch64', 'arm64', 'aarch64']]) {
    for (const name of [
      `pop_OUT_${version}_${deb}.deb`, `pop_OUT-${version}-1.${rpm}.rpm`,
      `pop_OUT_${version}_${arch}.AppImage`, `pop_OUT_${version}_${arch}.AppImage.sources.txt`,
    ]) assert.ok(files.includes(name), name);
  }
});

test('a release has the files of the other systems, and the notes offer only files it has', () => {
  for (const name of [
    `pop_OUT_${version}_x64-setup.exe`, `pop_OUT_${version}_x64_en-US.msi`, `pop_OUT_${version}_x64_portable.exe`,
    `pop_OUT_${version}_aarch64.dmg`,
    ...['chrome', 'firefox', 'firefox-amo'].map((browser) => `pop_OUT_${version}_extension-${browser}.zip`),
  ]) assert.ok(files.includes(name), name);
  const notes = read('../../.github/release-notes.md').replaceAll('{{VERSION}}', version);
  const offered = [...notes.matchAll(/`(pop_OUT[_-][^`]+)`/g)].map((match) => match[1]);
  assert.ok(offered.length >= 8, 'the scan finds them');
  for (const name of offered) assert.ok(files.includes(name), name);
  // GitHub gives the headings of a release no address: a link to one of them leads nowhere.
  assert.doesNotMatch(notes, /\]\(#/);
});

test('whoever opens the Mac app is told every click of Apple\'s guide, and what Apple advises', () => {
  // support.apple.com/guide/mac-help/mh40616. A click that is not there leaves the person alone with a
  // question about security that nobody told them about.
  for (const path of ['../../.github/release-notes.md', '../README.md']) {
    const text = read(path);
    assert.ok(text.includes('mh40616'), path);
    assert.match(text, /\*\*Security\*\*[^\n]*\*\*Open\*\*[^\n]*\*\*Open Anyway\*\*[\s\S]{0,160}password[^\n]*\*\*OK\*\*/, path);
    assert.match(text, /Apple advises against it/, path);
  }
});
