import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { settingsOf } from './tauri-settings.ts';

const read = (path: string) => readFileSync(new URL(`../src-tauri/${path}`, import.meta.url), 'utf8');
const conf = settingsOf('windows');
const shieldRs = read('src/platform/shield.rs');

// The installers can't be built on every machine (WiX and NSIS run on Windows), so these check
// that the pieces still fit together: config, installer scripts and the flag the app reads.

test('both uninstallers remove a Network Block left behind', () => {
  assert.match(shieldRs, /"--uninstall-cleanup" => Some\(CliCommand::UninstallCleanup\)/);

  // Setup .exe (NSIS): runs the app with the flag, except during an update.
  assert.ok(conf.bundle.targets.includes('nsis'));
  assert.equal(conf.bundle.windows.nsis.installerHooks, 'nsis/hooks.nsh');
  const nsis = read('nsis/hooks.nsh');
  assert.match(nsis, /\$\{If\} \$UpdateMode <> 1\s+ExecWait '"\$INSTDIR\\\$\{MAINBINARYNAME\}\.exe" --uninstall-cleanup'/);

  // .msi (WiX): a fragment Tauri only links in because a component of it is referenced.
  assert.ok(conf.bundle.targets.includes('msi'));
  const { fragmentPaths, componentRefs } = conf.bundle.windows.wix;
  assert.deepEqual(fragmentPaths, ['wix/uninstall-cleanup.wxs']);
  assert.ok(existsSync(new URL(`../src-tauri/${fragmentPaths[0]}`, import.meta.url)));
  const wxs = read(fragmentPaths[0]);
  for (const id of componentRefs) assert.match(wxs, new RegExp(`<Component Id="${id}" Guid="\\{[0-9A-F-]{36}\\}">`));
  // "Path" is the id Tauri's WiX template gives the app's .exe.
  assert.match(wxs, /<CustomAction\s+Id="PopOutClearNetworkBlock"\s+FileKey="Path"\s+ExeCommand="--uninstall-cleanup"/);
  // A failure must never stop the uninstall.
  assert.match(wxs, /Return="ignore"/);
  // Only a full uninstall, never the old version being removed by an upgrade; while the .exe is still there.
  assert.match(
    wxs,
    /<Custom Action="PopOutClearNetworkBlock" Before="InstallInitialize">REMOVE="ALL" AND NOT UPGRADINGPRODUCTCODE<\/Custom>/,
  );
  // Tauri runs fragments through Handlebars, and XML comments can't hold "--".
  assert.doesNotMatch(wxs, /\{\{/);
  for (const comment of wxs.match(/<!--[\s\S]*?-->/g) ?? []) assert.doesNotMatch(comment.slice(4, -3), /--/);
});
