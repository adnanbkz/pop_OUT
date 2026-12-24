// Which characters a .woff2 font can draw: just enough of the format to read its "cmap" table.
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

const CMAP = 0; // its number in the format's list of known tables

export function lettersOf(font: string): Set<number> {
  const file = readFileSync(new URL(`../../design/fonts/${font}`, import.meta.url));
  let at = 48;
  const size = () => {
    for (let n = 0; ; ) {
      const byte = file[at++];
      n = n * 128 + (byte & 127);
      if (!(byte & 128)) return n;
    }
  };
  const tables = Array.from({ length: file.readUInt16BE(12) }, () => {
    const flags = file[at++];
    const id = flags & 63;
    if (id === 63) at += 4;
    const full = size();
    // "glyf" (10) and "loca" (11) are stored changed unless the version is 3; the others when it isn't 0.
    const changed = id === 10 || id === 11 ? flags >> 6 !== 3 : flags >> 6 !== 0;
    return { id, length: changed ? size() : full };
  });
  const data = brotliDecompressSync(file.subarray(at, at + file.readUInt32BE(20)));
  const letters = new Set<number>();
  let start = 0;
  for (const { id, length } of tables) {
    if (id === CMAP) readCmap(data.subarray(start, start + length), letters);
    start += length;
  }
  return letters;
}

function readCmap(cmap: Buffer, letters: Set<number>): void {
  const add = (from: number, to: number) => {
    for (let c = from; c <= to && c < 0xffff; c++) letters.add(c);
  };
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const at = cmap.readUInt32BE(8 + i * 8);
    if (cmap.readUInt16BE(at) !== 4) continue;
    const segments = cmap.readUInt16BE(at + 6) / 2;
    for (let s = 0; s < segments; s++) add(cmap.readUInt16BE(at + 16 + (segments + s) * 2), cmap.readUInt16BE(at + 14 + s * 2));
  }
}
