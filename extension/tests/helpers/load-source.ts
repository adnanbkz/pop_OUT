// Node can run a .ts file directly, but our sources import each other without the
// ".ts" extension (esbuild resolves that). For files with such imports, tests load
// them through esbuild instead: same code, bundled into one module in memory.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const extensionDir = fileURLToPath(new URL('../../', import.meta.url));

/**
 * A fresh copy of a source file as one more extension page loads it (the background, the popup,
 * Settings): its own module, with its own `chrome`. Give each page a `chrome` over the same fake
 * storage and they share it, as real pages do; they also share Node's Web Locks, like pages of one
 * extension share the browser's.
 */
export async function loadAsPage<T = any>(path: string, chrome: unknown): Promise<T> {
  const out = await build({
    entryPoints: [`${extensionDir}${path}`],
    bundle: true,
    format: 'iife',
    globalName: 'page',
    write: false,
    logLevel: 'silent',
  });
  return new Function('chrome', `${out.outputFiles[0].text}\nreturn page;`)(chrome);
}

export async function loadSource<T = any>(path: string): Promise<T> {
  const out = await build({
    entryPoints: [`${extensionDir}${path}`],
    bundle: true,
    format: 'esm',
    write: false,
    logLevel: 'silent',
  });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
}
