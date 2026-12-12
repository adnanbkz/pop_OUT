import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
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

// EXT-13: the name and description in the browser's extension list follow the browser's language.
test('every build ships the en and es descriptions the manifest points to', (context) => {
  const temp = mkdtempSync(join(tmpdir(), 'pop-out-locales-'));
  context.after(() => rmSync(temp, { recursive: true, force: true }));
  const extension = fileURLToPath(new URL('../', import.meta.url));
  for (const input of ['src', 'icons', 'pets', 'package.json']) {
    cpSync(join(extension, input), join(temp, input), { recursive: true });
  }
  execFileSync(process.execPath, [join(extension, 'build.mjs')], { cwd: temp, stdio: 'pipe' });

  for (const target of ['chrome', 'firefox']) {
    const dir = join(temp, 'dist', target);
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
    // EXT-15: an exposed file lets any website detect the extension, so none is exposed.
    assert.equal(manifest.web_accessible_resources, undefined);
    assert.equal(manifest.default_locale, 'en');
    const wanted = [...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].map((m) => m[1]);
    assert.ok(wanted.includes('extDescription'));
    assert.ok(wanted.includes('focusPetCommand'), 'the shortcut has a translated description');
    assert.equal(manifest.commands['focus-pet'].suggested_key.default, 'Alt+Shift+P');
    for (const locale of ['en', 'es']) {
      const file = join(dir, '_locales', locale, 'messages.json');
      assert.ok(existsSync(file), `${target}: ${locale} messages`);
      const messages = JSON.parse(readFileSync(file, 'utf8'));
      for (const key of wanted) assert.ok(messages[key]?.message, `${target}/${locale}: ${key}`);
      // Chrome refuses descriptions longer than 132 characters.
      assert.ok(messages.extDescription.message.length <= 132);
    }
  }
});
