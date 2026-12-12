// EXT-12: small status text ("On track", "Paused", "Saved", warnings) was below the WCAG AA
// contrast of 4.5:1 in light mode. This reads the colours straight from the style sheets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

type Palette = Record<string, string>;

/** The custom properties of the first :root block, and of the dark-mode :root block on top. */
function palettes(file: string): { light: Palette; dark: Palette } {
  const css = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
  const vars = (block: string): Palette =>
    Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{3,6})\b/gi)].map((m) => [m[1], m[2]]));
  const light = vars(/:root\s*{([^}]*)}/.exec(css)![1]);
  const darkBlock = /prefers-color-scheme:\s*dark\)\s*{\s*:root\s*{([^}]*)}/.exec(css)![1];
  return { light, dark: { ...light, ...vars(darkBlock) } };
}

function luminance(hex: string): number {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = ['--fg', '--muted', '--ok', '--bad', '--warn'];
const cases = [
  { file: 'popup/popup.css', backgrounds: ['--bg'] },
  { file: 'options/options.css', backgrounds: ['--card', '--bg'] },
];

for (const { file, backgrounds } of cases) {
  for (const mode of ['light', 'dark'] as const) {
    test(`${file} (${mode}): text colours reach 4.5:1`, () => {
      const p = palettes(file)[mode];
      for (const fg of TEXT) {
        for (const bg of backgrounds) {
          const r = ratio(p[fg], p[bg]);
          assert.ok(r >= 4.5, `${fg} ${p[fg]} on ${bg} ${p[bg]}: ${r.toFixed(2)}:1`);
        }
      }
    });
  }
}
