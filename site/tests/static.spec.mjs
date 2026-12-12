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

for (const folder of FOLDERS) {
  test(`${folder}/: every local link, asset and #fragment exists`, () => {
    const { broken, external } = checkLinks(join(REPO_ROOT, folder));
    expect(broken).toEqual([]);
    const hosts = [...new Set(external.map((u) => new URL(u, 'https://x').hostname))];
    for (const host of hosts) expect(ALLOWED_HOSTS, host).toContain(host);
  });
}
