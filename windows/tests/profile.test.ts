import assert from 'node:assert/strict';
import test from 'node:test';
import { has, knownOffers, openOffers, profileItems, typedOffer, withoutItem, withoutOffer, withOffer, type Offer } from '../src/shared/profile.ts';
import type { Preset, RunningApp } from '../src/shared/types.ts';
import './core.ts';

const preset: Preset = {
  id: 'p', name: 'Work', emoji: '', apps: ['code.exe'], browserKeywords: ['github'], blockedKeywords: ['youtube', 'steam.exe', 'discord'],
  blockedIps: ['203.0.113.7'], allowUnknownBrowsers: false,
};
const running = (...names: string[]) => names.map((processName) => ({ processName, windowTitle: '' }) as RunningApp);
const labels = (offers: Offer[]) => offers.map((o) => o.label);

test('a profile is two lists, whatever pieces it is saved in', () => {
  assert.deepEqual(profileItems(preset, 'allow').map((i) => [i.label, i.kind]), [['VS Code', 'app'], ['GitHub', 'site']]);
  assert.deepEqual(profileItems(preset, 'block').map((i) => [i.label, i.kind]), [['YouTube', 'site'], ['Steam', 'app'], ['Discord', 'app'], ['203.0.113.7', 'address']]);
  assert.deepEqual(profileItems({ ...preset, blockedIps: undefined as never }, 'block').length, 3, 'a profile from before there were addresses');
});

test('each thing can be taken off, and only that one', () => {
  for (const side of ['allow', 'block'] as const) {
    for (const item of profileItems(preset, side)) {
      const left = profileItems(withoutItem(preset, side, item), side);
      assert.deepEqual(left, profileItems(preset, side).filter((i) => i.entry !== item.entry), item.label);
    }
  }
});

test('adding to one list takes it off the other', () => {
  const youtube = knownOffers('block', 'youtube')[0];
  const moved = withOffer(preset, 'allow', youtube);
  assert.equal(has(moved, 'allow', youtube), true);
  assert.equal(has(moved, 'block', youtube), false);
  assert.equal(has(withoutOffer(moved, 'allow', youtube), 'allow', youtube), false);
  assert.equal(has(withOffer(moved, 'block', youtube), 'allow', youtube), false);
});

test('open apps are offered once each, with a name that can be read', () => {
  const offers = openOffers(running('Code.exe', 'code.exe', 'my-tool.exe', ''), '');
  assert.deepEqual(offers.map((o) => [o.label, o.hint]), [['VS Code', 'code.exe'], ['My-tool', 'my-tool.exe']]);
  assert.deepEqual(labels(openOffers(running('Code.exe', 'my-tool.exe'), 'TOOL')), ['My-tool']);
  assert.deepEqual(openOffers([], 'x'), []);
});

test('distractions come first when that is what is being added', () => {
  assert.ok(labels(knownOffers('block', '')).slice(0, 5).includes('YouTube'));
  assert.ok(labels(knownOffers('allow', '')).slice(0, 5).includes('VS Code'));
  assert.ok(!labels(knownOffers('allow', '')).slice(0, 20).includes('YouTube'));
});

test('what is typed is an app, a site, or either', () => {
  const kinds = (side: 'allow' | 'block', text: string) => {
    const typed = typedOffer(side, text);
    return typed?.kind === 'offers' ? [typed.app?.entries.apps[0], typed.site?.entries.sites[0]] : typed;
  };
  assert.deepEqual(kinds('allow', 'Editor.exe'), ['editor.exe', undefined]);
  assert.deepEqual(kinds('allow', 'docs.example.com'), [undefined, 'docs.example.com']);
  assert.deepEqual(kinds('allow', 'typst'), ['typst', 'typst'], 'a plain word may be both: ask');
  assert.deepEqual(kinds('block', 'typst'), [undefined, 'typst'], 'blocked words are looked for in both');
  assert.equal(typedOffer('allow', '  '), null);
  assert.equal(typedOffer('block', 'YouTube'), null, 'it is on the list of well-known ones');
});

test('an address is only a distraction, and never one the computer needs', () => {
  assert.deepEqual(typedOffer('block', '8.8.8.8'), { kind: 'address', address: '8.8.8.8' });
  assert.equal(typedOffer('allow', '8.8.8.8'), null);
  for (const address of ['127.0.0.1', '192.168.1.1', '10.0.0.0/8', '::1']) {
    assert.deepEqual(typedOffer('block', address), { kind: 'badAddress', reason: 'protected_local' }, address);
  }
  assert.deepEqual(typedOffer('block', '8.0.0.0/4'), { kind: 'badAddress', reason: 'too_broad' });
  assert.equal(typedOffer('block', '8.8.8'), null, 'still typing');
});

test('an app and its web are two things that can be allowed one by one', () => {
  const site = (text: string) => { const o = typedOffer('allow', text); return o?.kind === 'offers' ? o : null; };
  const web = site('slack.com')?.site as Offer;
  assert.deepEqual(web.entries, { apps: [], sites: ['slack.com'] });
  const app = knownOffers('allow', 'slack').find((o) => o.label === 'Slack') as Offer;
  const withApp = withOffer(preset, 'allow', app);
  assert.deepEqual([has(withApp, 'allow', app), has(withApp, 'allow', site('slack')?.site as Offer)], [true, false]);
  const both = withOffer(withApp, 'allow', web);
  assert.deepEqual([both.apps.includes('slack.exe'), both.browserKeywords.includes('slack.com')], [true, true]);
  assert.deepEqual(withoutOffer(both, 'allow', web), withApp, 'taking one away leaves the other');
  assert.deepEqual(site('claude')?.app?.entries.apps, ['claude'], 'the other way round: the web is known, the app is typed');
  assert.deepEqual(site('claude.exe')?.app?.entries.apps, ['claude.exe']);
  assert.equal(typedOffer('allow', 'slack.exe'), null, 'this one is on the list already');
  assert.equal(typedOffer('block', 'slack'), null);
});
