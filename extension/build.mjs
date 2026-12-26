// Builds dist/chrome and dist/firefox from the same source. Run it from this folder (npm does).
// The look, the letters, the pets and the icon come from the rest of the repository: shared-files.mjs.
// --firefox-amo builds the Firefox Add-ons submission package separately.
// Each target declares its background script and browser-specific manifest settings.
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { boardServer, otherServer } from './board-server.mjs';
import { COPIED } from './shared-files.mjs';

const watch = process.argv.includes('--watch');
const firefoxAmo = process.argv.includes('--firefox-amo');
const firefoxTarget = firefoxAmo ? 'firefox-amo' : 'firefox';
const targets = firefoxAmo ? [firefoxTarget] : ['chrome', firefoxTarget];
const base = JSON.parse(readFileSync('src/manifest.base.json', 'utf8'));
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
base.version = pkg.version;

const manifests = {
  chrome: { ...base, background: { service_worker: 'background.js' }, minimum_chrome_version: '116' },
  [firefoxTarget]: {
    ...base,
    background: { scripts: ['background.js'] },
    browser_specific_settings: {
      gecko: {
        id: 'pop-out@adnanbkz.github.io',
        strict_min_version: firefoxAmo ? '140.0' : '121.0',
        ...(firefoxAmo && {
          data_collection_permissions: {
            required: ['none'],
            // The leaderboard: a nickname, and the minutes. Firefox asks the person when they join (board.ts).
            ...(boardServer().url && { optional: ['personallyIdentifyingInfo', 'technicalAndInteraction'] }),
          },
        }),
      },
      ...(firefoxAmo && { gecko_android: { strict_min_version: '142.0' } }),
    },
  },
};

function copyStatic(dir, manifest) {
  cpSync('src/popup/popup.html', `${dir}/popup/popup.html`);
  cpSync('src/popup/popup.css', `${dir}/popup/popup.css`);
  cpSync('src/options/options.html', `${dir}/options/options.html`);
  cpSync('src/options/options.css', `${dir}/options/options.css`);
  // The browser and the stores read the description and shortcut names from here (en, zh_CN, es, ar, fr).
  cpSync('src/_locales', `${dir}/_locales`, { recursive: true });
  for (const [from, to] of Object.entries(COPIED)) cpSync(`../${from}`, `${dir}/${to}`, { recursive: true });
  writeFileSync(`${dir}/manifest.json`, JSON.stringify(manifest, null, 2));
}

for (const target of targets) {
  const dir = `dist/${target}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  copyStatic(dir, manifests[target]);
  const opts = {
    entryPoints: {
      background: 'src/background.ts',
      overlay: 'src/overlay.ts',
      'popup/popup': 'src/popup/popup.ts',
      'options/options': 'src/options/options.ts',
    },
    outdir: dir,
    bundle: true,
    format: 'iife',
    target: ['chrome116', 'firefox121', 'safari16'],
    // Mozilla's reviewers read the code they approve, so the Add-ons package is bundled but
    // not minified: names, layout and structure stay as in src/. See BUILDING.md.
    minify: !watch && target !== 'firefox-amo',
    legalComments: 'none',
    plugins: otherServer(process.env.POPOUT_BOARD),
    logLevel: 'info',
  };
  if (watch) await (await esbuild.context(opts)).watch();
  else await esbuild.build(opts);
}
