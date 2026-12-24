// A copy of only what the extension is built from: its own source and the files it shares with the other
// apps (shared-files.mjs). A shared file missing from that list makes the builds in these tests fail, as
// it would fail for Mozilla's reviewers, who get exactly these files.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SHARED } from '../../shared-files.mjs';

const extension = fileURLToPath(new URL('../../', import.meta.url));

export interface TempTree {
  /** The folder that stands for the repository. */
  root: string;
  build(...flags: string[]): void;
  /** A file of a finished build, e.g. dist('chrome', 'manifest.json'). */
  dist(...path: string[]): string;
}

export function tempTree(context: TestContext): TempTree {
  const root = mkdtempSync(join(tmpdir(), 'pop-out-build-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  for (const input of ['src', 'package.json']) cpSync(join(extension, input), join(root, 'extension', input), { recursive: true });
  for (const input of SHARED) cpSync(join(extension, '..', input), join(root, input), { recursive: true });
  return {
    root,
    build: (...flags) => {
      execFileSync(process.execPath, [join(extension, 'build.mjs'), ...flags], { cwd: join(root, 'extension'), stdio: 'pipe' });
    },
    dist: (...path) => join(root, 'extension', 'dist', ...path),
  };
}
