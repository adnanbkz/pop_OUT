import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanState } from '../src/shared/clean.ts';
import { importedPetId, manifestFor } from '../src/shared/pets.ts';
import { defaultState } from './state.ts';
import { defaultSettings } from './core.ts';

const now = new Date(2026, 11, 23, 12).getTime();
const base = defaultState();
const clean = (raw: unknown) => cleanState(raw, base, now);
const disk = (value: unknown) => JSON.parse(JSON.stringify(value));

test('a new user starts with a small pet, the normal tone and a kind word every quarter of an hour', () => {
  const s = defaultSettings('es');
  assert.deepEqual([s.petId, s.petSize, s.tone, s.motivationIntervalMin, s.motivationPhrases], ['mofle', 'sm', 'normal', 15, []]);
});

test('nothing at all, or something that is not a state, gives a fresh start', () => {
  for (const raw of [undefined, null, 'x', 7, [], {}, { settings: 'x', history: 4, customPets: {}, tasks: 'a' }]) {
    assert.deepEqual(clean(raw), base, JSON.stringify(raw));
  }
});

test('a good state comes back the same, and cleaning it again changes nothing', () => {
  const saved = disk({
    ...base,
    settings: { ...base.settings, lang: 'fr', theme: 'matcha', petId: 'luna', tone: 'firm', petPosition: { x: -1200, y: 40 } },
    customPets: [{ manifest: manifestFor('Luna'), sheetUrl: 'data:image/png;base64,AA', builtin: false }],
    history: [{ date: '2026-12-22', focusedMs: 60_000, sessionsCompleted: 1, nudges: 2, distractions: { YouTube: 2 } }],
    tasks: [{ id: 'a', text: 'A', day: '2026-12-23', status: 'open', focusedMs: 0, sessions: 0 }],
    historyFormat: 2,
    metMofle: true,
  });
  assert.deepEqual(clean(saved), saved);
  assert.deepEqual(clean(disk(clean(saved))), saved);
});

test('one wrong value goes back to its default and takes nothing else with it', () => {
  const wrong: Array<[string, unknown]> = [
    ['lang', 'xx'], ['theme', 'neon'], ['petId', ''], ['graceSeconds', '30'], ['graceSeconds', NaN], ['idleMinutes', null],
    ['overlayCorner', 'middle'], ['petSize', 'xl'], ['petPosition', { x: 'a', y: 1 }], ['tone', 'cruel'], ['soundEnabled', 'yes'],
    ['blockMode', 'nuke'], ['hotkeys', 'all'], ['motivationPhrases', 'hi'], ['presets', []], ['presets', [{}, null, { id: 3 }]],
  ];
  for (const [key, value] of wrong) {
    const { settings } = clean({ ...disk(base), settings: { ...disk(base.settings), theme: 'sakura', [key]: value } });
    const expected = { ...base.settings, theme: 'sakura', [key]: base.settings[key as keyof typeof base.settings] };
    assert.deepEqual(settings, expected, `${key}: ${JSON.stringify(value)}`);
  }
});

test('numbers stay inside what the settings page offers', () => {
  const { settings, lastGoalMin } = clean({ settings: { graceSeconds: -5, nudgeRepeatSeconds: 1e9, idleMinutes: 0, ambientVolume: 40 }, lastGoalMin: 24.6 });
  assert.deepEqual([settings.graceSeconds, settings.nudgeRepeatSeconds, settings.idleMinutes, settings.ambientVolume], [5, 600, 1, 1]);
  assert.equal(lastGoalMin, 25);
});

test('"come to the middle of the screen" of older versions becomes the firm tone', () => {
  assert.equal(clean({ settings: { walkOnDistraction: true } }).settings.tone, 'firm');
  assert.equal(clean({ settings: { walkOnDistraction: false } }).settings.tone, 'normal');
  assert.equal(clean({ settings: { walkOnDistraction: true, tone: 'soft' } }).settings.tone, 'soft', 'what was chosen since then wins');
  assert.equal('walkOnDistraction' in clean({ settings: { walkOnDistraction: true } }).settings, false);
});

test('a half written profile is kept with what it has', () => {
  const { settings } = clean({ settings: { presets: [{ id: 'mine', name: '  ', apps: ['code.exe', 3, ' code.exe ', ''], blockedIps: null }, { id: 'mine', name: 'Twice' }] } });
  assert.deepEqual(settings.presets, [
    { id: 'mine', name: base.settings.presets[0].name, emoji: '', apps: ['code.exe'], browserKeywords: [], blockedKeywords: [], blockedIps: [], allowUnknownBrowsers: false },
  ]);
});

