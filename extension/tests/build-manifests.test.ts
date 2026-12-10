import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';

test('Firefox local and Add-ons packages declare compatible manifests', (context) => {
  const temp = mkdtempSync(join(tmpdir(), 'pop-out-manifests-'));
  context.after(() => rmSync(temp, { recursive: true, force: true }));
  const extension = fileURLToPath(new URL('../', import.meta.url));

  for (const input of ['src', 'icons', 'pets', 'package.json']) {
    cpSync(join(extension, input), join(temp, input), { recursive: true });
  }
  const build = (flags: string[] = []) => {
    execFileSync(process.execPath, [join(extension, 'build.mjs'), ...flags], { cwd: temp, stdio: 'pipe' });
  };
  const manifest = (target: string) => JSON.parse(readFileSync(join(temp, 'dist', target, 'manifest.json'), 'utf8'));

  build();
  const local = manifest('firefox').browser_specific_settings.gecko;
  assert.equal(local.strict_min_version, '121.0');
  assert.equal(local.data_collection_permissions, undefined);
  assert.equal(manifest('chrome').browser_specific_settings, undefined);

  build(['--firefox-amo']);
  const amo = manifest('firefox-amo').browser_specific_settings;
  assert.equal(amo.gecko.id, local.id);
  assert.equal(amo.gecko.strict_min_version, '140.0');
  assert.deepEqual(amo.gecko.data_collection_permissions, { required: ['none'] });
  assert.equal(amo.gecko_android.strict_min_version, '142.0');
  assert.deepEqual(manifest('firefox').browser_specific_settings.gecko, local);
});
