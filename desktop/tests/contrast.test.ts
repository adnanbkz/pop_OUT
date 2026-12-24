// Text must reach WCAG AA (4.5:1), and big text, icons and the focus outline 3:1, in every theme.
// The colours are read from design/retro.css, the sheet every window loads.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

type RGB = [number, number, number];

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = read('../../design/retro.css').replace(/\/\*[\s\S]*?\*\//g, '');

/** The themes a person can pick, read from the type so a new one is tested from day one. */
const themeType = /export type Theme = ([^;]+);/.exec(read('../src/shared/types.ts'))?.[1] ?? '';
const themes = [...themeType.matchAll(/'(\w+)'/g)].map((m) => m[1]).filter((name) => name !== 'auto');

/** What one theme says about its colours: `--text` → `#43263a`. */
function palette(theme: string): Map<string, string> {
  const body = new RegExp(`\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`).exec(css)?.[1];
  assert.ok(body, `no colours for ${theme}`);
  return new Map([...body.matchAll(/([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const hex = (value: string): RGB => {
  const digits = /^#([0-9a-f]{6})$/i.exec(value)?.[1];
  assert.ok(digits, `can't read the colour ${value}`);
  return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16)) as RGB;
};
const mix = (top: RGB, under: RGB, share: number) => top.map((v, i) => v * share + under[i] * (1 - share)) as RGB;
const lum = (c: RGB) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (x: RGB, y: RGB) => {
  const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
};

/** Who is written on what. A colour that is not a variable is the one the rule itself has. */
const TEXT: Array<[ink: string, on: string[]]> = [
  ['--text', ['--card', '--raise', '--well', '--wall']],
  ['--muted', ['--card', '--raise', '--well']],
  ['--on-brand', ['--brand', '--brand-up']], // --brand-up: any button under the mouse
  ['--on-bar', ['--bar', '--ink']],
  ['--on-bar-soft', ['--bar']],
  ['--brand', ['--bar']],
  [colorOf('.btn.good'), ['--ok']],
  [colorOf('.btn.stop'), ['--bad']],
  [colorOf('.strip.warn'), ['--warn']],
];
const BIG: typeof TEXT = [
  ['--warn', ['--ink']], // the clock on the wall
  ['--ok-ink', ['--card', '--well']], // icons
  ['--bad-ink', ['--card', '--well']],
  ['--focus', ['--card', '--well', '--wall']],
  ['--rim', ['--card', '--well', '--wall']], // the outline of a field to type in
  ['--ok', ['--ink']], // how much is done
];

/** The colour a rule writes with. */
function colorOf(selector: string): string {
  const body = new RegExp(`(?:^|\\})\\s*${selector.replaceAll('.', '\\.')} \\{([^}]*)\\}`, 'm').exec(css)?.[1] ?? '';
  const color = /(?:^|[;\s])color: ([^;}]+)/.exec(body)?.[1];
  assert.ok(color, `${selector} has no colour of its own any more: update this test`);
  return color.trim();
}

test('both windows load the shared look and nothing else', () => {
  for (const page of ['../src/ui/index.html', '../src/overlay/overlay.html']) {
    assert.deepEqual([...read(page).matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]), ['retro.css'], page);
  }
});

test('the automatic theme picks a light place in light Windows and a dark one in dark Windows', () => {
  const picks = /prefers-color-scheme: light\)'\)\.matches \? '(\w+)' : '(\w+)'/.exec(read('../src/ui/app-state.ts'))?.slice(1);
  assert.ok(picks, 'resolvedTheme() changed: update this test');
  assert.deepEqual(picks.map((theme) => palette(theme).get('color-scheme')), ['light', 'dark']);
});

test('text is only written in colours this test knows', () => {
  // A new colour in a rule has to be added to the lists above, on what it is written on.
  const known = new Set([...TEXT, ...BIG].map(([ink]) => ink));
  const used = [...css.matchAll(/(?:^|[;{\s])color: ([^;}]+)/g)].map((m) => m[1].trim().replace(/^var\((--[\w-]+)\)$/, '$1'));
  const strange = [...new Set(used)].filter((c) => c !== 'inherit' && !known.has(c));
  assert.deepEqual(strange, ['--bad'], 'the hearts that fly off the pet are the only decoration');
});

const names = [...palette('paper').keys()];

for (const theme of themes) {
  const vars = palette(theme);
  const paint = (name: string) => hex(name.startsWith('--') ? (vars.get(name) ?? '') : name);

  test(`${theme}: has every colour, and says if it is light or dark`, () => {
    assert.deepEqual([...vars.keys()].sort(), [...names].sort());
    assert.equal(vars.get('color-scheme'), lum(paint('--card')) > lum(paint('--text')) ? 'light' : 'dark');
  });

  for (const [what, pairs, min] of [['text', TEXT, 4.5], ['big text, icons and outlines', BIG, 3]] as const) {
    test(`${theme}: ${what} reach ${min}:1`, () => {
      const faint = pairs.flatMap(([ink, backs]) =>
        backs
          .map((on) => ({ pair: `${ink} on ${on}`, got: ratio(paint(ink), paint(on)) }))
          .filter(({ got }) => got < min)
          .map(({ pair, got }) => `${pair}: ${got.toFixed(2)}`),
      );
      assert.deepEqual(faint, []);
    });
  }

  test(`${theme}: the window buttons can be read under the mouse`, () => {
    assert.ok(ratio(paint('--on-bar'), mix([255, 255, 255], paint('--bar'), 0.12)) >= 4.5);
  });
}
