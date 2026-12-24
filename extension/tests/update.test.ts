// Someone updates from 0.3.0. tests/fixtures/storage-0.3.0.json is what the real 0.3.0 saved: its
// background script was run through an install, two imported pets, edited presets, a finished session
// and one that is still running. Nothing in it may be lost, and everything has to work the same day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bootBackground, setBrowserLanguages, type FakeBrowser } from './helpers/fake-browser.ts';
import { loadSource } from './helpers/load-source.ts';

const { cleanManifest, cleanSession, cleanSettings, cleanTotals, defaultSettings } =
  await loadSource<typeof import('../src/shared/clean.ts')>('src/shared/clean.ts');
const { bubbleColors, BUBBLE_COLORS, placeOf } = await loadSource<typeof import('../src/shared/themes.ts')>('src/shared/themes.ts');
const petstore = await loadSource<typeof import('../src/shared/petstore.ts')>('src/shared/petstore.ts');
const { DISTRACTORS } = await loadSource<typeof import('../src/shared/presets.ts')>('src/shared/presets.ts');

const MIN = 60_000;
const BOE = 'https://www.boe.es/diario';
const saved = JSON.parse(readFileSync(new URL('./fixtures/storage-0.3.0.json', import.meta.url), 'utf8')) as {
  now: number;
  store: Record<string, any>;
};

/** The new version, in a browser that has 0.3.0's storage and has just updated the extension. */
async function updated(change: (store: Record<string, any>) => void = () => {}, url = BOE): Promise<FakeBrowser> {
  const fake = await bootBackground({ url });
  fake.now = saved.now;
  fake.store = structuredClone(saved.store);
  change(fake.store);
  fake.chrome.runtime.onInstalled.fire({ reason: 'update', previousVersion: '0.3.0' });
  await fake.settle();
  return fake;
}

