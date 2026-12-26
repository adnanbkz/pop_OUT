// Writes THIRD_PARTY_LICENSES.md, which the packages for Windows, Linux and macOS carry: the license,
// copyright and NOTICE files of every Rust crate in src-tauri/Cargo.lock and of the ones inside
// popout.wasm, copied word for word from the crates cargo downloaded. Needs cargo, and reads only
// files on this computer (cargo may download crates it doesn't have yet).
//
//   npm run licenses              rewrite the file after a Cargo.lock changes
//   npm run licenses -- --check   fail if the file doesn't match them (used by CI)
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cleanText, coveredChoice, cratesInside, licenseChoices, licensesIn, renderLicenses,
} from './licenses.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const app = join(here, '..', 'src-tauri');
const rules = join(here, '..', '..', 'crates');
const output = join(here, 'THIRD_PARTY_LICENSES.md');
const standardTexts = join(here, 'license-texts');

// License, copyright and NOTICE files (Apache-2.0 section 4d asks for NOTICE files too).
const noticeFile = /^(licen[cs]e|copying|copyright|notice|unlicense)/i;
// A few crates keep their license in AUTHORS; only read it when nothing else is there.
const authorsFile = /^authors/i;
const notCode = (name) => !/\.(rs|toml|json|lock|py|sh|c|h)$/i.test(name);

// When a crate ships no full text, this is the license it gets, first in this list that it allows.
const preferred = ['MIT', 'Apache-2.0', 'BSD-3-Clause', 'ISC', 'Zlib', 'MPL-2.0', 'Unicode-3.0'];
// These licenses start with a copyright line naming the authors.
const withCopyrightLine = new Set(['MIT', 'BSD-3-Clause', 'ISC', 'Zlib']);

function filesIn(dir, pattern) {
  const found = [];
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (!pattern.test(name)) continue;
    if (statSync(path).isDirectory()) {
      // REUSE-style LICENSES/ folders hold one file per license.
      for (const inner of readdirSync(path).sort()) {
        if (statSync(join(path, inner)).isFile()) found.push(join(path, inner));
      }
    } else if (notCode(name)) {
      found.push(path);
    }
  }
  return found;
}

function readText(path) {
  const bytes = readFileSync(path);
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  // A few old files are Latin-1; read them as such instead of showing broken characters.
  return text.includes('\uFFFD') ? bytes.toString('latin1') : text;
}

const authorNames = (authors) => authors.map((author) => author.replace(/\s*<[^>]*>/g, '').trim()).filter(Boolean);

function holders(pkg) {
  const names = authorNames(pkg.authors);
  if (names.length) return names.join(', ');
  return pkg.repository ? `the authors of ${pkg.repository}` : `the ${pkg.name} authors`;
}

function standardText(id, pkg) {
  const path = join(standardTexts, `${id}.txt`);
  if (!existsSync(path)) {
    throw new Error(`${pkg.name} ${pkg.version} needs the standard ${id} text: add packaging/license-texts/${id}.txt`);
  }
  const text = cleanText(readFileSync(path, 'utf8'));
  return withCopyrightLine.has(id) ? `Copyright (c) ${holders(pkg)}\n\n${text}` : text;
}

/** A crate's own license, copyright and NOTICE files. */
function ownTexts(pkg) {
  const dir = dirname(pkg.manifest_path);
  let paths = filesIn(dir, noticeFile);
  if (pkg.license_file) paths.push(join(dir, pkg.license_file));
  if (!paths.length) paths = filesIn(dir, authorsFile);
  return [...new Set(paths)].map((path) => ({ body: cleanText(readText(path)), standard: false }))
    .filter((text) => text.body);
}

