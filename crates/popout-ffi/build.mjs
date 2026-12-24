// Writes the Kotlin and Swift side of the rules:   node crates/popout-ffi/build.mjs
//   --check   only say whether the saved files are the ones this code gives
//   --test    also compile and run kotlin-test/ on this computer (needs Java and an Android
//             project built once with Gradle, which leaves the Kotlin compiler on the disk)
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const crates = join(here, '..');
const target = process.env.CARGO_TARGET_DIR ?? join(crates, 'target');
const run = (program, args) => execFileSync(program, args, { cwd: crates, stdio: 'inherit' });

const [before, after] = { win32: ['', '.dll'], darwin: ['lib', '.dylib'] }[process.platform] ?? ['lib', '.so'];
const library = join(target, 'debug', `${before}popout_ffi${after}`);
const temporary = mkdtempSync(join(tmpdir(), 'popout-ffi-'));

/** Every file under a folder, as its path from there. */
const filesIn = (folder) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1));

try {
  run('cargo', ['build', '-p', 'popout-ffi']);
  let isSame = true;
  for (const language of ['kotlin', 'swift']) {
    const out = join(temporary, language);
    run('cargo', ['run', '-q', '-p', 'popout-ffi', '--features', 'bindgen', '--bin', 'uniffi-bindgen', '--',
      'generate', library, '--language', language, '--no-format', '--out-dir', out]);
    for (const file of filesIn(out)) {
      // The generator leaves spaces at the end of lines, and Windows ends lines in its own way.
      const text = readFileSync(join(out, file), 'utf8').replace(/[ \t]*\r?\n/g, '\n').trimEnd() + '\n';
      const saved = join(here, language, file);
      if (process.argv.includes('--check')) {
        const old = (() => { try { return readFileSync(saved, 'utf8').replace(/\r\n/g, '\n'); } catch { return ''; } })();
        if (old !== text) isSame = false;
        console.log(`${old === text ? 'up to date' : 'NOT UP TO DATE'}  ${language}/${file.replaceAll('\\', '/')}`);
      } else {
        mkdirSync(dirname(saved), { recursive: true });
        writeFileSync(saved, text);
        console.log(`written  ${language}/${file.replaceAll('\\', '/')}`);
      }
    }
  }
  if (!isSame) process.exitCode = 1;
  if (process.argv.includes('--test')) testKotlin();
} finally {
  rmSync(temporary, { recursive: true, force: true });
}

function testKotlin() {
  const cache = join(process.env.GRADLE_USER_HOME ?? join(homedir(), '.gradle'), 'caches', 'modules-2', 'files-2.1');
  /** The newest jar of a library that Gradle has already downloaded. */
  const jar = (group, name) => {
    const versions = readdirSync(join(cache, group, name)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
    for (const version of versions) {
      const found = filesIn(join(cache, group, name, version)).find((file) => file.endsWith(`${name}-${version}.jar`));
      if (found) return join(cache, group, name, version, found);
    }
    throw new Error(`Gradle has not downloaded ${group}:${name}`);
  };
  const kotlin = 'org.jetbrains.kotlin';
  const stdlib = jar(kotlin, 'kotlin-stdlib');
  const jna = jar('net.java.dev.jna', 'jna');
  const compiler = [
    jar(kotlin, 'kotlin-compiler-embeddable'), jar(kotlin, 'kotlin-script-runtime'), jar(kotlin, 'kotlin-reflect'),
    jar(kotlin, 'kotlin-daemon-embeddable'), jar('org.jetbrains.kotlinx', 'kotlinx-coroutines-core-jvm'),
    jar('org.jetbrains', 'annotations'), stdlib,
  ];
  const classes = join(temporary, 'classes');
  const sources = [
    ...filesIn(join(here, 'kotlin')).filter((file) => file.endsWith('.kt')).map((file) => join(here, 'kotlin', file)),
    join(here, 'kotlin-test', 'RulesTest.kt'),
  ];
  // The names of the files inside a jar are readable in it.
  if (!readFileSync(jna).includes('com/sun/jna/internal/Cleaner.class')) sources.push(join(here, 'kotlin-test', 'OldJna.kt'));
  run('java', ['-cp', compiler.join(delimiter), 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler',
    '-no-stdlib', '-no-reflect', '-nowarn', '-cp', [stdlib, jna].join(delimiter), '-d', classes, ...sources]);
  run('java', [`-Djna.library.path=${dirname(library)}`, '--enable-native-access=ALL-UNNAMED',
    '-cp', [classes, stdlib, jna].join(delimiter), 'RulesTestKt']);
}
