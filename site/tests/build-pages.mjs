// Builds the folder that GitHub Pages publishes: the website (site/) at the root and the demo
// (demo/) inside it, at demo/. In the repository the two are sibling folders, so the site links
// to ../demo/ and the demo to ../site/. On the web the demo sits inside the site, so those links
// are rewritten here, and the build fails if anything still points outside the published folder.
//
// One script for both the deploy workflow (.github/workflows/site.yml) and the tests
// (pages.spec.mjs), so what we test is exactly what we publish. No dependencies.
//
//   node site/tests/build-pages.mjs _site
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const TEXT_FILES = new Set(['.html', '.css', '.js']);

function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? listFiles(join(dir, d.name)) : [join(dir, d.name)]));
}

export function buildPages(out) {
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
  buildPages(out);
  console.log(`Pages folder ready: ${out}`);
}
