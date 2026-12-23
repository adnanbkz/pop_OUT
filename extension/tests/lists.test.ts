// What the pet does with the two lists of a profile, and how far each tone goes, played against the
// real background script.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootBackground, type FakeBrowser } from './helpers/fake-browser.ts';
import { loadSource } from './helpers/load-source.ts';

const { defaultSettings } = await loadSource<typeof import('../src/shared/clean.ts')>('src/shared/clean.ts');
const { covers } = await loadSource<typeof import('../src/shared/match.ts')>('src/shared/match.ts');
const { defaultBlocked, DISTRACTORS, withoutSite, withSite } = await loadSource<typeof import('../src/shared/presets.ts')>('src/shared/presets.ts');

const MIN = 60_000;
const UNKNOWN = 'https://blog.example/post';
type Preset = import('../src/shared/types.ts').Preset;

async function session(url: string, change: (preset: Preset) => void = () => {}, more: object = {}): Promise<FakeBrowser> {
  const fake = await bootBackground({ url });
  const settings = { ...defaultSettings(), ...more };
  change(settings.presets.find((p) => p.id === 'project')!);
  fake.store.settings = settings;
  await fake.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 60 });
  return fake;
}

test('a site on neither list is asked about; one that distracts is told', async () => {
  const unknown = await session(UNKNOWN);
  await unknown.advance(30_000);
  assert.equal(unknown.bubble, undefined, 'it gets twice the time');
  await unknown.advance(30_000);
  assert.equal(unknown.bubble?.kind, 'ask');
  assert.equal(unknown.bubble?.buttons[0].send?.type, 'allow-host', 'the likely answer goes first');
  const known = await session('https://www.reddit.com/');
  await known.advance(30_000);
  assert.equal(known.bubble?.kind, 'nudge');
});

test('with "ask about what is on neither list" off, those sites count as work and are never asked about', async () => {
  const fake = await session(UNKNOWN, (p) => (p.askUnlisted = false));
  assert.equal(fake.session.status, 'focus');
  await fake.advance(10 * MIN);
  assert.equal(fake.session.focusedMs, 10 * MIN);
  assert.equal(fake.session.totalNudges, 0);
  await fake.goTo('https://www.reddit.com/');
  assert.equal(fake.session.status, 'distracted', 'the ones that distract still do');
});

test('the gentle tone reminds twice in a detour, the normal one three times, and then it lets you be', async () => {
  for (const [tone, times] of [['soft', 2], ['normal', 3]] as const) {
    const fake = await session('https://www.reddit.com/', undefined, { tone });
    await fake.advance(60 * MIN);
    assert.equal(fake.log.injected.length, times, tone);
    assert.equal(fake.alarms.size, 0, `${tone}: nothing left to ring`);
    if (tone === 'soft') assert.ok(!fake.log.injected.some((b) => b.clip === 'upset'), 'and never looks upset');

    // Back at work and away again: a new detour, with its own reminders.
    await fake.goTo('https://github.com/');
    await fake.advance(20_000);
    await fake.goTo('https://www.reddit.com/');
    await fake.advance(60 * MIN);
    assert.equal(fake.log.injected.filter((b) => b.kind === (tone === 'soft' ? 'ask' : 'nudge')).length, times * 2, tone);
  }
});

test('making the tone gentler in the middle of a detour stops the reminder that was coming', async () => {
  const fake = await session('https://www.reddit.com/');
  await fake.advance(30_000 + 2 * MIN); // two so far, a third one planned
  assert.equal(fake.log.injected.length, 2);
  await fake.saveSettings({ ...(fake.store.settings as object), tone: 'soft' });
  await fake.advance(60 * MIN);
  assert.equal(fake.log.injected.length, 2);
});

test('the more exact entry wins when a page is on both lists', async () => {
  const fake = await session('https://www.youtube.com/@mycourse/videos', (p) => p.sites.push('youtube.com/@mycourse'));
  assert.equal(fake.session.status, 'focus');
  await fake.goTo('https://www.youtube.com/@mycourse2');
  assert.equal(fake.session.status, 'distracted');
});

// P2 of the second review: a block written with its scheme, or for one page, is longer than the name of
// the site, so it won over the "It's for the task" just pressed and the pet asked again and again.
test('"It\'s for the task" beats every block of that site, however it is written', async () => {
  for (const block of ['youtube.com', 'https://www.youtube.com/', 'youtube.com/watch', 'https://youtube.com/watch?v=1', '*.youtube.com']) {
    const url = 'https://www.youtube.com/watch?v=1';
    const fake = await session(url, (p) => (p.blocked = [block]));
    assert.equal(fake.session.status, 'distracted', block);
    await fake.advance(30_000);
    await fake.sendFromPage({ type: 'allow-host', host: 'youtube.com' });
    assert.equal(fake.session.status, 'focus', block);
    await fake.advance(10 * MIN);
    assert.equal(fake.session.totalNudges, 1, block);
  }
});

test('"Always goes with" also beats a block of that very page', async () => {
  const url = 'https://www.youtube.com/watch?v=1';
  const fake = await session(url, (p) => (p.blocked = ['https://youtube.com/watch', 'youtube.com/shorts', 'reddit.com']));
  await fake.advance(30_000);
  await fake.sendFromPage({ type: 'allow-host', host: 'youtube.com', toPreset: true });
  assert.equal(fake.session.status, 'focus');
  const saved = (fake.store.settings as any).presets.find((p: Preset) => p.id === 'project');
  assert.deepEqual(saved.blocked, ['reddit.com'], 'the two lists never disagree');
});

test('a site is on one list at a time, with everything inside it', () => {
  const preset = defaultSettings().presets.find((p) => p.id === 'project')!;
  const good = withSite(preset, 'sites', 'https://www.YouTube.com/');
  assert.ok(good.sites.includes('youtube.com') && !good.blocked.includes('youtube.com'));
  const bad = withSite({ ...good, sites: [...good.sites, 'youtube.com/@mycourse'] }, 'blocked', 'youtube.com');
  assert.deepEqual(bad.sites, preset.sites);
  assert.deepEqual(withSite(bad, 'blocked', 'youtube.com').blocked, bad.blocked, 'twice is once');
  assert.ok(!withoutSite(bad, 'blocked', 'youtube.com').blocked.includes('youtube.com'));
  assert.equal(withSite(preset, 'sites', '  '), preset, 'nothing typed, nothing added');
});

test('a profile that works on a site never starts with it as a distraction', () => {
  assert.deepEqual(defaultBlocked([]), DISTRACTORS);
  assert.ok(!defaultBlocked(['YouTube.com']).includes('youtube.com'));
  assert.ok(defaultBlocked(['youtube.com/@mycourse']).includes('youtube.com'), 'one channel is not all of it');
  for (const preset of defaultSettings().presets) {
    for (const site of preset.sites) assert.ok(!preset.blocked.some((b) => covers(b, site) || covers(site, b)), `${preset.id}: ${site}`);
  }
});
