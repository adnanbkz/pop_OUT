// EXT-U7 (round 2): the script drawn into a web page each time the pet pops out must carry
// none of the UI texts (the background sends the few it needs). A top-level
// `Object.keys(en)` in i18n.ts once kept every English text in it: 10.6 KB instead of 5.8.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { loadSource } from './helpers/load-source.ts';

const extension = fileURLToPath(new URL('../', import.meta.url));
const { DICT, LANGUAGES } = await loadSource<typeof import('../src/shared/i18n.ts')>('src/shared/i18n.ts');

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
  // French is matched with plain spaces, as someone would type it in the source.
  const leaked = LANGUAGES.flatMap(({ code }) =>
    Object.values(DICT[code])
      .map((text) => text.replace(/[\u00a0\u202f]/g, ' '))
      .filter((text) => text.length >= 12 && js.includes(text))
      .map((text) => `${code}: ${text}`),
  );
  assert.deepEqual(leaked, []);
  // A budget, so a big import into this script is noticed. Raise it on purpose if needed.
  // It was 8,000 until the bubble got its pixel shapes, three icons and the player of the new pets. All that a
  // pop-up brings to a page still went down: from 84 KB (script and Pip's picture) to about 60.
  // 500 more when a page that tries to disguise the bubble had to be kept out, 600 to go in and out of full
  // screen with the page, and 1,100 so that a page can't change its colours, its letters or its size either.
  assert.ok(js.length < 14_700, `overlay.js is ${js.length} bytes`);
});

// Chinese and Arabic are not in our letters: with "Segoe UI" in the list, a page could draw them as it liked.
test('after its own letters it only asks for the system ones, which no page can replace', async () => {
  const js = await overlayBundle();
  const fonts = [...js.matchAll(/font(?:-family)?: ([^;]+);/g)].map((m) => m[1]);
  assert.deepEqual(fonts, ['400 20px/1.2 LETTERS, system-ui, sans-serif', 'system-ui, sans-serif', 'inherit']);
});

test('the script reads no file, page or stored data: all it shows comes in the message', async () => {
  const js = await overlayBundle();
  assert.doesNotMatch(js, /\bfetch\(|XMLHttpRequest|chrome\.storage|getURL|innerHTML|insertAdjacentHTML|document\.cookie|setInterval/);
  assert.deepEqual([...new Set([...js.matchAll(/chrome\.[\w.]+/g)].map((m) => m[0]))].sort(), ['chrome.runtime.onMessage.addListener', 'chrome.runtime.sendMessage']);
});
