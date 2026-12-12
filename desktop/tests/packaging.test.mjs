import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const tauriDir = new URL('../src-tauri/', import.meta.url);
const config = JSON.parse(readFileSync(new URL('tauri.conf.json', tauriDir), 'utf8'));
const bundle = config.bundle;
const fromTauri = (path) => new URL(path, tauriDir);

test('Linux gets a .deb, an .rpm and an AppImage', () => {
  assert.deepEqual([...bundle.targets].sort(), ['appimage', 'deb', 'rpm']);
});

test('package metadata names the project, not a piece of the identifier', () => {
  // Without a publisher, Tauri writes "Maintainer: github" (from io.github.…) into the .deb.
  assert.equal(bundle.publisher, 'pop_OUT contributors');
  assert.doesNotMatch(bundle.publisher, /@/);
  assert.equal(bundle.homepage, 'https://github.com/adnanbkz/pop_OUT');
  assert.equal(bundle.license, 'MIT');
  assert.ok(bundle.longDescription.length > bundle.shortDescription.length);
  // Debian asks for a short description under 80 characters.
  assert.ok(bundle.shortDescription.length < 80);
});

test('every package carries the license and the third-party notices', () => {
  const { deb, rpm, appimage } = bundle.linux;
  assert.equal(deb.files['/usr/share/doc/pop-out/copyright'], '../../LICENSE');
  assert.equal(rpm.files['/usr/share/licenses/pop-out/LICENSE'], '../../LICENSE');
  assert.equal(appimage.files['/usr/share/doc/pop-out/LICENSE'], '../../LICENSE');
  for (const files of [deb.files, rpm.files, appimage.files]) {
    assert.equal(files['/usr/share/doc/pop-out/THIRD_PARTY_NOTICES.md'], '../THIRD_PARTY_NOTICES.md');
  }
  assert.ok(existsSync(fromTauri('../THIRD_PARTY_NOTICES.md')));
});

test('the license file the packages copy exists in a full checkout', (t) => {
  // The Docker build streams only desktop/, so the repository's LICENSE may be absent there.
  if (!existsSync(fromTauri('../../.git')) && !existsSync(fromTauri('../../LICENSE'))) {
    t.skip('not a full checkout');
    return;
  }
  assert.match(readFileSync(fromTauri(bundle.licenseFile), 'utf8'), /^MIT License/);
});

test('the launcher entry is translated and lets docks match the window', () => {
  const template = readFileSync(fromTauri(bundle.linux.deb.desktopTemplate), 'utf8');
  assert.equal(bundle.linux.rpm.desktopTemplate, bundle.linux.deb.desktopTemplate);
  for (const line of ['Exec={{exec}}{{exec_arg}}', 'Icon={{icon}}', 'Name={{name}}', 'StartupWMClass={{exec}}']) {
    assert.ok(template.includes(line + '\n'), line);
  }
  assert.match(template, /^Comment\[es\]=\S/m);
  assert.match(template, /^Keywords\[es\]=.+;$/m);
});

test('icons have the square sizes the icon theme expects', () => {
  const standard = [16, 24, 32, 48, 64, 128, 256, 512];
  for (const path of bundle.icon) {
    // Tauri reads "@2x" in a name as a HiDPI icon and installs it in a folder no theme reads.
    assert.doesNotMatch(path, /@\dx/, path);
    const png = readFileSync(fromTauri(path));
    const width = png.readUInt32BE(16);
    assert.equal(png.readUInt32BE(20), width, path);
    assert.ok(standard.includes(width), `${path} is ${width}px`);
  }
  assert.ok(bundle.icon.some((path) => readFileSync(fromTauri(path)).readUInt32BE(16) >= 256));
});

test('the release workflow publishes every Linux package', (t) => {
  const workflow = fromTauri('../../.github/workflows/release.yml');
  if (!existsSync(workflow)) {
    t.skip('not a full checkout');
    return;
  }
  const text = readFileSync(workflow, 'utf8');
  for (const kind of ['deb/*.deb', 'rpm/*.rpm', 'appimage/*.AppImage']) {
    assert.ok(text.includes('desktop/src-tauri/target/release/bundle/' + kind), kind);
  }
  for (const name of ["'*.deb'", "'*.rpm'", "'*.AppImage'"]) {
    assert.ok(text.includes('-name ' + name), name);
  }
});

test('the window shows app icons as data: images and still loads nothing from the network', () => {
  const policy = Object.fromEntries(config.app.security.csp.split(';').map((part) => {
    const [name, ...sources] = part.trim().split(/\s+/);
    return [name, sources];
  }));
  assert.deepEqual(policy['img-src'], ["'self'", 'data:']);
  assert.deepEqual(policy['script-src'], ["'self'"]);
  assert.deepEqual(policy['default-src'], ["'none'"]);
  assert.doesNotMatch(config.app.security.csp, /https?:\/\/(?!ipc\.localhost)/);
});
