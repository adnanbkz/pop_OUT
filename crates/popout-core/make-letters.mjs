// Writes src/letters.rs: every character JavaScript's \p{L} and \p{N} match, as ranges.
// Rust's own char::is_alphanumeric also takes vowel marks (Arabic, Hindi), which would make some
// site names compare differently from the Windows app. Run: node make-letters.mjs
import { writeFileSync } from 'node:fs';

const letter = /[\p{L}\p{N}]/u;
const ranges = [];
let start = -1;
for (let c = 0x80; c <= 0x110000; c++) {
  const surrogate = c >= 0xd800 && c < 0xe000;
  const is = c < 0x110000 && !surrogate && letter.test(String.fromCodePoint(c));
  if (is && start < 0) start = c;
  if (!is && start >= 0) {
    ranges.push([start, c - 1]);
    start = -1;
  }
}
const hex = (n) => `0x${n.toString(16)}`;
let body = '';
let line = '   ';
for (const [a, b] of ranges) {
  const item = ` (${hex(a)}, ${hex(b)}),`;
  if (line.length + item.length > 100) {
    body += `${line}\n`;
    line = '   ';
  }
  line += item;
}
body += `${line}\n`;
writeFileSync(
  new URL('src/letters.rs', import.meta.url),
  `// Made by make-letters.mjs (Unicode ${process.versions.unicode}). Do not edit by hand.

/// Letters and numbers outside ASCII, as first and last character of each range.
#[rustfmt::skip]
pub const RANGES: [(u32, u32); ${ranges.length}] = [
${body}];
`,
);