test('the running session goes on, speaks when it should, and ends in the diary', async () => {
  const fake = await updated();
  assert.equal(fake.session.task, 'Tema 13');
  assert.equal(fake.session.focusedMs, 15 * MIN);
  assert.ok(fake.alarm('check'));

  await fake.advance(5 * MIN);
  assert.equal(fake.session.focusedMs, 20 * MIN);
  await fake.goTo('https://www.youtube.com/');
  await fake.advance(MIN); // the grace period they had chosen
  assert.equal(fake.log.injected.length, 1, 'the pet speaks');
  assert.equal(fake.bubble?.kind, 'nudge');
  assert.ok(fake.bubble?.text && fake.answers.length >= 4);
  assert.match(fake.bubble!.colors.light.card, /^#[0-9a-f]{6}$/, 'and its bubble has colours');
  assert.equal(fake.bubble!.pet?.name, 'Kuma');

  await fake.goTo(BOE);
  await fake.advance(30 * MIN);
  assert.equal(fake.session.done, true);
  await fake.send({ type: 'answer-finish', answer: 'later' });
  const totals = fake.store.totals as typeof saved.store.totals;
  assert.deepEqual(totals['2026-12-22'], saved.store.totals['2026-12-22'], 'yesterday is as it was');
  assert.equal(totals['2026-12-23'].focusedMs, 50 * MIN);
});

test('updating in the middle of a detour: the reminders that were left still come, and no more', async () => {
  const fake = await updated((store) => {
    const detour = { status: 'distracted', currentHost: 'youtube.com', since: saved.now - 2 * MIN, streakNudges: 1, nudgeAt: saved.now + MIN, checkAt: null };
    Object.assign(store.session, detour);
  }, 'https://www.youtube.com/');
  await fake.advance(MIN);
  assert.deepEqual([fake.log.injected.length, fake.session.streakNudges], [1, 2]);
  await fake.advance(2 * MIN);
  assert.deepEqual([fake.log.injected.length, fake.session.streakNudges], [2, 3]);
  const { writes } = fake.log;
  await fake.advance(30 * MIN);
  assert.equal(fake.log.injected.length, 2);
  assert.equal(fake.log.writes, writes, 'and nothing wakes it up any more');
});

test('a new session starts with a preset of 0.3.0, and nudges with it', async () => {
  const fake = await updated();
  await fake.send({ type: 'stop' });
  assert.deepEqual(await fake.send({ type: 'start', presetId: 'mine-lx1', task: 'Tema 14', goalMin: 50 }), { ok: true });
  assert.equal(fake.session.status, 'focus');
  await fake.goTo('https://www.instagram.com/');
  await fake.advance(MIN);
  assert.equal(fake.bubble?.kind, 'nudge', 'the usual distractions are on the second list');
  await fake.goTo(BOE);
  await fake.advance(20_000);
  await fake.goTo('https://www.unlisted.example/');
  await fake.advance(2 * MIN);
  assert.equal(fake.bubble?.kind, 'ask', 'a site they never named is asked about');
});

test('settings and presets are all there, and what is new gets its default', async () => {
  const fake = await updated();
  const settings = cleanSettings(fake.store.settings);
  const { presets, lang, graceSeconds, idleMinutes, tone, theme } = settings;
  assert.deepEqual({ lang, graceSeconds, idleMinutes, tone, theme }, { lang: 'es', graceSeconds: 60, idleMinutes: 8, tone: 'normal', theme: 'auto' });
  assert.deepEqual(
    presets.map(({ id, name, emoji, sites, countOutsideBrowser }) => ({ id, name, emoji, sites, countOutsideBrowser })),
    saved.store.settings.presets,
  );
  for (const preset of presets) assert.deepEqual(preset.blocked, DISTRACTORS, preset.id);
  for (const key of ['lastPreset', 'lastGoal', 'welcomed', 'incognitoTipHidden', 'petIndex', 'pet:luna', 'pet:zorro']) {
    assert.deepEqual(fake.store[key], saved.store[key], key);
  }
});

test('the chosen pet stays, in its new drawing, and the imported ones are still there', async () => {
  const fake = await updated();
  assert.equal(cleanSettings(fake.store.settings).petId, 'kuma');
  assert.equal(fake.store.petNews, true, 'the popup says once that there are more');
  const pets = await petstore.customPets();
  assert.deepEqual(pets.map((p) => p.name), ['Luna', 'Zorro']);
  const zorro = pets[1];
  assert.equal(zorro.sheet.columns, 6.5, 'the picture is cut as before');
  assert.equal(zorro.clips.idle.ms.length, 6);
  assert.equal((await petstore.getPet('zorro')).sheet.url, saved.store['pet:zorro']);
});

test('someone who never chose a pet keeps Pip; a new install starts with Mofle', async () => {
  const old = await updated((store) => delete store.settings);
  assert.equal(cleanSettings(old.store.settings).petId, 'pip');
  const fresh = await bootBackground({ url: BOE });
  fresh.chrome.runtime.onInstalled.fire({ reason: 'install' });
  await fresh.settle();
  assert.equal(cleanSettings(fresh.store.settings).petId, 'mofle');
  fresh.chrome.runtime.onInstalled.fire({ reason: 'update', previousVersion: '0.4.0' });
  await fresh.settle();
  assert.equal(cleanSettings(fresh.store.settings).petId, 'mofle', 'a later update changes nothing');
  assert.equal(fresh.store.petNews, undefined);
});

test('an imported pet whose id is now one of ours keeps its place, its picture and the choice', async () => {
  const fake = await updated((store) => {
    store.petIndex[0].id = 'talco';
    store['pet:talco'] = store['pet:luna'];
    delete store['pet:luna'];
    store.settings.petId = 'talco';
  });
  const { petId } = fake.store.settings as { petId: string };
  assert.equal(petId, 'talco-custom');
  const shown = await petstore.getPet(petId);
  assert.deepEqual([shown.name, shown.builtin, shown.sheet.url], ['Luna', false, saved.store['pet:luna']]);
  assert.equal((await petstore.getPet('talco')).builtin, true, 'and ours is ours');
  await petstore.removeCustomPet(petId);
  assert.equal(fake.store['pet:talco'], undefined, 'removing it deletes the picture it really has');
});

test('two imported pets with one name stay two when one of our pets takes an id', async () => {
  const fake = await updated((store) => {
    const [luna, zorro] = store.petIndex;
    store.petIndex = [{ ...luna, id: 'miso', name: 'Miso' }, { ...zorro, id: 'miso-custom', name: 'Miso' }];
    store['pet:miso'] = store['pet:luna'];
    store['pet:miso-custom'] = store['pet:zorro'];
    delete store['pet:luna'];
    delete store['pet:zorro'];
    store.settings.petId = 'miso';
  });
  const { petId } = fake.store.settings as { petId: string };
  const pets = await petstore.customPets();
  assert.equal(new Set(['miso', ...pets.map((p) => p.id)]).size, 3, pets.map((p) => p.id).join());
  assert.equal((await petstore.getPet(petId)).sheet.url, saved.store['pet:luna'], 'the chosen one is still the chosen one');
  await petstore.removeCustomPet(petId);
  assert.deepEqual((await petstore.customPets()).map((p) => p.sheet.url), [saved.store['pet:zorro']], 'and removing it leaves the other');
});

test('updating twice does the same as updating once', async () => {
  const fake = await updated();
  const once = structuredClone(fake.store);
  fake.chrome.runtime.onInstalled.fire({ reason: 'update', previousVersion: '0.3.0' });
  await fake.settle();
  assert.deepEqual(fake.store, once);
});

// ---------- damaged data: each value on its own ----------

test('one damaged value goes back to its default and takes nothing else with it', () => {
  setBrowserLanguages(['en-US']);
  const settings = cleanSettings({
    lang: 'klingon', petId: 7, theme: 'neon', tone: 'angry', graceSeconds: Infinity, idleMinutes: '5',
    presets: [null, { id: 'a', name: '', sites: ['x.com', 4, ' '] }, { name: 'no id' }, { id: 'a', name: 'twice' }, { id: 'b', name: 'B', blocked: 'x' }],
  });
  const { lang, petId, theme, tone, graceSeconds, idleMinutes } = defaultSettings();
  assert.deepEqual({ ...settings, presets: undefined }, { lang, petId, theme, tone, graceSeconds, idleMinutes, presets: undefined });
  assert.deepEqual(settings.presets.map((p) => [p.id, p.name, p.sites]), [['a', 'a', ['x.com']], ['b', 'B', []]]);
  assert.ok(!settings.presets[0].blocked.includes('x.com'), 'it works on x.com, so it is no distraction');
  for (const nothing of [undefined, null, 'text', 5, [], { presets: [] }]) assert.deepEqual(cleanSettings(nothing), defaultSettings());
});

test('long lists are never cut', () => {
  const sites = Array.from({ length: 700 }, (_, i) => `site${i}.example`);
  const presets = Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, sites, blocked: sites }));
  const settings = cleanSettings({ presets });
  assert.equal(settings.presets.length, 60);
  assert.equal(settings.presets[59].sites.length, 700);
});

