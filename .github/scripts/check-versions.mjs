// Checks that every pop_OUT app carries the same version number.
// Usage: node .github/scripts/check-versions.mjs [tag]
// With a tag such as v0.3.0, the apps must also match the tag.
// Run it from the repository root. It exits with an error and lists the mismatches.
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');
const json = (path) => JSON.parse(read(path));
const match = (path, re) => read(path).match(re)?.[1] ?? '(missing)';
const all = (path, re) => [...read(path).matchAll(re)].map((m) => m[1]);

const found = [
  ['extension/package.json', json('extension/package.json').version],
  ['extension/package-lock.json', json('extension/package-lock.json').version],
  ['extension/src/manifest.base.json', json('extension/src/manifest.base.json').version],
  ['desktop/package.json', json('desktop/package.json').version],
  ['desktop/package-lock.json', json('desktop/package-lock.json').version],
  ['desktop/src-tauri/tauri.conf.json', json('desktop/src-tauri/tauri.conf.json').version],
  ['desktop/src-tauri/Cargo.toml', match('desktop/src-tauri/Cargo.toml', /^version = "([^"]+)"/m)],
  ['desktop/src-tauri/Cargo.lock', match('desktop/src-tauri/Cargo.lock', /name = "pop-out-desktop"\nversion = "([^"]+)"/)],
  ['windows/package.json', json('windows/package.json').version],
  ['windows/package-lock.json', json('windows/package-lock.json').version],
  ['windows/src-tauri/tauri.conf.json', json('windows/src-tauri/tauri.conf.json').version],
  ['windows/src-tauri/Cargo.toml', match('windows/src-tauri/Cargo.toml', /^version = "([^"]+)"/m)],
  ['android/app/build.gradle.kts', match('android/app/build.gradle.kts', /versionName = "([^"]+)"/)],
  ...all('ios/PopOut.xcodeproj/project.pbxproj', /MARKETING_VERSION = ([^;]+);/g).map((v) => ['ios project.pbxproj', v]),
  ['ios/PopOut/Info.plist', match('ios/PopOut/Info.plist', /CFBundleShortVersionString<\/key>\s*<string>([^<]+)</)],
  ['ios/PopOutWidgets/Info.plist', match('ios/PopOutWidgets/Info.plist', /CFBundleShortVersionString<\/key>\s*<string>([^<]+)</)],
];
// The site's header pill shows only major.minor, e.g. "v0.3".
const sitePill = match('site/index.html', /class="version-pill">v([^<]+)</);

const tag = process.argv[2];
const expected = tag ? tag.replace(/^v/, '') : found[0][1];
const bad = found.filter(([, v]) => v !== expected);
if (sitePill !== expected.split('.').slice(0, 2).join('.')) bad.push(['site/index.html (version pill)', sitePill]);

if (bad.length) {
  console.error(`Expected version ${expected}${tag ? ` (from tag ${tag})` : ''}. These files disagree:`);
  for (const [file, v] of bad) console.error(`  ${file}: ${v}`);
  process.exit(1);
}
console.log(`All ${found.length} version fields are ${expected}, and the site shows v${sitePill}.`);
