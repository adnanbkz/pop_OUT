// Fast checks with no browser (SIT-16): they guard the ground rules on every pull request.
//  - Fully local: no page, stylesheet or script in site/ or demo/ loads anything from another host.
//  - No broken local links, assets or #fragments, as the files sit in the repository.
//  - Links to other websites only go to the project's own homes on GitHub, or to the host's privacy notice.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { REPO_ROOT } from './helpers.mjs';
import { checkLinks, externalLoads, listFiles } from './links.mjs';

const FOLDERS = ['site', 'demo'];
// vercel.com: the privacy page links to the website host's privacy notice.
const ALLOWED_HOSTS = ['github.com', 'docs.github.com', 'adnanbkz.github.io', 'vercel.com'];

test('nothing in site/ or demo/ loads from another host', () => {
  const found = [];
  for (const folder of FOLDERS) {
    for (const file of listFiles(join(REPO_ROOT, folder), ['.html', '.css', '.js', '.mjs'])) {
      for (const why of externalLoads(readFileSync(file, 'utf8'))) found.push(`${relative(REPO_ROOT, file)}: ${why}`);
    }
  }
  expect(found).toEqual([]);
});

test('the guard catches a remote font, a CDN script, a tracking pixel and a fetch', () => {
  expect(externalLoads('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">')).not.toEqual([]);
  expect(externalLoads('<link href="https://fonts.googleapis.com/css2" rel="stylesheet">')).not.toEqual([]);
  expect(externalLoads('<script src="https://cdn.example.com/lib.js"></script>')).not.toEqual([]);
  expect(externalLoads('<img src="//stats.example.com/p.gif" alt="">')).not.toEqual([]);
  expect(externalLoads("@import url('https://fonts.example.com/a.css');")).not.toEqual([]);
  expect(externalLoads('.x { background: url(https://example.com/a.png) }')).not.toEqual([]);
  expect(externalLoads("fetch('https://example.com/collect')")).not.toEqual([]);
  // Allowed: a normal link, link-preview text, a canonical address.
  expect(externalLoads('<a href="https://github.com/adnanbkz/pop_OUT">GitHub</a>')).toEqual([]);
  expect(externalLoads('<meta property="og:image" content="https://adnanbkz.github.io/pop_OUT/assets/og-image.jpg">')).toEqual([]);
  expect(externalLoads('<link rel="canonical" href="https://adnanbkz.github.io/pop_OUT/">')).toEqual([]);
});

