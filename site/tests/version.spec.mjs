// The version the site shows (SIT-02): the one the apps ship, written in one place, and readable by
// the release check. No browser needed, so these run with the ground rules on every site pull request.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers.mjs';

const read = (path) => readFileSync(join(REPO_ROOT, path), 'utf8');
// The site shows only major.minor: 0.3.0 -> "v0.3".
const appVersion = JSON.parse(read('extension/package.json')).version;
const shown = `v${appVersion.split('.').slice(0, 2).join('.')}`;

test('the release check can read the site version and agrees with it', () => {
  // The Release workflow runs this script before it builds anything. If it can't find the site's
  // version, pushing a version tag builds no app and creates no draft release.
  const run = spawnSync(process.execPath, ['.github/scripts/check-versions.mjs'], { cwd: REPO_ROOT, encoding: 'utf8' });
  const report = run.stdout + run.stderr;
  expect(report).toMatch(/version fields are|These files disagree/);
  // Only the site's line is this folder's business; the other apps are checked by the Release workflow.
  expect(report).not.toContain('site/index.html');
  if (run.status === 0) expect(run.stdout).toContain(`the site shows ${shown}.`);
});

test('the page shows the apps\' version everywhere it shows one', () => {
  const versions = [...read('site/index.html').matchAll(/>v(\d+(?:\.\d+)+)</g)].map((m) => `v${m[1]}`);
  // The header pill, and the hero badge that replaces it on phones.
  expect(versions).toEqual([shown, shown]);
});

test('translations carry only the word "beta", never a version number', () => {
  // The scripts replace translated text when the page loads. A version in there would hide a bump
  // made in index.html from every visitor with JavaScript.
  for (const file of ['site/texts.js', 'site/app.js', 'demo/texts.js']) expect(read(file), file).not.toMatch(/\bv\d+\.\d+/);
});
