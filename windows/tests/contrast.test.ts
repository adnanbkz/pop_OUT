// Small text must reach WCAG AA (4.5:1) and outlines 3:1 in every theme, as the window really shows it:
// this reads the stylesheets index.html links, in that order, and picks each value the way a browser does
// (!important, then selector specificity, then the later rule).
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

type RGB = [number, number, number];
type Paint = { c: RGB; a: number };
type Rule = { selectors: string[]; decls: Map<string, { value: string; important: boolean }> };
/** Just enough of an element to match simple selectors: `:root`, `.a.b:hover`, `[data-theme="x"]`. */
type El = { tag: string; classes?: string[]; attrs?: Record<string, string>; states?: string[] };

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const html = read('../src/ui/index.html');
const sheets = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
const css = sheets.map((name) => read(`../src/ui/${name}`)).join('\n');

/** Splits on `sep`, but not inside brackets or quotes (`rgba(0, 0, 0)`, `url("a;b")`). */
function split(text: string, sep: string): string[] {
  const parts = [''];
  let depth = 0;
  let quote = '';
  for (const ch of text) {
    if (quote) quote = ch === quote ? '' : quote;
    else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    if (ch === sep && !depth && !quote) parts.push('');
    else parts[parts.length - 1] += ch;
  }
  return parts.map((p) => p.trim()).filter(Boolean);
}

function parseRules(source: string): Rule[] {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Rule[] = [];
  let at = 0;
  for (let open = text.indexOf('{'); open >= 0; open = text.indexOf('{', at)) {
    const prelude = text.slice(at, open).trim();
    let end = open + 1;
    for (let depth = 1; depth; end++) depth += text[end] === '{' ? 1 : text[end] === '}' ? -1 : 0;
    const body = text.slice(open + 1, end - 1);
    at = end;
    if (prelude.startsWith('@')) {
      // app.ts turns "auto" into a data-theme, so no palette may hide in a media query this test skips.
      assert.doesNotMatch(body, /--(bg|fg|muted|accent|ok|bad|warn)[\w-]*\s*:/, `palette inside ${prelude}`);
      continue;
    }
    const decls: Rule['decls'] = new Map();
    for (const decl of split(body, ';')) {
      const colon = decl.indexOf(':');
      const raw = decl.slice(colon + 1).trim();
      decls.set(decl.slice(0, colon).trim(), {
        value: raw.replace(/\s*!important$/, ''),
        important: raw.endsWith('!important'),
      });
    }
    rules.push({ selectors: split(prelude, ','), decls });
  }
  return rules;
}

const rules = parseRules(css);

/** Specificity of a selector that matches `el` as [ids, classes, tags], or null if it doesn't match.
 *  Selectors about an element's parents or siblings are left out: none of the checks below need them. */
function match(selector: string, el: El): [number, number, number] | null {
  const spec: [number, number, number] = [0, 0, 0];
  let rest = selector;
  while (rest) {
    const m = rest.match(
      /^(?:(\*)|([a-z][\w-]*)|\.([\w-]+)|\[([\w-]+)(?:="?([^"\]]*)"?)?\]|:not\(([^()]+)\)|:([\w-]+)(?![\w(-]))/i,
    );
    if (!m) return null;
    const [whole, any, tag, cls, attr, value, not, state] = m;
    rest = rest.slice(whole.length);
    if (any) continue;
    if (tag) {
      if (tag !== el.tag) return null;
      spec[2]++;
    } else if (not) {
      if (match(not, el)) return null;
      spec[1]++;
    } else {
      const has = cls
        ? el.classes?.includes(cls)
        : attr
          ? el.attrs?.[attr] !== undefined && (value === undefined || el.attrs[attr] === value)
          : state === 'root'
            ? el.tag === 'html'
            : el.states?.includes(state);
      if (!has) return null;
      spec[1]++;
    }
  }
  return spec;
}

/** Every property that lands on `el`, with the rule it came from. */
function cascade(el: El): Map<string, { value: string; from: Rule }> {
  const won = new Map<string, { value: string; from: Rule; rank: number[] }>();
  rules.forEach((rule, order) => {
    const specs = rule.selectors.map((s) => match(s, el)).filter((s) => s !== null);
    if (!specs.length) return;
    const best = specs.sort((x, y) => y[0] - x[0] || y[1] - x[1] || y[2] - x[2])[0];
    for (const [prop, { value, important }] of rule.decls) {
      const rank = [Number(important), ...best, order];
      const old = won.get(prop)?.rank;
      const diff = old ? rank.map((n, i) => n - old[i]).find((n) => n !== 0) : 1;
      if (diff && diff > 0) won.set(prop, { value, from: rule, rank });
    }
  });
  return won;
}