// Every way a file could keep something in the browser beyond the language choice. The privacy
// policy promises exactly one "popout.lang" entry, so the only uses allowed are, character for
// character, localStorage.getItem(LANG_KEY) and localStorage.setItem(LANG_KEY, …), with LANG_KEY
// set once to 'popout.lang'. Anything else (another key, localStorage.x = …, localStorage['x'],
// an alias such as `const s = localStorage`) is listed, so a new kind of write can't slip past.
const OTHER_STORES = /sessionStorage|document\s*\.\s*cookie|cookieStore|indexedDB|\bcaches\b|serviceWorker|openDatabase|navigator\s*\.\s*storage|\bStorage\s*\.\s*prototype|Storage['"`]/g;
function storageProblems(src) {
  const problems = [];
  const at = (i) => src.slice(Math.max(0, i - 20), i + 40).replace(/\s+/g, ' ');
  for (const m of src.matchAll(/localStorage/g)) {
    if (!/^localStorage\.(?:getItem\(LANG_KEY\)|setItem\(LANG_KEY,)/.test(src.slice(m.index))) problems.push(`localStorage used another way: …${at(m.index)}…`);
  }
  for (const m of src.matchAll(OTHER_STORES)) problems.push(`other browser storage: …${at(m.index)}…`);
  if (/localStorage|LANG_KEY/.test(src)) {
    const sets = [...src.matchAll(/\bLANG_KEY\s*=(?!=)/g)].length;
    if (sets !== 1 || !src.includes("const LANG_KEY = 'popout.lang';")) problems.push("LANG_KEY must be set once, to 'popout.lang'");
  }
  return problems;
}

test('the site and the demo keep nothing but the language choice (SIT-12)', () => {
  let checked = 0;
  for (const folder of FOLDERS) {
    for (const file of listFiles(join(REPO_ROOT, folder), ['.html', '.js'])) {
      const src = readFileSync(file, 'utf8');
      if (src.includes('localStorage')) checked += 1;
      expect(storageProblems(src), relative(REPO_ROOT, file)).toEqual([]);
    }
  }
  // site/app.js and demo/demo.js both remember the language, so the check really looked at them.
  expect(checked).toBe(2);
});

test('the storage guard catches every other way to keep something (SIT-12)', () => {
  const lang = "const LANG_KEY = 'popout.lang';\n";
  // Allowed: what the site and the demo do.
  expect(storageProblems(`${lang}saved = localStorage.getItem(LANG_KEY);\nlocalStorage.setItem(LANG_KEY, currentLang);`)).toEqual([]);
  expect(storageProblems('<p>Nothing is stored.</p>')).toEqual([]);
  // Caught: another key, in any of its forms.
  for (const bad of [
    "localStorage.setItem('lastPet', 'kuma');",
    "window.localStorage.setItem('lastPet', 'kuma');",
    "localStorage.lastPet = 'kuma';",
    "localStorage['lastPet'] = 'kuma';",
    "const s = localStorage; s.setItem('lastPet', 'kuma');",
    "let s; s = localStorage;",
    "Object.assign(localStorage, { lastPet: 'kuma' });",
    "localStorage.getItem('lastPet');",
    "localStorage.setItem(LANG_KEY + '.pet', 'kuma');",
    "window['local' + 'Storage'].setItem('lastPet', 'kuma');",
    "Storage.prototype.setItem.call(window.localStorage, 'lastPet', 'kuma');",
    "sessionStorage.setItem('x', 1);",
    "document.cookie = 'pet=kuma';",
    "cookieStore.set('pet', 'kuma');",
    "indexedDB.open('popout');",
    "caches.open('v1');",
    "navigator.serviceWorker.register('sw.js');",
    "navigator.storage.persist();",
  ]) {
    expect(storageProblems(`${lang}${bad}`), bad).not.toEqual([]);
  }
  // Caught: the key itself changed or reassigned.
  expect(storageProblems("const LANG_KEY = 'popout.pet';\nlocalStorage.setItem(LANG_KEY, 'kuma');")).not.toEqual([]);
  expect(storageProblems(`${lang}let other; LANG_KEY = 'pet';`)).not.toEqual([]);
});

test('the site checks also run when an app changes its pets or Linux packages (SIT-16)', () => {
  // claims.spec and perf.spec read these files, so a pet renamed or removed in an app, or a Linux
  // package added or dropped, must run them.
  const yml = readFileSync(join(REPO_ROOT, '.github/workflows/site-checks.yml'), 'utf8');
  const paths = (event) => yml.match(new RegExp(`\\n  ${event}:\\n[\\s\\S]*?paths:\\n((?:\\s+(?:- .*|#.*)\\n)+)`))[1];
  for (const event of ['push', 'pull_request']) {
    for (const path of ['site/**', 'demo/**', 'windows/public/pets/**', 'extension/pets/**', 'desktop/ui/**', 'desktop/src-tauri/tauri.conf.json', '.github/workflows/release.yml']) {
      expect(paths(event), `${event}: ${path}`).toContain(`- '${path}'`);
    }
  }
});

for (const folder of FOLDERS) {
  test(`${folder}/: every local link, asset and #fragment exists`, () => {
    const { broken, external } = checkLinks(join(REPO_ROOT, folder));
    expect(broken).toEqual([]);
    const hosts = [...new Set(external.map((u) => new URL(u, 'https://x').hostname))];
    for (const host of hosts) expect(ALLOWED_HOSTS, host).toContain(host);
  });
}
