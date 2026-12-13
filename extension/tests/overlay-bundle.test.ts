// EXT-U7 (round 2): the script drawn into a web page each time the pet pops out must carry
// none of the UI texts (the background sends the few it needs). A top-level
// `Object.keys(en)` in i18n.ts once kept every English text in it: 10.6 KB instead of 5.8.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { loadSource } from './helpers/load-source.ts';

const extension = fileURLToPath(new URL('../', import.meta.url));
const { allKeys, LANGUAGES, t } = await loadSource<typeof import('../src/shared/i18n.ts')>('src/shared/i18n.ts');

/** overlay.js as build.mjs makes it, but with Chinese and Arabic written as is, so they can be searched. */
async function overlayBundle(): Promise<string> {
  const out = await build({
    entryPoints: [`${extension}src/overlay.ts`],
    bundle: true,
    format: 'iife',
    target: ['chrome116', 'firefox121', 'safari16'],
    minify: true,
    legalComments: 'none',
    charset: 'utf8',
    write: false,
    logLevel: 'silent',
  });
  return out.outputFiles[0].text;
}

test('the script drawn into web pages carries no UI text, in any language', async () => {
  const js = await overlayBundle();
  // Short words ("OK", "Pause") could match by chance; every longer text must be absent.
  // French is matched with plain spaces, as it is typed in the source.
  const leaked = LANGUAGES.flatMap(({ code }) =>
    allKeys()
      .map((key) => t(code, key).replace(/ /g, ' '))
      .filter((text) => text.length >= 12 && js.includes(text))
      .map((text) => `${code}: ${text}`),
  );
  assert.deepEqual(leaked, []);
  // A budget, so a big import into this script is noticed. Raise it on purpose if needed.
  assert.ok(js.length < 8_000, `overlay.js is ${js.length} bytes`);
});
