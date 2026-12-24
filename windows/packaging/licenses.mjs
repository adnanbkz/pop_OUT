// Helpers for THIRD_PARTY_LICENSES.md, the file that carries the license and copyright notices of
// every Rust crate compiled into pop_OUT. They are pure, so the tests can read the committed file
// back and check it against Cargo.lock without cargo.

const blocksOf = (lockText) => lockText.replace(/\r/g, '').split(/^\[\[package\]\]$/m).slice(1);

/** The [[package]] entries of a Cargo.lock. Crates without a source are pop_OUT's own. */
export function lockedPackages(lockText) {
  return blocksOf(lockText).map((block) => {
    const field = (key) => block.match(new RegExp(`^${key} = "([^"]*)"$`, 'm'))?.[1] ?? null;
    return { name: field('name'), version: field('version'), source: field('source') };
  });
}

/** The entries of a Cargo.lock that one of its packages needs, directly or through others. */
export function packagesBehind(lockText, root) {
  const needs = blocksOf(lockText).map((block) =>
    [...(/^dependencies = \[([\s\S]*?)^\]/m.exec(block)?.[1] ?? '').matchAll(/"([^" ]+)(?: ([^" ]+))?/g)]);
  const packages = lockedPackages(lockText);
  const found = new Set();
  const add = (name, version) => packages.forEach((pkg, at) => {
    // A lock file only writes the version of a crate when it has more than one of it.
    if (found.has(pkg) || pkg.name !== name || (version && pkg.version !== version)) return;
    found.add(pkg);
    for (const [, next, itsVersion] of needs[at]) add(next, itsVersion);
  });
  add(root);
  return packages.filter((pkg) => found.has(pkg) && pkg.name !== root);
}

/** Every crate of others inside pop_OUT, in the order of a Cargo.lock: the program and its rules. */
export function cratesInside(appLock, rulesLock) {
  const all = [...lockedPackages(appLock), ...packagesBehind(rulesLock, 'popout-wasm')].filter((pkg) => pkg.source);
  const unique = new Map(all.map((pkg) => [`${pkg.name} ${pkg.version}`, pkg]));
  return [...unique.values()].sort((a, b) => (a.name === b.name ? 0 : a.name < b.name ? -1 : 1));
}

/**
 * Reads a Cargo license expression ("MIT OR Apache-2.0", the older "MIT/Apache-2.0", or
 * "(MIT OR Apache-2.0) AND Unicode-3.0") as a list of choices. Each choice lists licenses that
 * all apply together; a crate may be used under any one of its choices.
 */
export function licenseChoices(expression) {
  const tokens = String(expression).replace(/\//g, ' OR ').match(/[()]|[^\s()]+/g) ?? [];
  let at = 0;
  const next = () => tokens[at]?.toUpperCase();
  const fail = () => {
    throw new Error(`Can't read the license expression "${expression}"`);
  };
  const anyOf = () => {
    let choices = allOf();
    while (next() === 'OR') {
      at += 1;
      choices = [...choices, ...allOf()];
    }
    return choices;
  };
  const allOf = () => {
    let choices = single();
    while (next() === 'AND') {
      at += 1;
      const right = single();
      choices = choices.flatMap((left) => right.map((more) => [...left, ...more]));
    }
    return choices;
  };
  const single = () => {
    const token = tokens[at++];
    if (token === '(') {
      const inner = anyOf();
      if (tokens[at++] !== ')') fail();
      return inner;
    }
    if (!token || /^(AND|OR|WITH|\))$/i.test(token)) fail();
    if (next() === 'WITH') {
      const exception = tokens[at + 1];
      if (!exception || /^[()]$/.test(exception)) fail();
      at += 2;
      return [[`${token} WITH ${exception}`]];
    }
    return [[token]];
  };
  const choices = anyOf();
  if (at !== tokens.length) fail();
  return choices;
}

// Lower case, one space between words, no Markdown marks or curly quotes: license files wrap and
// format the same words in many ways.
const flatten = (text) => text.toLowerCase()
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/[*#`>]/g, ' ').replace(/\s+/g, ' ');

const mitGrant = /permission is hereby granted, free of charge, to any person obtaining a copy of this software/;
const mitCondition = /the above copyright notice and this permission notice (\(including the next paragraph\) )?shall be included/;
const isc = /permission to use, copy, modify, and(\/or)? distribute this software for any purpose with or without fee is hereby granted/;

// Phrases only found in the full text of each license, not in a one-line "Licensed under" note.
// Apache-2.0 asks for its whole text (section 4a), so its first and last sections must be there.
const fullText = {
  'MIT': (t) => mitGrant.test(t) && mitCondition.test(t),
  'MIT-0': (t) => mitGrant.test(t) && !mitCondition.test(t),
  'Apache-2.0': (t) => /apache license,? version 2\.0, january 2004/.test(t)
    && /terms and conditions for use, reproduction, and distribution/.test(t)
    && /accepting warranty or additional liability/.test(t),
  'LLVM-exception': (t) => /llvm exceptions to the apache 2\.0 license/.test(t),
  'MPL-2.0': (t) => /mozilla public license,? version 2\.0/.test(t) && /exhibit a - source code form license notice/.test(t),
  'Unicode-3.0': (t) => /unicode license v3/.test(t) && /permission is hereby granted, free of charge, to any person obtaining a copy of data files/.test(t),
  'BSD-3-Clause': (t) => /redistribution and use in source and binary forms, with or without modification, are permitted/.test(t)
    && /neither the name of/.test(t),
  'ISC': (t) => isc.test(t) && /provided that the above copyright notice and this permission notice appear in all copies/.test(t),
  '0BSD': (t) => isc.test(t) && /is hereby granted\. the software is provided "as is"/.test(t),
  'Zlib': (t) => /this software is provided 'as-is', without any express or implied warranty/.test(t)
    && /permission is granted to anyone to use this software for any purpose/.test(t),
  'Unlicense': (t) => /this is free and unencumbered software released into the public domain/.test(t),
  'CC0-1.0': (t) => /cc0 1\.0 universal/.test(t) && /statement of purpose/.test(t),
  'BSL-1.0': (t) => /boost software license - version 1\.0/.test(t),
  'LGPL-2.1-or-later': (t) => /gnu lesser general public license version 2\.1/.test(t),
};

/** The licenses whose full text appears in a license file, by SPDX id. */
export function licensesIn(text) {
  const flat = flatten(text);
  return Object.keys(fullText).filter((id) => fullText[id](flat));
}

/** Whether the full text of every license in a choice, and of its exceptions, is in `found`. */
function covers(choice, found) {
  return choice.every((id) => id.split(/ WITH /i).every((part) => found.has(part)));
}

/** The first choice of a crate's license that the given texts fully carry, or null. */
export function coveredChoice(expression, texts) {
  const found = new Set(texts.flatMap(licensesIn));
  return licenseChoices(expression).find((choice) => covers(choice, found)) ?? null;
}

/** Same text, same notice: line endings, trailing spaces and outer blank lines don't count. */
export function cleanText(text) {
  return text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n')
    .map((line) => line.trimEnd()).join('\n').replace(/^\n+|\n+$/g, '');
}

const fenceFor = (body) => '`'.repeat(Math.max(3, ...[...body.matchAll(/`+/g)].map((run) => run[0].length + 1)));
const crateLine = /^- \*\*(\S+)\*\* (\S+) · (.+?) · (?:by .+ · )?((?:\[T\d+\]\(#t\d+\) ?)+)$/;

/**
 * Writes the file. `crates` is sorted, each with name, version, license, authors, the indexes of
 * its texts and of those that are standard texts added for it; each text body appears once.
 */
export function renderLicenses({ crates, texts, intro }) {
  const users = texts.map(() => []);
  for (const crate of crates) {
    for (const index of crate.texts) {
      const standard = crate.standard?.includes(index) ? ' (standard text)' : '';
      users[index].push(`${crate.name} ${crate.version}${standard}`);
    }
  }
  const lines = [intro.trim(), '', '## Crates', ''];
  for (const crate of crates) {
    const by = crate.authors.length ? ` · by ${crate.authors.join(', ')}` : '';
    const links = crate.texts.map((index) => `[T${index + 1}](#t${index + 1})`).join(' ');
    lines.push(`- **${crate.name}** ${crate.version} · ${crate.license}${by} · ${links}`);
  }
  lines.push('', '## License texts');
  texts.forEach((body, index) => {
    const kinds = licensesIn(body);
    const fence = fenceFor(body);
    lines.push('', `### T${index + 1}`, '');
    lines.push(`${kinds.length ? kinds.join(', ') : 'Notice'} · used by ${users[index].join(', ')}`);
    lines.push('', `${fence}text`, body, fence);
  });
  return lines.join('\n') + '\n';
}

/** Reads a rendered file back: each crate with its license and texts, and each text by number. */
export function parseLicenses(markdown) {
  const crates = [];
  for (const line of markdown.split('\n')) {
    const match = line.match(crateLine);
    if (!match) continue;
    const [, name, version, license, links] = match;
    crates.push({ name, version, license, texts: [...links.matchAll(/\[T(\d+)\]/g)].map((link) => Number(link[1])) });
  }
  const texts = new Map();
  for (const [, number, section] of markdown.matchAll(/^### T(\d+)\n([\s\S]*?)(?=^### T\d+$|(?![\s\S]))/gm)) {
    const body = section.match(/^(`{3,})text\n([\s\S]*?)\n\1$/m);
    if (body) texts.set(Number(number), body[2]);
  }
  return { crates, texts };
}
