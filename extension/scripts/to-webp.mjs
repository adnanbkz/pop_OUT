// The pets ship as lossless WebP: the same pixels as the PNG, a third to a tenth of the size,
// so the download stays small. Uses cwebp from Google's libwebp (macOS: brew install webp).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Save a PNG (bytes) as a lossless WebP at `out`. */
export function writeLosslessWebp(png, out) {
  const dir = mkdtempSync(join(tmpdir(), 'pop-out-webp-'));
  try {
    const input = join(dir, 'sheet.png');
    writeFileSync(input, png);
    // -exact keeps even the colour of fully transparent pixels: truly lossless.
    execFileSync('cwebp', ['-quiet', '-lossless', '-z', '9', '-exact', input, '-o', out]);
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error('cwebp not found: install libwebp (macOS: brew install webp) and run again.');
    throw e;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
