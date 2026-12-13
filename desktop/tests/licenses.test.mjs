import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  cleanText, coveredChoice, licenseChoices, licensesIn, lockedPackages, parseLicenses, renderLicenses,
} from '../scripts/licenses.mjs';

const standard = (id) => readFileSync(new URL(`../scripts/license-texts/${id}.txt`, import.meta.url), 'utf8');
const apacheNote = `Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0`;

test('license expressions read as choices, old slash style included', () => {
  assert.deepEqual(licenseChoices('MIT OR Apache-2.0'), [['MIT'], ['Apache-2.0']]);
  assert.deepEqual(licenseChoices('MIT/Apache-2.0'), [['MIT'], ['Apache-2.0']]);
  assert.deepEqual(licenseChoices('Apache-2.0 / MIT'), [['Apache-2.0'], ['MIT']]);
  assert.deepEqual(licenseChoices('BSD-3-Clause AND MIT'), [['BSD-3-Clause', 'MIT']]);
  assert.deepEqual(licenseChoices('(MIT OR Apache-2.0) AND Unicode-3.0'), [['MIT', 'Unicode-3.0'], ['Apache-2.0', 'Unicode-3.0']]);
  assert.deepEqual(
    licenseChoices('Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT'),
    [['Apache-2.0 WITH LLVM-exception'], ['Apache-2.0'], ['MIT']],
  );
  for (const broken of ['', 'MIT OR', '(MIT', 'AND MIT', 'MIT Apache-2.0', 'Apache-2.0 WITH']) {
    assert.throws(() => licenseChoices(broken), /Can't read/, broken);
  }
});

test('only a full license text counts, not a one-paragraph "Licensed under" note', () => {
  for (const id of ['MIT', 'Apache-2.0', 'MPL-2.0', 'BSD-3-Clause']) assert.deepEqual(licensesIn(standard(id)), [id], id);
  assert.deepEqual(licensesIn(apacheNote), []);
  assert.deepEqual(licensesIn('MIT OR Apache-2.0'), []);
  // Cut off before its last section, the Apache text is not whole.
  assert.deepEqual(licensesIn(standard('Apache-2.0').split('9. Accepting Warranty')[0]), []);
});

test('the same license, wrapped and formatted differently, is still found', () => {
  const markdown = `# MIT License\n\n**Copyright (c) 2024 Someone**\n\n${standard('MIT').replace(/\n/g, ' ')}`;
  assert.deepEqual(licensesIn(markdown), ['MIT']);
  assert.deepEqual(licensesIn(standard('MIT').replace(/\n/g, '\r\n')), ['MIT']);
});

test('a crate is covered when the full text of one of its choices is there', () => {
  assert.deepEqual(coveredChoice('MIT OR Apache-2.0', [apacheNote, standard('MIT')]), ['MIT']);
  assert.equal(coveredChoice('Apache-2.0', [apacheNote]), null);
  assert.equal(coveredChoice('BSD-3-Clause AND MIT', [standard('MIT')]), null);
  assert.deepEqual(coveredChoice('BSD-3-Clause AND MIT', [standard('MIT'), standard('BSD-3-Clause')]), ['BSD-3-Clause', 'MIT']);
  // An exception needs its own text next to the license's.
  assert.equal(coveredChoice('Apache-2.0 WITH LLVM-exception', [standard('Apache-2.0')]), null);
  const llvm = '---- LLVM Exceptions to the Apache 2.0 License ----\nAs an exception, ...';
  assert.deepEqual(coveredChoice('Apache-2.0 WITH LLVM-exception', [standard('Apache-2.0'), llvm]), ['Apache-2.0 WITH LLVM-exception']);
});

test('license files are compared without line endings, trailing spaces or a byte-order mark', () => {
  assert.equal(cleanText('﻿\n\nCopyright (c) A  \r\n\r\nText\t\r\n\n'), 'Copyright (c) A\n\nText');
});

test('Cargo.lock packages are read with their source', () => {
  const lock = `version = 4

[[package]]
name = "pop-out-desktop"
version = "0.3.0"
dependencies = [
 "serde",
]

[[package]]
name = "serde"
version = "1.0.230"
source = "registry+https://github.com/rust-lang/crates.io-index"
checksum = "abc"
`;
  assert.deepEqual(lockedPackages(lock), [
    { name: 'pop-out-desktop', version: '0.3.0', source: null },
    { name: 'serde', version: '1.0.230', source: 'registry+https://github.com/rust-lang/crates.io-index' },
  ]);
});

test('the file reads back exactly as written, even when a text holds backticks', () => {
  const tricky = 'Use ``` fences:\n```\ncode\n```';
  const crates = [
    { name: 'a', version: '1.0.0', license: 'MIT', authors: ['Ann'], texts: [0, 1], standard: [] },
    { name: 'b-c', version: '0.2.0+1', license: 'MIT OR Apache-2.0', authors: [], texts: [0], standard: [0] },
  ];
  const markdown = renderLicenses({ crates, texts: [cleanText(standard('MIT')), tricky], intro: '# Title' });
  assert.match(markdown, /^- \*\*a\*\* 1\.0\.0 · MIT · by Ann · \[T1\]\(#t1\) \[T2\]\(#t2\)$/m);
  assert.match(markdown, /^MIT · used by a 1\.0\.0, b-c 0\.2\.0\+1 \(standard text\)$/m);
  assert.match(markdown, /^````text$/m);
  const parsed = parseLicenses(markdown);
  assert.deepEqual(parsed.crates, [
    { name: 'a', version: '1.0.0', license: 'MIT', texts: [1, 2] },
    { name: 'b-c', version: '0.2.0+1', license: 'MIT OR Apache-2.0', texts: [1] },
  ]);
  assert.equal(parsed.texts.get(1), cleanText(standard('MIT')));
  assert.equal(parsed.texts.get(2), tricky);
});
