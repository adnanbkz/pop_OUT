// The list of sources that goes with the AppImage (packaging/linux/appimage-sources.mjs): the parts that
// need no Linux.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import {
  licenseReferences, notFromPackage, ownerPattern, parseOsRelease, parseOwners, parseSources,
  renderSources, sourceLink,
} from '../packaging/linux/appimage.mjs';
import { settingsOf } from './tauri-settings.ts';

const tauriDir = new URL('../src-tauri/', import.meta.url);
const textsDir = new URL('../packaging/linux/common-licenses/', import.meta.url);
const { linux } = settingsOf('linux').bundle;

test('copyright notices name their license texts, also at the end of a sentence', () => {
  const notice = `On Debian systems, the complete text of the GNU Lesser General Public License
version 2.1 can be found in "/usr/share/common-licenses/LGPL-2.1".
see \`/usr/share/common-licenses/GPL'. Version 2 is in /usr/share/common-licenses/GPL-2.
version 2 can be found in "/usr/share/common-licenses/GPL-2.0".`;
  assert.deepEqual(licenseReferences(notice), ['GPL', 'GPL-2', 'GPL-2.0', 'LGPL-2.1']);
  assert.deepEqual(licenseReferences('Licensed under the MIT license.'), []);
});

test('the AppImage carries every Debian license text, under the names notices use', () => {
  // Without these, the LGPL libraries in the AppImage pointed to texts that only exist on Debian.
  const files: Record<string, string> = linux.appimage.files;
  for (const name of readdirSync(textsDir)) {
    assert.equal(files[`/usr/share/common-licenses/${name}`], `../packaging/linux/common-licenses/${name}`, name);
  }
  for (const [target, source] of Object.entries(files)) {
    if (!target.startsWith('/usr/share/common-licenses/')) continue;
    assert.ok(existsSync(new URL(source, tauriDir)), source);
  }
  // Debian's short names, and names like GPL-3.0 that Pango's notices use on Ubuntu 22.04 though
  // Debian has no such file.
  for (const name of ['GPL', 'LGPL', 'GFDL', 'GPL-2.0', 'GPL-3.0', 'LGPL-2.0', 'LGPL-3.0']) {
    assert.ok(files[`/usr/share/common-licenses/${name}`], name);
  }
  const text = (name: string) => readFileSync(new URL(name, textsDir), 'utf8');
  assert.match(text('LGPL-2.1'), /GNU LESSER GENERAL PUBLIC LICENSE\s+Version 2\.1, February 1999/);
  assert.match(text('LGPL-2'), /GNU LIBRARY GENERAL PUBLIC LICENSE\s+Version 2, June 1991/);
  assert.match(text('LGPL-3'), /GNU LESSER GENERAL PUBLIC LICENSE\s+Version 3, 29 June 2007/);
  assert.match(text('GPL-2'), /GNU GENERAL PUBLIC LICENSE\s+Version 2, June 1991/);
  assert.match(text('GPL-3'), /GNU GENERAL PUBLIC LICENSE\s+Version 3, 29 June 2007/);
  // Only the AppImage bundles libraries; the .deb and .rpm use the system's.
  for (const kind of ['deb', 'rpm']) {
    assert.ok(Object.keys(linux[kind].files).every((path) => !path.includes('common-licenses')), kind);
  }
});

test('the source list skips only pop_OUT\'s own files and what the bundler writes', () => {
  const own = [
    'AppRun', 'AppRun.wrapped', 'pop_OUT.png', 'apprun-hooks/linuxdeploy-plugin-gtk.sh',
    'usr/bin/pop-out-desktop', 'usr/share/applications/pop_OUT.desktop',
    'usr/share/icons/hicolor/64x64/apps/pop-out-desktop.png', 'usr/share/doc/libgtk-3-0/copyright',
    'usr/share/common-licenses/LGPL-2.1', 'usr/lib/gtk-3.0/3.0.0/immodules.cache',
    'usr/lib/gdk-pixbuf-2.0/2.10.0/loaders.cache', 'usr/share/glib-2.0/schemas/gschemas.compiled',
  ];
  for (const path of own) assert.equal(notFromPackage(path), true, path);
  const system = [
    'usr/lib/libgtk-3.so.0', 'usr/lib/libwebkit2gtk-4.1.so.0', 'usr/lib/girepository-1.0/Gtk-3.0.typelib',
    'usr/lib/gio/modules/libdconfsettings.so', 'usr/share/glib-2.0/schemas/org.gtk.Settings.ColorChooser.gschema.xml',
    'usr/lib/aarch64-linux-gnu/webkit2gtk-4.1/WebKitWebProcess', 'usr/share/icons/Adwaita/index.theme',
    'usr/lib/libayatana-appindicator3.so.1',
  ];
  for (const path of system) assert.equal(notFromPackage(path), false, path);
});

