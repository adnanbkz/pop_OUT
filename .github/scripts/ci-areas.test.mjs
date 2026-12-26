import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AREAS, areasFor, changedFiles } from './ci-areas.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const needed = (files) => Object.entries(areasFor(files)).filter(([, yes]) => yes).map(([area]) => area);

test('a change checks the parts it touches, and no others', () => {
  assert.deepEqual(needed(['README.md', 'COLLAB.md']), []);
  assert.deepEqual(needed(['ios/PopOut/App.swift']), ['ios']);
  assert.deepEqual(needed(['desktop/src/ui/home.ts']), ['desktop', 'windows']);
  assert.deepEqual(needed(['pets/atlas/pip.png']), ['android', 'desktop', 'windows', 'pets', 'site']);
  assert.deepEqual(needed(['android-notes.md']), [], 'a name that only begins like a folder');
});

test('everything is checked when the pipeline itself changes, or when nobody knows what did', () => {
  const all = Object.keys(AREAS);
  assert.deepEqual(needed(['.github/workflows/ci.yml']), all);
  assert.deepEqual(needed(['.github/scripts/ci-areas.mjs']), all);
  assert.deepEqual(needed(null), all);
});

test('a private copy leaves out what needs macOS or Windows, and nothing else', () => {
  const left = Object.entries(areasFor(null, true)).filter(([, yes]) => !yes).map(([area]) => area);
  assert.deepEqual(left, ['ios', 'desktop', 'windows']);
});

test('every path of the list exists', () => {
  for (const [area, paths] of Object.entries(AREAS)) {
    for (const path of paths) assert.ok(existsSync(join(root, path.replace(/\*\*$/, ''))), `${area}: ${path}`);
  }
});

test('ci.yml has a job for each part, and the last one waits for all of them', () => {
  const ci = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
  const jobs = [...ci.split('\njobs:\n')[1].matchAll(/^ {2}([\w-]+):$/gm)].map((match) => match[1]);
  for (const area of Object.keys(AREAS)) {
    assert.ok(ci.includes(`\n      ${area}: \${{ steps.areas.outputs.${area} }}\n`), `${area} is told to the other jobs`);
    assert.ok(ci.includes(`if: needs.changes.outputs.${area} == 'true'`), `${area} has a job`);
  }
  const waits = ci.match(/needs: \[(.*)\]/)[1].split(', ');
  assert.deepEqual(waits.toSorted(), jobs.filter((job) => job !== 'passed').toSorted());
});

test('it reads what changed between two commits, and says when it cannot', (context) => {
  const folder = mkdtempSync(join(tmpdir(), 'ci-areas-'));
  context.after(() => rmSync(folder, { recursive: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: folder, encoding: 'utf8' }).trim();
  const commit = () => { git('add', '-A'); git('commit', '-qm', 'x'); return git('rev-parse', 'HEAD'); };
  git('init', '-q');
  mkdirSync(join(folder, 'ios'));
  writeFileSync(join(folder, 'ios/año.txt'), 'one');
  const before = commit();
  renameSync(join(folder, 'ios/año.txt'), join(folder, 'moved.txt'));
  const after = commit();
  assert.deepEqual(changedFiles(before, after, folder), ['ios/año.txt', 'moved.txt']);
  assert.equal(changedFiles('', after, folder), null);
  assert.equal(changedFiles('0'.repeat(40), after, folder), null, 'the first push of a branch');
  assert.equal(changedFiles('1'.repeat(40), after, folder), null, 'a commit that is not here');
});