/** The value of a colour once var() and color-mix() are worked out, with `vars` from the <html> element. */
function paint(value: string, vars: Map<string, { value: string }>): Paint {
  if (value === 'transparent') return { c: [0, 0, 0], a: 0 };
  const ref = value.match(/^var\((--[\w-]+)(?:,\s*(.+))?\)$/);
  if (ref) {
    const next = vars.get(ref[1])?.value ?? ref[2];
    assert.ok(next, `${ref[1]} is not defined`);
    return paint(next, vars);
  }
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((d) => d + d).join('') : hex;
    return { c: [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as RGB, a: 1 };
  }
  const mix = value.match(/^color-mix\(in srgb,(.+)\)$/);
  if (mix) {
    const [first, second] = split(mix[1], ',');
    const share = first.match(/^(.+)\s([\d.]+)%$/);
    assert.ok(share, `can't read colour ${value}`);
    const p = Number(share[2]) / 100;
    const [x, y] = [paint(share[1], vars), paint(second, vars)];
    const a = x.a * p + y.a * (1 - p);
    return { c: x.c.map((v, i) => (v * x.a * p + y.c[i] * y.a * (1 - p)) / (a || 1)) as RGB, a };
  }
  const rgba = value.match(/^rgba?\(([^)]+)\)$/);
  assert.ok(rgba, `can't read colour ${value}`);
  const [r, g, b, a = 1] = rgba[1].split(',').map(Number);
  return { c: [r, g, b], a };
}

const over = (top: Paint, under: RGB): RGB => top.c.map((v, i) => v * top.a + under[i] * (1 - top.a)) as RGB;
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

/** The themes a user can pick, read from the type so a new one is tested from day one. */
const themeType = read('../src/shared/types.ts').match(/export type Theme = ([^;]+);/)?.[1] ?? '';
const themes = [...themeType.matchAll(/'(\w+)'/g)].map((m) => m[1]).filter((name) => name !== 'auto');

const SURFACES = ['--bg', '--bg-sidebar', '--bg-elev', '--bg-card', '--bg-card-strong', '--bg-card-hover', '--bg-input'];
const PALETTE = [
  ...SURFACES,
  ...['--fg', '--fg-soft', '--muted', '--border', '--border-strong', '--accent', '--accent-2', '--accent-fg'],
  ...['--accent-soft', '--ok', '--ok-soft', '--bad', '--bad-soft', '--warn', '--warn-soft', '--track', 'color-scheme'],
];

/** Text and title bar buttons in the states that change their colours. */
const BUTTONS: Record<string, El> = {};
const PLAIN = ['cta-primary', 'btn-solid', 'btn-soft', 'btn-danger-ghost', 'mini-chip-btn', 'plus-fab', 'plus-fab bad', 'plus-fab ips'];
for (const name of [...PLAIN, 'tb-btn', 'tb-btn tb-close', 'tb-lang']) {
  BUTTONS[name] = { tag: 'button', classes: name.split(' ') };
  BUTTONS[`${name}:hover`] = { ...BUTTONS[name], states: ['hover'] };
}
for (const name of ['nav-tab', 'dur-chip', 'sim-chip', 'corner-btn']) {
  BUTTONS[`${name}:hover`] = { tag: 'button', classes: [name], states: ['hover'] };
  BUTTONS[`${name}.active`] = { tag: 'button', classes: [name, 'active'] };
  BUTTONS[`${name}.active:hover`] = { tag: 'button', classes: [name, 'active'], states: ['hover'] };
}

test('index.html loads the pixel skin over the base styles', () => {
  assert.deepEqual(sheets, ['style.css', 'pixel.css']);
});

test('palette colours are only set on a theme, where these tests can see them', () => {
  // match() skips selectors it can't read, so a palette hidden in one would go unchecked.
  const palette = /^--(bg|fg|muted|accent|ok|bad|warn)(-|$)/;
  const stray = rules
    .filter((rule) => [...rule.decls.keys()].some((name) => palette.test(name)))
    .flatMap((rule) => rule.selectors)
    .filter((selector) => !/^(:root|\[data-theme(="\w+")?\])$/.test(selector));
  assert.deepEqual(stray, []);
});

