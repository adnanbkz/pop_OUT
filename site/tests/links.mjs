// Local link checker for the tests: finds every href, src and CSS url() in a folder's HTML and CSS
// files and lists the ones that point to a missing file, or to a #fragment with no matching id.
// Links to other websites are not fetched (the checks never go online); they are only listed.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';

const SKIP = /^(?:mailto:|tel:|data:|javascript:|blob:)/i;
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i;

export function listFiles(dir, exts = ['.html', '.css']) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    if (d.name === 'node_modules' || d.name === 'tests' || d.name.startsWith('.')) return [];
    const path = join(dir, d.name);
    if (d.isDirectory()) return listFiles(path, exts);
    return exts.includes(extname(d.name)) ? [path] : [];
  });
}

// Every reference in one file, as written.
export function refsIn(file) {
  const text = readFileSync(file, 'utf8');
  const refs = [];
  if (extname(file) === '.html') {
    for (const m of text.matchAll(/\s(?:href|src)\s*=\s*"([^"]*)"/g)) refs.push(m[1]);
    for (const m of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) refs.push(...cssUrls(m[1]));
    for (const m of text.matchAll(/\sstyle\s*=\s*"([^"]*)"/g)) refs.push(...cssUrls(m[1]));
  } else {
    refs.push(...cssUrls(text));
  }
  return refs;
}

function cssUrls(css) {
  return [...css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((m) => m[1]).filter((u) => !u.startsWith('#'));
}

const idsCache = new Map();
function hasId(file, id) {
  if (!idsCache.has(file)) {
    const text = readFileSync(file, 'utf8');
    idsCache.set(file, new Set([...text.matchAll(/\sid\s*=\s*"([^"]+)"/g)].map((m) => m[1])));
  }
  return idsCache.get(file).has(decodeURIComponent(id));
}

// Returns { broken: [...], external: [...] } for every HTML/CSS file under root.
export function checkLinks(root) {
  root = resolve(root);
  const broken = [];
  const external = new Set();
  for (const file of listFiles(root)) {
    const where = relative(root, file);
    for (const ref of refsIn(file)) {
      if (!ref || SKIP.test(ref)) continue;
      if (EXTERNAL.test(ref)) {
        external.add(ref);
        continue;
      }
      const [pathAndQuery, fragment = ''] = ref.split('#');
      const path = pathAndQuery.split('?')[0];
      let target = path ? resolve(dirname(file), decodeURIComponent(path)) : file;
      if (path.endsWith('/') || (existsSync(target) && statSync(target).isDirectory())) target = join(target, 'index.html');
      if (!existsSync(target)) {
        broken.push(`${where}: ${ref} (no such file)`);
        continue;
      }
      if (fragment && extname(target) === '.html' && !hasId(target, fragment)) broken.push(`${where}: ${ref} (no id="${fragment}")`);
    }
  }
  return { broken, external: [...external].sort() };
}