// "https://github.com/tauri-apps/tauri/tree/dev/crates/tauri" and "…/tauri.git" are one repository.
function repositoryOf(pkg) {
  const url = (pkg.repository ?? '').trim().toLowerCase();
  const hosted = url.match(/^https?:\/\/(?:www\.)?((?:github\.com|gitlab\.com|codeberg\.org)\/[^/]+\/[^/#?]+)/);
  return (hosted ? hosted[1].replace(/\.git$/, '') : url.replace(/\/+$/, '')) || null;
}

/**
 * The notice texts for one crate: its own files; or, if it ships none, those of a crate published
 * from the same repository under the same license; or else the standard text of its license.
 */
function noticesFor(pkg, byRepository) {
  let texts = ownTexts(pkg);
  const expression = pkg.license;
  if (!expression) {
    // A custom license needs a person to read it before it ships.
    throw new Error(`${pkg.name} ${pkg.version} has no SPDX license, only ${pkg.license_file ?? 'nothing'}: read it first`);
  }
  const covered = () => coveredChoice(expression, texts.map((text) => text.body));
  if (!texts.length) {
    const sibling = (byRepository.get(repositoryOf(pkg)) ?? [])
      .find((other) => other !== pkg && coveredChoice(expression, ownTexts(other).map((text) => text.body)));
    if (sibling) texts = ownTexts(sibling);
  }
  if (covered()) return { expression, texts };
  // Pick the most common license the crate allows and add its standard text.
  const rank = (choice) => Math.max(...choice.map((id) => {
    const index = preferred.indexOf(id.split(/ WITH /i)[0]);
    return index < 0 ? preferred.length : index;
  }));
  const choice = [...licenseChoices(expression)].sort((a, b) => rank(a) - rank(b))[0];
  const found = new Set(texts.flatMap((text) => licensesIn(text.body)));
  for (const id of choice) {
    for (const part of id.split(/ WITH /i)) {
      if (!found.has(part)) texts.push({ body: standardText(part, pkg), standard: true });
    }
  }
  if (!covered()) throw new Error(`${pkg.name} ${pkg.version}: no full text found for "${expression}"`);
  return { expression, texts };
}

const intro = (count, standard) => `
# Third-party licenses: pop_OUT for Windows, Linux and macOS

<!-- Generated by \`npm run licenses\` from the Cargo.lock files. Don't edit it by hand. -->

The pop_OUT program, and the rules inside it (\`popout.wasm\`), are built from the ${count} open-source
Rust libraries ("crates") listed here. This file gives each one's license and the copyright, license
and NOTICE files it ships, copied word for word from the crate as published on crates.io. pop_OUT's
own MIT license is installed next to this file, and \`THIRD_PARTY_NOTICES.md\` covers the other parts
of the package.

- The list includes a few crates that are only built for one of those systems or for others, or only
  run while building. They are listed anyway, so the file is the same for every package.
- When a crate offers a choice of licenses (for example "MIT OR Apache-2.0"), every license file
  it ships is included.
- Texts that several crates share are printed once, under the numbers the crate list links to.
- A crate that ships no license file gets those of a crate published from the same repository
  under the same license. ${standard} crates have neither; for them this file adds the standard
  text of their license, with a copyright line naming the authors the crate lists. They are marked
  "(standard text)" where each text lists the crates that use it.
`;

const metadata = (cwd) => JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--locked'], {
  cwd, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024,
})).packages;
const lockOf = (dir) => readFileSync(join(dir, 'Cargo.lock'), 'utf8');

function generate() {
  const byId = new Map([...metadata(rules), ...metadata(app)].map((pkg) => [`${pkg.name} ${pkg.version}`, pkg]));
  // Cargo.lock's own order (by name, then version) keeps the file the same on every machine.
  const locked = cratesInside(lockOf(app), lockOf(rules));
  const missing = locked.filter((pkg) => !byId.has(`${pkg.name} ${pkg.version}`));
  if (missing.length) {
    throw new Error(`cargo metadata doesn't know ${missing.map((pkg) => `${pkg.name} ${pkg.version}`).join(', ')}`);
  }
  const thirdParty = locked.map((pkg) => byId.get(`${pkg.name} ${pkg.version}`));

  const byRepository = new Map();
  for (const pkg of thirdParty) {
    const repository = repositoryOf(pkg);
    if (repository) byRepository.set(repository, [...(byRepository.get(repository) ?? []), pkg]);
  }
  const texts = [];
  const indexOf = new Map();
  const standard = [];
  const crates = thirdParty.map((pkg) => {
    const { expression, texts: own } = noticesFor(pkg, byRepository);
    if (own.some((text) => text.standard)) standard.push(`${pkg.name} ${pkg.version}`);
    const indexes = own.map((text) => {
      // Texts with the same words, wrapped differently, are printed once.
      const words = text.body.replace(/\s+/g, ' ');
      if (!indexOf.has(words)) {
        indexOf.set(words, texts.length);
        texts.push(text.body);
      }
      return { index: indexOf.get(words), standard: text.standard };
    });
    return {
      name: pkg.name,
      version: pkg.version,
      license: expression,
      authors: authorNames(pkg.authors),
      texts: [...new Set(indexes.map((text) => text.index))],
      standard: indexes.filter((text) => text.standard).map((text) => text.index),
    };
  });
  if (process.argv.includes('--verbose')) console.error(`Standard texts added for: ${standard.join(', ')}`);
  return renderLicenses({ crates, texts, intro: intro(crates.length, standard.length) });
}

const text = generate();
if (process.argv.includes('--check')) {
  const current = existsSync(output) ? readFileSync(output, 'utf8') : '';
  if (current !== text) {
    console.error('packaging/THIRD_PARTY_LICENSES.md is out of date with Cargo.lock. Run `npm run licenses` in desktop/ and commit it.');
    process.exit(1);
  }
  console.log('THIRD_PARTY_LICENSES.md matches Cargo.lock.');
} else {
  writeFileSync(output, text);
  console.log(`Wrote ${output} (${Math.round(text.length / 1024)} KB).`);
}
