// Helpers for the AppImage's source list. The AppImage carries unmodified copies of the Ubuntu
// libraries pop_OUT runs on (GTK, WebKitGTK, GLib and what they need), mostly under the LGPL, which
// asks for their license texts and their source code. appimage-sources.mjs checks the first and
// lists the second; these parts are pure so the tests can run them without a Linux build.

/** License names that Debian copyright notices point to under /usr/share/common-licenses. */
export function licenseReferences(text) {
  const names = new Set();
  for (const [, name] of String(text).matchAll(/common-licenses\/([A-Za-z0-9][\w.+-]*)/g)) {
    // A reference can end a sentence: "…/common-licenses/GPL-2." means GPL-2.
    names.add(name.replace(/[.-]+$/, ''));
  }
  return [...names].sort();
}

/** The files pop_OUT adds itself or the bundler writes: they come from no distribution package. */
export function notFromPackage(path) {
  return !path.includes('/')
    || /^(apprun-hooks|usr\/share\/(doc|common-licenses|applications))\//.test(path)
    || path === 'usr/bin/pop-out-desktop'
    || /^usr\/share\/icons\/.*\/pop-out-desktop\.\w+$/.test(path)
    // Caches the GTK bundler plugin builds for the copied modules, loaders and settings schemas.
    || /\.cache$|\/gschemas\.compiled$/.test(path);
}

/** A dpkg -S pattern for a file with this name, anywhere on the system. */
export function ownerPattern(path) {
  return '*/' + path.split('/').pop().replace(/[*?[\]\\]/g, '\\$&');
}

/** dpkg -S output ("pkg:arch, other: /path") as a map from each file name to its packages. */
export function parseOwners(output) {
  const owners = new Map();
  for (const line of String(output).split('\n')) {
    const match = line.match(/^(.+?): (\/.*)$/);
    if (!match || line.startsWith('diversion ')) continue;
    const name = match[2].split('/').pop();
    const packages = match[1].split(', ').map((pkg) => pkg.split(':')[0]);
    owners.set(name, [...new Set([...(owners.get(name) ?? []), ...packages])]);
  }
  return owners;
}

/**
 * dpkg-query lines of "binary<TAB>source<TAB>version" grouped by source package and version,
 * sorted by name: the list a source offer needs.
 */
export function parseSources(output) {
  const sources = new Map();
  for (const line of String(output).split('\n')) {
    const [binary, source, version] = line.split('\t');
    if (!binary || !source || !version) continue;
    const key = `${source} ${version}`;
    const entry = sources.get(key) ?? { source, version, binaries: new Set() };
    entry.binaries.add(binary.split(':')[0]);
    sources.set(key, entry);
  }
  return [...sources.values()]
    .map((entry) => ({ ...entry, binaries: [...entry.binaries].sort() }))
    .sort((a, b) => a.source.localeCompare(b.source) || a.version.localeCompare(b.version));
}

/** The fields of /etc/os-release. */
export function parseOsRelease(text) {
  const fields = {};
  for (const line of String(text).split('\n')) {
    const match = line.match(/^([A-Z_]+)=(.*)$/);
    if (match) fields[match[1]] = match[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return fields;
}

/**
 * Where anyone can download the source of this exact version. Launchpad and Debian's snapshot
 * archive keep every version ever published, so the links outlive security updates.
 */
export function sourceLink(distro, source, version) {
  // Debian names and versions only use letters, digits and . + - ~ :, which are safe in a URL path.
  if (!/^[a-z0-9][a-z0-9.+-]*$/.test(source) || !/^[A-Za-z0-9.+~:-]+$/.test(version)) return null;
  const path = `${source}/${version}`;
  if (distro === 'ubuntu') return `https://launchpad.net/ubuntu/+source/${path}`;
  if (distro === 'debian') return `https://snapshot.debian.org/package/${path}/`;
  return null;
}

/**
 * The text of the .sources.txt file published next to the AppImage. `notices` holds the copyright
 * notices of packages the GTK bundler copied files from without their copyright folder.
 */
export function renderSources({ appImage, system, distro, runtime, sources, notices = [] }) {
  const lines = [
    `Sources of the libraries in ${appImage}`,
    '',
    `This AppImage carries unmodified copies of the libraries below from ${system}, so that`,
    'pop_OUT runs on other distributions. Each line gives the source package and its exact',
    'version, the packages taken from it, and where to download that source code.',
    'Their copyright notices are in usr/share/doc/<package>/copyright inside the AppImage, or at',
    'the end of this file for the few packages without one there. The license texts those',
    'notices name are in usr/share/common-licenses inside the AppImage.',
    '',
  ];
  for (const { source, version, binaries } of sources) {
    const link = sourceLink(distro, source, version);
    lines.push(`${source} ${version}`, `  packages: ${binaries.join(', ')}`);
    if (link) lines.push(`  source:   ${link}`);
    lines.push('');
  }
  lines.push(
    'The AppImage starts through the AppImage runtime. Run the AppImage with --appimage-help',
    'to see its licenses and where to get its source code.',
    `  runtime:  ${runtime ?? 'unknown'}`,
    '',
  );
  for (const { pkg, text } of notices) {
    lines.push('', `=== usr/share/doc/${pkg}/copyright`, '', text.trimEnd(), '');
  }
  return lines.join('\n');
}
