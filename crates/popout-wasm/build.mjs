// Builds popout.wasm next to this file:  node crates/popout-wasm/build.mjs
//   --check   builds it again and fails if it is not the same as the saved one
//
// Needs Rust with the target wasm32-unknown-unknown, and nothing else. The options are given here,
// not in the workspace, because only this build wants the smallest file instead of the fastest.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const here = fileURLToPath(new URL('.', import.meta.url));
const crates = join(here, '..');
const target = process.env.CARGO_TARGET_DIR ?? join(crates, 'target');
const cargoHome = process.env.CARGO_HOME ?? join(homedir(), '.cargo');
const sysroot = execFileSync('rustc', ['--print', 'sysroot'], { cwd: crates, encoding: 'utf8' }).trim();

// Error messages carry the path of the source file. Without this, the name of whoever builds it
// would be inside the file, and no two computers would give the same bytes.
const flags = [
  `--remap-path-prefix=${crates.replace(/[\\/]$/, '')}=.`,
  `--remap-path-prefix=${cargoHome}=cargo`,
  `--remap-path-prefix=${sysroot}=rust`,
];

execFileSync('cargo', ['build', '--release', '--locked', '-p', 'popout-wasm', '--target', 'wasm32-unknown-unknown'], {
  cwd: crates,
  stdio: 'inherit',
  env: {
    ...process.env,
    CARGO_ENCODED_RUSTFLAGS: flags.join('\u001f'),
    CARGO_PROFILE_RELEASE_OPT_LEVEL: process.env.POPOUT_WASM_OPT ?? 's',
    CARGO_PROFILE_RELEASE_LTO: 'fat',
    CARGO_PROFILE_RELEASE_CODEGEN_UNITS: '1',
    CARGO_PROFILE_RELEASE_PANIC: 'abort',
    CARGO_PROFILE_RELEASE_STRIP: 'symbols',
  },
});

const built = join(target, 'wasm32-unknown-unknown', 'release', 'popout_wasm.wasm');
const saved = join(here, 'popout.wasm');
const bytes = readFileSync(built);
const hash = (data) => createHash('sha256').update(data).digest('hex').slice(0, 16);
if (process.argv.includes('--check')) {
  const same = readFileSync(saved).equals(bytes);
  console.log(same ? 'popout.wasm is up to date' : `popout.wasm is not up to date: ${hash(readFileSync(saved))} saved, ${hash(bytes)} built`);
  process.exitCode = same ? 0 : 1;
} else {
  copyFileSync(built, saved);
  console.log(`popout.wasm  ${bytes.length} bytes, ${gzipSync(bytes, { level: 9 }).length} compressed, ${hash(bytes)}`);
}