test('the automatic theme only picks themes tested here', () => {
  const body = read('../src/ui/app.ts').match(/function resolvedTheme\(\)[^{]*\{([\s\S]*?)\n\}/)?.[1] ?? '';
  const picks = body.match(/prefers-color-scheme: light\)'\)\.matches \? '(\w+)' : '(\w+)'/)?.slice(1);
  assert.ok(picks, 'resolvedTheme() changed: update this test');
  const scheme = (theme: string) => cascade({ tag: 'html', attrs: { 'data-theme': theme } }).get('color-scheme')?.value;
  for (const pick of picks) assert.ok(themes.includes(pick), pick);
  assert.deepEqual(picks.map(scheme), ['light', 'dark'], 'light Windows gets a light theme, dark gets a dark one');
});

for (const theme of themes) {
  const vars = cascade({ tag: 'html', attrs: { lang: 'en', dir: 'ltr', 'data-theme': theme } });
  const page = paint('var(--bg)', vars).c;
  const surfaces: Array<[string, RGB]> = SURFACES.map((name) => [name, over(paint(`var(${name})`, vars), page)]);
  /** Collects every pair that is too faint, so one run shows the whole list. */
  const checker = () => {
    const faint: string[] = [];
    return {
      /** `glow` is a brightness() filter: it lightens text and fill alike, but white text can't get any lighter. */
      check(what: string, ink: string, backs: Array<[string, RGB]>, min: number, glow = 1) {
        const lit = (c: RGB) => c.map((v) => Math.min(255, v * glow)) as RGB;
        for (const [name, back] of backs) {
          const got = ratio(lit(over(paint(ink, vars), back)), lit(back));
          if (got < min) faint.push(`${what} on ${name}: ${got.toFixed(2)}`);
        }
      },
      done: () => assert.deepEqual(faint, []),
    };
  };

  test(`${theme}: every palette colour is its own, none leaks in from another theme`, () => {
    const leaked = PALETTE.filter((name) => !vars.get(name)?.from.selectors.includes(`[data-theme="${theme}"]`));
    assert.deepEqual(leaked, []);
    const light = lum(page) > lum(paint('var(--fg)', vars).c);
    assert.equal(vars.get('color-scheme')?.value, light ? 'light' : 'dark');
  });

  test(`${theme}: text, grey text and coloured text reach 4.5:1`, () => {
    const { check, done } = checker();
    for (const name of ['--fg', '--fg-soft', '--muted']) check(name, `var(${name})`, surfaces, 4.5);
    for (const name of ['--accent', '--ok', '--bad', '--warn']) {
      // Chips put this text on a tint of the same colour: the theme's own -soft one, or an 11-16% mix.
      const tints = [`var(${name}-soft)`, ...[11, 16].map((p) => `color-mix(in srgb, var(${name}) ${p}%, transparent)`)];
      const chips = tints.flatMap((tint) =>
        surfaces
          .filter(([surface]) => ['--bg', '--bg-card', '--bg-card-strong'].includes(surface))
          .map(([surface, back]): [string, RGB] => [`${tint} over ${surface}`, over(paint(tint, vars), back)]),
      );
      check(`${name}-ink`, `var(${name}-ink)`, [...surfaces, ...chips], 4.5);
    }
    done();
  });

  test(`${theme}: button text reaches 4.5:1`, () => {
    const { check, done } = checker();
    for (const [name, el] of Object.entries(BUTTONS)) {
      const style = cascade(el);
      const ink = style.get('color')?.value ?? 'inherit';
      const fill = paint(style.get('background')?.value ?? 'transparent', vars);
      // A solid fill hides the surface behind it; a see-through one has to work on all of them.
      const backs: Array<[string, RGB]> =
        fill.a === 1 ? [['its fill', fill.c]] : surfaces.map(([surface, back]) => [`its fill over ${surface}`, over(fill, back)]);
      const glow = Number(style.get('filter')?.value.match(/^brightness\(([\d.]+)\)$/)?.[1] ?? 1);
      check(name, ink === 'inherit' ? 'var(--fg)' : ink, backs, 4.5, glow);
    }
    done();
  });

  test(`${theme}: the focus outline reaches 3:1`, () => {
    const outline = cascade({ tag: 'button', states: ['focus-visible'] }).get('outline')?.value ?? '';
    const ink = split(outline, ' ').at(-1) ?? '';
    const { check, done } = checker();
    check('focus outline', ink, surfaces, 3);
    done();
  });
}

test('coloured text uses the -ink colours, not the fill colours', () => {
  assert.doesNotMatch(css, /^\s*color: var\(--(accent|ok|bad|warn)\)/m);
});
