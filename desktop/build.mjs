// Bundles the Windows desktop UI (main window + transparent floating pet overlay)
// into desktop/dist/ using esbuild. Zero runtime framework overhead, 100% offline.
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync, watch as watchFolder } from 'node:fs';

// `npm run preview` also shows the app in a browser, on this computer only.
const preview = process.argv.includes('--preview');
const watch = preview || process.argv.includes('--watch');
const outdir = 'dist';

function copyStatic() {
  mkdirSync(outdir, { recursive: true });
  cpSync('src/ui/index.html', `${outdir}/index.html`);
  cpSync('src/overlay/overlay.html', `${outdir}/overlay.html`);
  // Shared with the other apps: the look, the letters (with their licence), the pets and what they
  // say. Everything is inside the app: nothing loads from the web.
  cpSync('../design/retro.css', `${outdir}/retro.css`);
  cpSync('../design/fonts', `${outdir}/fonts`, { recursive: true });
  cpSync('../pets/atlas', `${outdir}/art`, { recursive: true });
  cpSync('../pets/evolved', `${outdir}/art/evolved`, { recursive: true });
  cpSync('../pets/wardrobe/heads.json', `${outdir}/art/heads.json`);
  cpSync('../pets/voices', `${outdir}/voices`, { recursive: true });
  // The rules, as a file of their own: see README.md of crates/popout-wasm for the numbers.
  cpSync('../crates/popout-wasm/popout.wasm', `${outdir}/popout.wasm`);
}

if (!watch) rmSync(outdir, { recursive: true, force: true });
copyStatic();

const opts = {
  entryPoints: {
    app: 'src/ui/app.ts',
    overlay: 'src/overlay/overlay.ts',
  },
  outdir,
  bundle: true,
  format: 'esm',
  // The browser preview (src/ui/preview.ts) is loaded with import() only outside Tauri,
  // so it becomes its own file the real app never loads. Code both windows use goes in a shared
  // chunk instead of being copied into each.
  splitting: true,
  chunkNames: 'chunks/[name]-[hash]',
  platform: 'browser',
  target: ['edge116', 'chrome116'],
  minify: !watch,
  sourcemap: watch,
  legalComments: 'none',
  logLevel: 'info',
};

if (watch) {
  const ctx = await esbuild.context(opts);
  await ctx.watch();
  for (const folder of ['../design', '../pets/voices', 'src/ui', 'src/overlay']) watchFolder(folder, copyStatic);
  if (preview) {
    const { port } = await ctx.serve({ servedir: outdir, host: '127.0.0.1', port: 4180 });
    console.log(`http://127.0.0.1:${port}`);
  }
  console.log('Watching pop_OUT Windows UI...');
} else {
  await esbuild.build(opts);
}
