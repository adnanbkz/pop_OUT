// Run after `npm run tauri:build` on the Debian or Ubuntu machine that built the AppImage (CI does).
// The AppImage carries copies of that system's libraries, mostly LGPL. This script:
//   - fails if a copyright notice in it points to a license text it doesn't carry, and
//   - writes <AppImage>.sources.txt next to it: the exact source package and version of every
//     file it took from the system, with a link to that source code, for the release page.
// Reads only this computer's package database (dpkg); it downloads nothing.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  licenseReferences, notFromPackage, ownerPattern, parseOsRelease, parseOwners, parseSources,
  renderSources,
} from './appimage.mjs';

const bundleDir = fileURLToPath(new URL('../../src-tauri/target/release/bundle/appimage/', import.meta.url));
const problems = [];

function only(suffix) {
  const found = existsSync(bundleDir) ? readdirSync(bundleDir).filter((name) => name.endsWith(suffix)) : [];
  if (found.length !== 1) {
    console.error(`Expected one *${suffix} in ${bundleDir}, found ${found.length}. Run \`npm run tauri:build\` first.`);
    process.exit(1);
  }
  return found[0];
}

function filesIn(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesIn(path);
    return entry.isFile() ? [path] : [];
  });
}

function stopOnProblems() {
  if (!problems.length) return;
  console.error(problems.join('\n'));
  process.exit(1);
}

// Every license text a copyright notice names must be in the AppImage.
function checkLicenses(where, notice) {
  for (const name of licenseReferences(notice)) {
    if (!existsSync(join(appDir, 'usr/share/common-licenses', name))) {
      problems.push(`${where} points to /usr/share/common-licenses/${name}, which the AppImage lacks: `
        + 'add it to packaging/linux/common-licenses and tauri.linux.conf.json.');
    }
  }
}

function readText(path) {
  const text = readFileSync(path, 'utf8');
  // A few old notices are Latin-1; read them as such instead of showing broken characters.
  return text.includes('\uFFFD') ? readFileSync(path, 'latin1') : text;
}

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw result.error;
  return result;
}

const appImage = only('.AppImage');
const appDir = join(bundleDir, only('.AppDir'));
const docDir = join(appDir, 'usr/share/doc');
if (!existsSync(docDir) || !readdirSync(docDir).some((pkg) => pkg !== 'pop-out')) {
  console.error('The AppImage has no copyright notices from the system: build it on Debian or Ubuntu.');
  process.exit(1);
}

// 1. The copyright notices linuxdeploy copied with each library.
for (const pkg of readdirSync(docDir)) {
  const notice = join(docDir, pkg, 'copyright');
  if (existsSync(notice)) checkLicenses(`usr/share/doc/${pkg}/copyright`, readText(notice));
}

// 2. The package behind every bundled file: linuxdeploy copies each library's copyright folder,
// and dpkg names the owner of the rest (GTK modules, type libraries, settings schemas).
const packages = new Set(readdirSync(docDir).filter((pkg) => pkg !== 'pop-out'));
const copied = filesIn(appDir).map((path) => relative(appDir, path)).filter((path) => !notFromPackage(path));
for (let at = 0; at < copied.length; at += 200) {
  const chunk = copied.slice(at, at + 200);
  // dpkg -S exits 1 when some name has no owner; those are reported below.
  const owners = parseOwners(run('dpkg', ['-S', ...chunk.map(ownerPattern)]).stdout);
  for (const path of chunk) {
    const found = owners.get(path.split('/').pop());
    if (found) found.forEach((pkg) => packages.add(pkg));
    else problems.push(`${path} comes from no installed package, so its source can't be listed.`);
  }
}

const query = run('dpkg-query', ['-W', '-f=${binary:Package}\t${source:Package}\t${source:Version}\n', ...packages]);
if (query.status !== 0) problems.push(query.stderr.trim());
const sources = parseSources(query.stdout);
stopOnProblems();

// 3. The GTK bundler copies type libraries, modules and schemas without their copyright folder:
// the list carries those notices instead, from this system's copy.
const notices = [];
for (const { binaries } of sources) {
  if (binaries.some((pkg) => existsSync(join(docDir, pkg, 'copyright')))) continue;
  const pkg = binaries.find((name) => existsSync(`/usr/share/doc/${name}/copyright`));
  if (!pkg) {
    problems.push(`No copyright notice found for ${binaries.join(', ')}.`);
    continue;
  }
  const text = readText(`/usr/share/doc/${pkg}/copyright`);
  checkLicenses(`/usr/share/doc/${pkg}/copyright`, text);
  notices.push({ pkg, text });
}
stopOnProblems();

const os = parseOsRelease(readFileSync('/etc/os-release', 'utf8'));
// The runtime prints the commit it was built from; null if this machine can't run it.
const version = spawnSync(join(bundleDir, appImage), ['--appimage-version'], { encoding: 'utf8' });
const runtime = `${version.stdout ?? ''}${version.stderr ?? ''}`.match(/https:\/\/\S+/)?.[0] ?? null;
const output = join(bundleDir, `${appImage}.sources.txt`);
const system = os.PRETTY_NAME ?? 'the build system';
writeFileSync(output, renderSources({ appImage, system, distro: os.ID, runtime, sources, notices }));
console.log(`${sources.length} source packages listed in ${output}`);
