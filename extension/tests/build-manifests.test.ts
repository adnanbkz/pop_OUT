import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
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
// EXT-U7: and in Chinese, Arabic and French, the other apps' languages.
test('every build ships the descriptions the manifest points to, in all five languages', (context) => {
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
    // EXT-U6: open the popup and pause from the keyboard, each on its own key.
    assert.equal(manifest.commands._execute_action.suggested_key.default, 'Alt+Shift+O');
    assert.equal(manifest.commands['toggle-pause'].suggested_key.default, 'Alt+Shift+K');
    assert.ok(wanted.includes('togglePauseCommand'));
    const keys = Object.values(manifest.commands).map((c: any) => c.suggested_key?.default).filter(Boolean);
    assert.equal(new Set(keys).size, keys.length, 'no two shortcuts share a key');
    assert.ok(keys.length <= 4, 'browsers accept at most 4 suggested shortcuts');
    assert.deepEqual(readdirSync(join(dir, '_locales')).sort(), ['ar', 'en', 'es', 'fr', 'zh_CN']);
    for (const locale of ['en', 'es', 'zh_CN', 'ar', 'fr']) {
      const file = join(dir, '_locales', locale, 'messages.json');
      assert.ok(existsSync(file), `${target}: ${locale} messages`);
      const messages = JSON.parse(readFileSync(file, 'utf8'));
      for (const key of wanted) assert.ok(messages[key]?.message, `${target}/${locale}: ${key}`);
      // Chrome refuses descriptions longer than 132 characters.
      assert.ok(messages.extDescription.message.length <= 132);
    }
  }
});

// EXT-07: Mozilla's reviewers rebuild the Add-ons package from source and compare. It must be
// readable (not minified) and come out byte for byte the same every time (see BUILDING.md).
test('the Firefox Add-ons package is readable and the same on every build', (context) => {
  const extension = fileURLToPath(new URL('../', import.meta.url));
  const builds = [0, 1].map(() => {
    const temp = mkdtempSync(join(tmpdir(), 'pop-out-amo-'));
    context.after(() => rmSync(temp, { recursive: true, force: true }));
    for (const input of ['src', 'icons', 'pets', 'package.json']) {
      cpSync(join(extension, input), join(temp, input), { recursive: true });
    }
    execFileSync(process.execPath, [join(extension, 'build.mjs'), '--firefox-amo'], { cwd: temp, stdio: 'pipe' });
    return join(temp, 'dist', 'firefox-amo');
  });
  for (const file of ['background.js', 'overlay.js', 'popup/popup.js', 'options/options.js', 'manifest.json']) {
    const [a, b] = builds.map((dir) => readFileSync(join(dir, file)));
    assert.ok(a.equals(b), `${file} differs between two builds`);
  }
  const background = readFileSync(join(builds[0], 'background.js'), 'utf8');
  assert.match(background, /async function evaluateNow\(/, 'function names are kept');
  assert.match(background, /\/\/ src\/shared\/engine\.ts/, 'each source file is marked');
});
