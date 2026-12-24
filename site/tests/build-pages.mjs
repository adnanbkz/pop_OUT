// Builds the folder the website host (Vercel, see vercel.json) publishes: the website (site/) at
// the root, the demo (demo/) inside it, at demo/, and the look both share with the apps, at look/:
// colours and letters (design/) and the pets' pictures (pets/atlas/). In the repository these are
// sibling folders, so the site links to ../demo/ and the demo to ../site/. On the web they sit
// inside the site, so those links are rewritten here, and the build fails if anything still points
// outside the published folder.
//
// One script for both the deploy (vercel.json) and the tests (pages.spec.mjs), so what we test
// is exactly what we publish. No dependencies.
//
// The pages name their own address (canonical link, share previews, the 404 page's links) as
// https://adnanbkz.github.io/pop_OUT/. The build swaps in the real address: SITE_URL if it is
// set, otherwise the Vercel project's production domain (VERCEL_PROJECT_PRODUCTION_URL, which
// Vercel sets during its builds). So the domain can change without touching every page.
//
//   node site/tests/build-pages.mjs          to look at it: builds into the system temp folder
//   node site/tests/build-pages.mjs _site    what Vercel runs, in its fresh checkout
//
// Locally, leave the folder out: the build then lands outside the repository, where a later
// `git add -A` can't commit a whole copy of the site (about 3 MB of pictures) by accident.
import { cpSync, existsSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const TEXT_FILES = new Set(['.html', '.css', '.js']);
export const SOURCE_URL = 'https://adnanbkz.github.io/pop_OUT/';

// The address the published pages should name, always ending in a slash.
export function siteUrlFromEnv(env = process.env) {
  const given = env.SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '');
  if (!given) return SOURCE_URL;
  if (!/^https:\/\/[^/\s]+/.test(given)) throw new Error(`The site address must start with https:// (got ${given})`);
  return given.endsWith('/') ? given : `${given}/`;
}

function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? listFiles(join(dir, d.name)) : [join(dir, d.name)]));
}

// The real path (symlinks followed, letter case as on disk), so "Site/_site" or a link can't sneak
// past checkOutDir. Parts that don't exist yet are kept as given.
function real(path) {
  const missing = [];
  let head = resolve(path);
  while (!existsSync(head) && dirname(head) !== head) {
    missing.unshift(basename(head));
    head = dirname(head);
  }
  return join(realpathSync.native(head), ...missing);
}

// buildPages() deletes its output folder first, so it only accepts a dedicated build folder: one
// named _site, outside site/ and demo/, that doesn't hold the repository. A slip such as
// `node site/tests/build-pages.mjs site` must stop here instead of deleting the sources.
export function checkOutDir(out, repo = REPO) {
  const dir = real(out);
  const root = real(repo);
  const within = (child, parent) => child === parent || child.startsWith(parent + sep);
  const refuse = (why) => {
    throw new Error(`Refusing to build into ${dir}: ${why}. Leave the folder out to build into ${defaultOutDir()}`);
  };
  if (basename(dir) !== '_site') refuse('the output folder is deleted first, so it must be a folder named _site');
  if (within(root, dir)) refuse('it holds the repository');
  for (const source of ['site', 'demo', 'design', 'pets']) {
    if (within(dir, join(root, source))) refuse(`it is inside ${source}/, which the build copies`);
  }
  return dir;
}

// Where a local build goes when no folder is given: outside the repository, so nothing can
// commit it by accident.
export function defaultOutDir() {
  return join(tmpdir(), 'popout-pages', '_site');
}

export function buildPages(out, siteUrl = SOURCE_URL) {
  checkOutDir(out);
  const tests = join(REPO, 'site', 'tests');
  rmSync(out, { recursive: true, force: true });
  // site/tests/ holds these checks; it is not part of the website.
  cpSync(join(REPO, 'site'), out, { recursive: true, filter: (src) => src !== tests && !src.startsWith(tests + sep) });
  cpSync(join(REPO, 'demo'), join(out, 'demo'), { recursive: true });
  cpSync(join(REPO, 'design', 'retro.css'), join(out, 'look', 'retro.css'));
  cpSync(join(REPO, 'design', 'fonts'), join(out, 'look', 'fonts'), { recursive: true });
  const atlas = join(REPO, 'pets', 'atlas');
  for (const name of readdirSync(atlas)) if (extname(name) === '.png') cpSync(join(atlas, name), join(out, 'look', 'art', name));

  const demoDir = join(out, 'demo') + sep;
  for (const file of listFiles(out)) {
    if (!TEXT_FILES.has(extname(file))) continue;
    const inDemo = file.startsWith(demoDir);
    const before = readFileSync(file, 'utf8');
    const up = inDemo ? '../' : '';
    const moved = before
      .replaceAll('../site/', up)
      .replaceAll('../demo/', 'demo/')
      .replaceAll('../design/', `${up}look/`)
      .replaceAll('../pets/atlas', `${up}look/art`);
    const after = moved.replaceAll(SOURCE_URL, siteUrl);
    if (after !== before) writeFileSync(file, after);
    if (leavesFolder(after, inDemo)) throw new Error(`${file.slice(out.length + 1)} still links outside the published folder`);
  }
  return out;
}

// After the rewrite, the demo may go up one level (to the site); nothing else may leave the folder.
export function leavesFolder(text, inDemo) {
  return inDemo ? /\.\.\/(?:site\/|demo\/|design\/|pets\/|\.\.)/.test(text) : /\.\.\//.test(text);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv[2] || defaultOutDir());
  try {
    buildPages(out, siteUrlFromEnv());
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  console.log(`Pages folder ready: ${out}`);
  // Vercel builds in its own throwaway checkout; on a computer, a copy inside the
  // repository could end up in a commit.
  if (!process.env.CI && (real(out) + sep).startsWith(real(REPO) + sep)) {
    console.log('It is inside the repository: delete it when you are done, so it is not committed.');
  }
}
