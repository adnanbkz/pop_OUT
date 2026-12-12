// Builds the folder that GitHub Pages publishes: the website (site/) at the root and the demo
// (demo/) inside it, at demo/. In the repository the two are sibling folders, so the site links
// to ../demo/ and the demo to ../site/. On the web the demo sits inside the site, so those links
// are rewritten here, and the build fails if anything still points outside the published folder.
//
// One script for both the deploy workflow (.github/workflows/site.yml) and the tests
// (pages.spec.mjs), so what we test is exactly what we publish. No dependencies.
//
//   node site/tests/build-pages.mjs _site
import { cpSync, existsSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const TEXT_FILES = new Set(['.html', '.css', '.js']);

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
    throw new Error(`Refusing to build into ${dir}: ${why}. Example: node site/tests/build-pages.mjs _site`);
  };
  if (basename(dir) !== '_site') refuse('the output folder is deleted first, so it must be a folder named _site');
  if (within(root, dir)) refuse('it holds the repository');
  for (const source of ['site', 'demo']) {
    if (within(dir, join(root, source))) refuse(`it is inside ${source}/, which the build copies`);
  }
  return dir;
}

export function buildPages(out) {
  checkOutDir(out);
  const tests = join(REPO, 'site', 'tests');
  rmSync(out, { recursive: true, force: true });
  // site/tests/ holds these checks; it is not part of the website.
  cpSync(join(REPO, 'site'), out, { recursive: true, filter: (src) => src !== tests && !src.startsWith(tests + sep) });
  cpSync(join(REPO, 'demo'), join(out, 'demo'), { recursive: true });

  const demoDir = join(out, 'demo') + sep;
  for (const file of listFiles(out)) {
    if (!TEXT_FILES.has(extname(file))) continue;
    const inDemo = file.startsWith(demoDir);
    const before = readFileSync(file, 'utf8');
    const after = inDemo ? before.replaceAll('../site/', '../') : before.replaceAll('../demo/', 'demo/');
    if (after !== before) writeFileSync(file, after);
    if (leavesFolder(after, inDemo)) throw new Error(`${file.slice(out.length + 1)} still links outside the published folder`);
  }
  return out;
}

// After the rewrite, the demo may go up one level (to the site); nothing else may leave the folder.
export function leavesFolder(text, inDemo) {
  return inDemo ? /\.\.\/(?:site\/|demo\/|\.\.)/.test(text) : /\.\.\//.test(text);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv[2] || '_site');
  try {
    buildPages(out);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  console.log(`Pages folder ready: ${out}`);
}