test('dpkg finds each bundled file by name, wherever the system keeps it', () => {
  assert.equal(ownerPattern('usr/lib/libgtk-3.so.0'), '*/libgtk-3.so.0');
  assert.equal(ownerPattern('usr/lib/odd[1]*.so'), '*/odd\\[1\\]\\*.so');
  const owners = parseOwners([
    'libgtk-3-0:arm64: /usr/lib/aarch64-linux-gnu/libgtk-3.so.0',
    'gir1.2-gtk-3.0:arm64: /usr/lib/aarch64-linux-gnu/girepository-1.0/Gtk-3.0.typelib',
    'libglib2.0-0:amd64, libglib2.0-0:i386: /usr/lib/libglib-2.0.so.0',
    'diversion by foo from: /usr/lib/x.so',
    'dpkg-query: no path found matching pattern */immodules.cache',
  ].join('\n'));
  assert.deepEqual(owners.get('libgtk-3.so.0'), ['libgtk-3-0']);
  assert.deepEqual(owners.get('Gtk-3.0.typelib'), ['gir1.2-gtk-3.0']);
  assert.deepEqual(owners.get('libglib-2.0.so.0'), ['libglib2.0-0']);
  assert.equal(owners.has('x.so'), false);
  assert.equal(owners.has('immodules.cache'), false);
});

test('packages are grouped by the exact source version they were built from', () => {
  const sources = parseSources([
    'libgtk-3-0:arm64\tgtk+3.0\t3.24.33-1ubuntu2.2',
    'gir1.2-gtk-3.0:arm64\tgtk+3.0\t3.24.33-1ubuntu2.2',
    'libglib2.0-0:amd64\tglib2.0\t2.72.4-0ubuntu2.6',
    'libglib2.0-0:i386\tglib2.0\t2.72.4-0ubuntu2.6',
    'zlib1g:amd64\tzlib\t1:1.2.11.dfsg-2ubuntu9.2',
    '',
  ].join('\n'));
  assert.deepEqual(sources, [
    { source: 'glib2.0', version: '2.72.4-0ubuntu2.6', binaries: ['libglib2.0-0'] },
    { source: 'gtk+3.0', version: '3.24.33-1ubuntu2.2', binaries: ['gir1.2-gtk-3.0', 'libgtk-3-0'] },
    { source: 'zlib', version: '1:1.2.11.dfsg-2ubuntu9.2', binaries: ['zlib1g'] },
  ]);
});

test('each source links to the archive that keeps every published version', () => {
  assert.equal(sourceLink('ubuntu', 'gtk+3.0', '3.24.33-1ubuntu2.2'), 'https://launchpad.net/ubuntu/+source/gtk+3.0/3.24.33-1ubuntu2.2');
  assert.equal(sourceLink('ubuntu', 'zlib', '1:1.2.11.dfsg-2ubuntu9.2'), 'https://launchpad.net/ubuntu/+source/zlib/1:1.2.11.dfsg-2ubuntu9.2');
  assert.equal(sourceLink('debian', 'glib2.0', '2.74.6-2+deb12u5'), 'https://snapshot.debian.org/package/glib2.0/2.74.6-2+deb12u5/');
  assert.equal(sourceLink('fedora', 'glib2', '2.80.0'), null);
  assert.equal(sourceLink('ubuntu', 'bad name/..', '1.0'), null);
  const os = parseOsRelease('PRETTY_NAME="Ubuntu 22.04.5 LTS"\nID=ubuntu\nVERSION_ID="22.04"\n');
  assert.deepEqual([os.ID, os.PRETTY_NAME, os.VERSION_ID], ['ubuntu', 'Ubuntu 22.04.5 LTS', '22.04']);
});

test('the source list names the AppImage, every source, its link and the runtime', () => {
  const text = renderSources({
    appImage: 'pop_OUT_0.4.0_amd64.AppImage',
    system: 'Ubuntu 22.04.5 LTS',
    distro: 'ubuntu',
    runtime: 'https://github.com/AppImage/type2-runtime/commit/fedfad5',
    sources: [{ source: 'webkit2gtk', version: '2.48.7-0ubuntu0.22.04.1', binaries: ['libwebkit2gtk-4.1-0'] }],
  });
  assert.match(text, /^Sources of the libraries in pop_OUT_0\.4\.0_amd64\.AppImage\n/);
  assert.match(text, /from Ubuntu 22\.04\.5 LTS/);
  assert.match(text, /\nwebkit2gtk 2\.48\.7-0ubuntu0\.22\.04\.1\n {2}packages: libwebkit2gtk-4\.1-0\n {2}source: {3}https:\/\/launchpad\.net\/ubuntu\/\+source\/webkit2gtk\/2\.48\.7-0ubuntu0\.22\.04\.1\n/);
  assert.match(text, /usr\/share\/common-licenses/);
  assert.match(text, /runtime: {2}https:\/\/github\.com\/AppImage\/type2-runtime\/commit\/fedfad5\n$/);
});

test('notices the bundler left out of the AppImage go at the end of the source list', () => {
  // GTK type libraries and settings schemas arrive without their usr/share/doc/<package> folder.
  const text = renderSources({
    appImage: 'pop_OUT_0.4.0_amd64.AppImage',
    system: 'Ubuntu 22.04.5 LTS',
    distro: 'ubuntu',
    runtime: null,
    sources: [{ source: 'gsettings-desktop-schemas', version: '42.0-1ubuntu1', binaries: ['gsettings-desktop-schemas'] }],
    notices: [{ pkg: 'gsettings-desktop-schemas', text: 'Copyright: GNOME\nLicense: LGPL-2.1+\n\n' }],
  });
  assert.match(text, /runtime: {2}unknown\n/);
  assert.match(text, /\n=== usr\/share\/doc\/gsettings-desktop-schemas\/copyright\n\nCopyright: GNOME\nLicense: LGPL-2\.1\+\n$/);
});
