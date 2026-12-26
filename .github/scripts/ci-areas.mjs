// Decides which checks a change needs. Used by .github/workflows/ci.yml.
// Usage: node .github/scripts/ci-areas.mjs <commit before> <commit after>
// It prints one line for each part of the project, such as "android=true", in the form GitHub reads as
// outputs of a step. If it can't tell what changed, it asks for everything: a check too many costs some
// minutes, and one too few lets a mistake through.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// What each part is made of. A path that ends in /** is a folder; the others are single files.
export const AREAS = {
  android: [
    'android/**',
    // The app is built with these: pets and what they say, fonts, icon, colours and the shared cases.
    'pets/**', 'design/fonts/**', 'design/icon/**', 'design/retro.css', 'rules/cases/**',
    '.github/workflows/android-app.yml',
  ],
  ios: ['ios/**', '.github/workflows/ios-app.yml'],
  // The Linux and macOS packages.
  desktop: [
    'desktop/**',
    // What Linux and macOS are asked, and the rules, which the app uses as WebAssembly.
    'crates/**',
    // The look, the pets and what they say are shared by the apps.
    'design/**', 'pets/**',
    // It travels inside the packages.
    'LICENSE',
    '.github/workflows/desktop-apps.yml',
  ],
  windows: ['desktop/**', 'design/**', 'pets/**', 'crates/popout-wasm/**', '.github/workflows/windows-desktop.yml'],
  // Every pet, place and icon is drawn by code.
  pets: ['crates/**', 'pets/**', 'design/icon/**', '.github/workflows/pets.yml'],
  rules: ['crates/**', 'rules/**', '.github/workflows/rules.yml'],
  site: [
    'site/**', 'demo/**', 'vercel.json',
    '.github/workflows/site-checks.yml', '.github/scripts/check-versions.mjs',
    // The site carries copies of the pets, the look, the icons and the privacy policy (made by
    // site/tests/sync.mjs), and its tests compare the Linux and macOS downloads with what the release builds.
    'design/**', 'pets/**', 'desktop/src/shared/pixel.ts', 'docs/PRIVACY.md',
    // The guide for drawing a pet: the site leads there, and says who can bring one.
    'docs/PET_FORMAT.md',
    'desktop/src-tauri/tauri.linux.conf.json', 'desktop/src-tauri/tauri.macos.conf.json',
    '.github/workflows/desktop-apps.yml', '.github/workflows/release.yml',
  ],
};

// These need machines with macOS or Windows, which are what costs most in a private repository. There they are left
// out, unless somebody asks for everything by hand (docs/EDITIONS.md).
const DEAR = ['ios', 'desktop', 'windows'];

// These decide what runs, so a change to them tries everything.
const EVERYTHING = ['.github/workflows/ci.yml', '.github/scripts/ci-areas.mjs'];

const matches = (file, path) => (path.endsWith('/**') ? file.startsWith(path.slice(0, -2)) : file === path);
const touches = (files, paths) => files.some((file) => paths.some((path) => matches(file, path)));

/** Which parts to check. `files` is the list of files that changed, or null if nobody knows. `saving` leaves out the dear ones. */
export function areasFor(files, saving = false) {
  const all = files === null || touches(files, EVERYTHING);
  return Object.fromEntries(Object.entries(AREAS).map(([area, paths]) => [area, !(saving && DEAR.includes(area)) && (all || touches(files, paths))]));
}

/** The files that differ between two commits, or null if they can't be compared. */
export function changedFiles(before, after, cwd = process.cwd()) {
  if (!before || !after || /^0+$/.test(before)) return null;
  try {
    // --no-renames: a file that moves counts in the place it left too. -z: names as they are, not quoted.
    const out = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', before, after, '--'], { cwd, encoding: 'utf8', maxBuffer: 1 << 28 });
    return out.split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = changedFiles(process.argv[2], process.argv[3]);
  console.error(files === null ? "Can't tell what changed: checking everything." : `${files.length} files changed.`);
  for (const [area, needed] of Object.entries(areasFor(files, process.env.SAVING === 'true'))) console.log(`${area}=${needed}`);
}
