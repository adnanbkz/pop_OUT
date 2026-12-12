// Node can run a .ts file directly, but our sources import each other without the
// ".ts" extension (esbuild resolves that). For files with such imports, tests load
// them through esbuild instead: same code, bundled into one module in memory.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const extensionDir = fileURLToPath(new URL('../../', import.meta.url));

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
