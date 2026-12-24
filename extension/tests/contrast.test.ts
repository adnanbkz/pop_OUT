// EXT-12: text has to be readable (WCAG AA, 4.5:1) in every place. windows/tests/contrast.test.ts does it
// for design/retro.css, the look both apps share; this is for what only the extension has: the colours that
// travel to web pages, the few rules of its own style sheets, and the bubble drawn on a page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSource } from './helpers/load-source.ts';

const { BUBBLE_COLORS, COLOR_NAMES, PLACES } = await loadSource<typeof import('../src/shared/themes.ts')>('src/shared/themes.ts');
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const retro = read('../../design/retro.css').replace(/\/\*[\s\S]*?\*\//g, '');

function palette(place: string): Map<string, string> {
  const body = new RegExp(`\\[data-theme="${place}"\\]\\s*\\{([^}]*)\\}`).exec(retro)?.[1];
  assert.ok(body, `no colours for ${place}`);
  return new Map([...body.matchAll(/([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('the places are the ones of the shared look', () => {
  const themes = [...retro.matchAll(/\[data-theme="(\w+)"\]\s*\{/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(themes)].sort(), [...PLACES].sort());
});

for (const place of PLACES) {
  const c = BUBBLE_COLORS[place];

  test(`${place}: the bubble on a page has the colours of design/retro.css`, () => {
    const vars = palette(place);
    for (const [name, variable] of Object.entries(COLOR_NAMES)) {
      assert.equal(c[name as keyof typeof c], vars.get(variable)?.toLowerCase(), `${name} (${variable})`);
    }
  });

  test(`${place}: every text of the bubble reaches 4.5:1, and the focus outline 3:1`, () => {
    // Who is written on what, in the CSS of src/overlay.ts.
    const text = [['text', 'card'], ['muted', 'card'], ['text', 'raise'], ['onBrand', 'brand'], ['onBrand', 'up'], ['text', 'well']] as const;
    for (const [ink, on] of text) assert.ok(ratio(c[ink], c[on]) >= 4.5, `${ink} on ${on}: ${ratio(c[ink], c[on]).toFixed(2)}`);
    assert.ok(ratio(c.focus, c.card) >= 3, `focus on card: ${ratio(c.focus, c.card).toFixed(2)}`);
  });
}

test('the popup, Settings and the bubble bring no colour of their own', () => {
  for (const file of ['../src/popup/popup.css', '../src/options/options.css', '../src/overlay.ts']) {
    // A mask only says which part is seen: its colour is never on screen.
    const css = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/mask(-image)?:[^;]+;/g, '');
    assert.deepEqual([...css.matchAll(/[:\s(]#[0-9a-f]{3,8}\b/gi)].map((m) => m[0].trim()), [], file);
  }
});

test('the pages load the shared look and one small sheet of their own', () => {
  for (const page of ['popup/popup', 'options/options']) {
    const css = [...read(`../src/${page}.html`).matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(css, ['../retro.css', `${page.split('/')[1]}.css`]);
  }
});
