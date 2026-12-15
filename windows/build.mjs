// Bundles the Windows desktop UI (main window + transparent floating pet overlay)
// into windows/dist/ using esbuild. Zero runtime framework overhead, 100% offline.
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

const watch = process.argv.includes('--watch');
const outdir = 'dist';

function copyStatic() {
  mkdirSync(outdir, { recursive: true });
  cpSync('src/ui/index.html', `${outdir}/index.html`);
  cpSync('src/ui/style.css', `${outdir}/style.css`);
  cpSync('src/ui/pixel.css', `${outdir}/pixel.css`);
  cpSync('src/overlay/overlay.html', `${outdir}/overlay.html`);
  cpSync('src/overlay/overlay.css', `${outdir}/overlay.css`);
  cpSync('public/pets', `${outdir}/pets`, { recursive: true });
  cpSync('public/icons', `${outdir}/icons`, { recursive: true });
  // Pixel fonts (SIL Open Font License, see public/fonts/OFL-*.txt), bundled: nothing loads from the web.
  cpSync('public/fonts', `${outdir}/fonts`, { recursive: true });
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
  // The browser-preview pet (src/ui/preview-pet.ts) is loaded with import() only outside Tauri,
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
  console.log('Watching pop_OUT Windows UI...');
} else {
  await esbuild.build(opts);
}