test('a pet that cannot be drawn is left out, and one from the web never gets in', () => {
  const good = { manifest: manifestFor('Luna'), sheetUrl: 'data:image/png;base64,AA', builtin: false };
  const pets = clean({
    customPets: [good, { ...good }, null, { sheetUrl: good.sheetUrl }, { ...good, manifest: { ...good.manifest, id: 'b', rows: {} } }, { ...good, manifest: { ...good.manifest, id: 'c' }, sheetUrl: 'https://example.com/a.png' }],
  }).customPets;
  assert.deepEqual(pets, [good]);
});

test('two different pets with the same id are both kept, and the one on screen stays', () => {
  // A version before 0.4 was out could save them like this, and the next start lost the second.
  const pet = (id: string, picture: string) => ({ manifest: { ...manifestFor('Miso'), id }, sheetUrl: `data:image/png;base64,${picture}`, builtin: false });
  const next = clean({ customPets: [pet('miso-custom', 'A')] }).customPets[0].manifest;
  const taken = importedPetId(next, [{ ...pet('miso-custom', 'x'), manifest: { ...next, name: 'Other' } }]);
  const saved = { settings: { petId: 'miso-custom' }, customPets: [pet('miso-custom', 'A'), pet('miso-custom', 'B'), pet('miso-custom', 'A'), pet(taken, 'C')] };
  const once = clean(disk(saved));
  assert.deepEqual(once.customPets.map((p) => p.sheetUrl.at(-1)), ['A', 'B', 'C'], 'the third was the first again');
  const [a, b, c] = once.customPets;
  assert.deepEqual([a.manifest.id, c.manifest.id], ['miso-custom', taken], 'who had an id keeps it');
  assert.ok(![a, c].some((p) => p.manifest.id === b.manifest.id), b.manifest.id);
  assert.equal(once.settings.petId, 'miso-custom');
  assert.deepEqual(clean(disk(once)), once, 'the next start changes nothing');
});

test('a long profile name is never cut in the middle of an emoji', () => {
  // Half of one is not text outside JavaScript: storage.rs would take the whole file for damaged.
  const [profile] = clean({ settings: { presets: [{ ...base.settings.presets[0], name: `${'a'.repeat(59)}🎉 and more` }] } }).settings.presets;
  assert.equal(profile.name, `${'a'.repeat(59)}🎉`);
});

test('the diary keeps 60 days in order, with real numbers', () => {
  const day = (date: unknown, more = {}) => ({ date, focusedMs: 1000, sessionsCompleted: 0, nudges: 0, distractions: {}, ...more });
  const { history } = clean({ history: [day('2026-12-23'), day('2026-12-22', { focusedMs: 'a', distractions: { YouTube: 2, X: -1, Y: 'z' } }), day('soon'), null] });
  assert.deepEqual(history, [day('2026-12-22', { focusedMs: 0, distractions: { YouTube: 2 } }), day('2026-12-23')]);
  const many = Array.from({ length: 90 }, (_, i) => day(new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)));
  const kept = clean({ history: many.reverse() }).history;
  assert.equal(kept.length, 60);
  assert.equal(kept.at(-1)?.date, '2026-03-31');
});

test('what somebody already had is never cut: long lists and pets with many drawings', () => {
  const apps = Array.from({ length: 1200 }, (_, i) => `app${i}.exe`);
  const preset = { ...base.settings.presets[0], apps, blockedKeywords: apps, blockedIps: apps };
  const [kept] = clean({ settings: { presets: [preset] } }).settings.presets;
  assert.deepEqual([kept.apps.length, kept.blockedKeywords.length, kept.blockedIps.length], [1200, 1200, 1200]);
  const pet = (frames: unknown) => ({ manifest: { ...manifestFor(`P${frames}`), frames }, sheetUrl: 'data:image/png;base64,AA', builtin: false });
  const { customPets } = clean({ customPets: [pet(25), pet(6.5), pet(0.5), pet(1001), pet(0), pet('6'), pet(1e9), pet(NaN)] });
  assert.deepEqual(customPets.map((p) => p.manifest.frames), [25, 6, 1, 1001]);
});

test('a deleted profile leaves nothing of its name in the tasks', () => {
  const task = { id: 'a', text: 'A', day: '2026-12-23', status: 'open', focusedMs: 5, sessions: 1, goalMin: 25 };
  const left = clean({ tasks: [{ ...task, presetId: 'confidential-project-x1' }, { ...task, id: 'b', presetId: base.settings.presets[0].id }] });
  assert.equal(JSON.stringify(left).includes('confidential'), false);
  assert.deepEqual(left.tasks?.map((t) => t.presetId), [undefined, base.settings.presets[0].id]);
});
