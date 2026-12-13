// Small text must reach WCAG AA (4.5:1). Reads the theme colours straight from style.css.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

type RGB = [number, number, number];
const css = readFileSync(new URL('../src/ui/style.css', import.meta.url), 'utf8');

function themeVars(theme: string): Record<string, string> {
  const start = css.indexOf(`[data-theme="${theme}"] {`);
  assert.ok(start >= 0, theme);
  const body = css.slice(start, css.indexOf('\n}', start));
  const vars: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}

function parse(value: string, vars: Record<string, string>): { c: RGB; a: number } {
  const ref = value.match(/^var\(--([\w-]+)\)$/);
  if (ref) return parse(vars[ref[1]], vars);
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) return { c: [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) as RGB, a: 1 };
  const rgba = value.match(/^rgba?\(([^)]+)\)$/);
  assert.ok(rgba, `can't read colour ${value}`);
  const [r, g, b, a = 1] = rgba[1].split(',').map(Number);
  return { c: [r, g, b], a };
}

const over = (top: RGB, a: number, under: RGB): RGB => top.map((v, i) => v * a + under[i] * (1 - a)) as RGB;
const lum = (c: RGB) => {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (x: RGB, y: RGB) => {
  const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
};

for (const theme of ['paper', 'butter', 'matcha']) {
  test(`${theme}: grey text and coloured chip text reach 4.5:1`, () => {
    const v = themeVars(theme);
    const bg = parse(v.bg, v).c;
    const white: RGB = [255, 255, 255];
    const sidebar = parse(v['bg-sidebar'], v);
    const plain = [bg, white, over(sidebar.c, sidebar.a, bg), parse(v['bg-input'], v).c];
    const muted = parse(v.muted, v).c;
    for (const back of plain) assert.ok(ratio(muted, back) >= 4.5, `muted ${ratio(muted, back).toFixed(2)}`);
    for (const name of ['accent', 'ok', 'bad', 'warn']) {
      const ink = parse(v[`${name}-ink`] ?? `var(--${name})`, v).c;
      const base = parse(v[name], v).c;
      // Chips put this text on a 11-16% tint of the same colour, on white or the page.
      const tints = [0.11, 0.16].flatMap((a) => [over(base, a, white), over(base, a, bg)]);
      for (const back of [...plain, ...tints]) {
        assert.ok(ratio(ink, back) >= 4.5, `${name}-ink ${ratio(ink, back).toFixed(2)}`);
      }
    }
  });
}

test('coloured text uses the -ink colours, not the fill colours', () => {
  assert.doesNotMatch(css, /^\s*color: var\(--(accent|ok|bad|warn)\)/m);
});
