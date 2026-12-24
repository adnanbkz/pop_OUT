// The source archive for Mozilla's reviewers: this folder and the files it shares with the other apps
// (see shared-files.mjs), in the same places as in the repository. It holds what is committed, never
// what is only on this computer.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHARED } from '../shared-files.mjs';

// Found from this file, so it works from any folder.
const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const zip = join(root, 'extension/dist/pop_OUT-extension-source.zip');
mkdirSync(dirname(zip), { recursive: true });
execFileSync(
  'git',
  ['archive', '--format=zip', '--prefix=pop_OUT-extension-source/', `--output=${zip}`, 'HEAD', 'LICENSE', 'extension', ...SHARED],
  { cwd: root, stdio: 'inherit' },
);