test('a damaged session or diary never stops pop_OUT', () => {
  assert.equal(cleanSession({ task: 5 }, saved.now), null);
  const session = cleanSession({ presetId: 'work', task: 'Essay', goalMin: 'x', focusedMs: NaN, status: 'flying', preset: { sites: 3 }, distractions: { a: 'b' } }, saved.now)!;
  assert.deepEqual([session.goalMin, session.focusedMs, session.status, session.distractions], [25, 0, 'neutral', {}]);
  assert.deepEqual(session.preset?.sites, []);
  assert.deepEqual(Object.keys(cleanTotals({ '2026-12-22': { focusedMs: 'x' }, 'youtube.com': { focusedMs: 5 }, '2026-12-21': 4 })), ['2026-12-22']);
});

test('saved pets of any size stay; what no browser can draw does not break the shelf', () => {
  const luna = saved.store.petIndex[0];
  for (const frames of [1, 6.5, 40, 500]) assert.equal(cleanManifest({ ...luna, frames })?.frames, frames);
  for (const frames of [0, -4, NaN, Infinity, 1e9, '4']) assert.equal(cleanManifest({ ...luna, frames }), null, String(frames));
  const odd = cleanManifest({ ...luna, rows: { idle: -1, happy: Infinity, alert: 2, extra: 6 }, fps: 1000 })!;
  assert.deepEqual(odd.rows, { idle: 0, happy: 0, alert: 2, annoyed: 0, celebrate: 0, extra: 6 });
  assert.equal(odd.fps, 12);
});

// P1 of the second review: settings of 0.3.0 have no place, and the bubble got no colours.
test('a place that is missing or unknown is the automatic one, with all its colours', () => {
  for (const theme of [undefined, 'auto', 'neon', 'constructor'] as never[]) {
    assert.deepEqual(bubbleColors(theme), { light: BUBBLE_COLORS.paper, dark: BUBBLE_COLORS.obsidian }, String(theme));
  }
  assert.equal(placeOf('forest', true), 'forest', 'a chosen place is the same by night');
});
