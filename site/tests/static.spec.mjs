// Fast checks with no browser (SIT-16): they guard the ground rules on every pull request.
//  - Fully local: no page, stylesheet or script in site/ or demo/ loads anything from another host.
//  - No broken local links, assets or #fragments, as the files sit in the repository.
//  - Links to other websites only go to the project's own homes on GitHub.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { REPO_ROOT } from './helpers.mjs';
import { checkLinks, externalLoads, listFiles } from './links.mjs';

const FOLDERS = ['site', 'demo'];
const ALLOWED_HOSTS = ['github.com', 'docs.github.com', 'adnanbkz.github.io'];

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

test('the site and the demo keep nothing but the language choice (SIT-12)', () => {
  // The privacy policy promises exactly this: one "popout.lang" entry in the browser, nothing else.
  for (const folder of FOLDERS) {
    for (const file of listFiles(join(REPO_ROOT, folder), ['.html', '.js'])) {
      const src = readFileSync(file, 'utf8');
      const name = relative(REPO_ROOT, file);
      expect(src, name).not.toMatch(/sessionStorage|document\.cookie|indexedDB|caches\.open|serviceWorker/);
      const writes = [...src.matchAll(/localStorage\.setItem\(\s*([^,]+),/g)].map((m) => m[1].trim());
      if (!writes.length) continue;
      expect(writes, name).toEqual(['LANG_KEY']);
      expect(src, name).toContain("const LANG_KEY = 'popout.lang';");
    }
  }
});

test('the site checks also run when an app changes its pets (SIT-16)', () => {
  // claims.spec and perf.spec read these folders, so a pet renamed or removed in an app must run them.
  const yml = readFileSync(join(REPO_ROOT, '.github/workflows/site-checks.yml'), 'utf8');
  const paths = (event) => yml.match(new RegExp(`\\n  ${event}:\\n[\\s\\S]*?paths:\\n((?:\\s+(?:- .*|#.*)\\n)+)`))[1];
  for (const event of ['push', 'pull_request']) {
    for (const path of ['site/**', 'demo/**', 'windows/public/pets/**', 'extension/pets/**', 'desktop/ui/**']) {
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
