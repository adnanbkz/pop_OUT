import assert from 'node:assert/strict';
import test from 'node:test';
import {
  defaultPresets,
  entriesForDetour,
  entriesForWindow,
  evaluateActiveWindow,
  OTHER_APP_KEY,
  OTHER_LEGACY_KEY,
  OTHER_SITE_KEY,
  presetTreats,
  teachPreset,
} from '../src/shared/match.ts';
import type { ActiveWindow } from '../src/shared/types.ts';

const win = (processName: string, windowTitle: string): ActiveWindow => ({
  processName,
  windowTitle,
  exePath: '',
  isSelf: false,
  idleSeconds: 0,
  timestamp: 0,
});
const project = () => defaultPresets('en').find((p) => p.id === 'project')!;

test('a nudge names apps by their .exe and sites by their keyword', () => {
  assert.deepEqual(entriesForWindow('Spotify.exe', 'Daily Mix - Spotify'), { apps: ['spotify.exe'], sites: [] });
  assert.deepEqual(entriesForWindow('msedge.exe', 'lofi beats - YouTube - Microsoft​ Edge'), {
    apps: [],
    sites: ['youtube'],
  });
  assert.deepEqual(entriesForWindow('chrome.exe', 'Home / X - Google Chrome'), { apps: [], sites: ['x.com'] });
});

test('a page or Store app known only by its title is never written into a preset', () => {
  assert.equal(entriesForWindow('chrome.exe', 'Re: salary review - Inbox - Google Chrome'), null);
  assert.equal(entriesForWindow('ApplicationFrameHost.exe', 'Photos - IMG_2041.jpg'), null);
  assert.equal(entriesForWindow('explorer.exe', 'Downloads'), null);
  assert.equal(entriesForWindow('', ''), null);
});

test('"always allow" from a nudge makes the next check count as focus, even for a blocked site', () => {
  const preset = project();
  const yt = win('msedge.exe', 'Rust conf talk - YouTube - Microsoft​ Edge');
  assert.equal(evaluateActiveWindow(yt, preset).verdict, 'distracted');
  const taught = teachPreset(preset, entriesForWindow(yt.processName, yt.windowTitle)!, 'allow');
  assert.equal(evaluateActiveWindow(yt, taught).verdict, 'focus');
  assert.ok(!taught.blockedKeywords.includes('youtube'), 'the old block would have won');
  assert.ok(taught.browserKeywords.includes('youtube'));

  const spotify = win('Spotify.exe', 'Daily Mix');
  const withSpotify = teachPreset(preset, entriesForWindow(spotify.processName, spotify.windowTitle)!, 'allow');
  assert.equal(evaluateActiveWindow(spotify, withSpotify).verdict, 'focus');
  assert.equal(presetTreats(withSpotify, { apps: ['spotify.exe'], sites: [] }), 'allow');
});

test('"always distracting" also takes the app off the allowed list (an allowed app wins)', () => {
  const preset = { ...project(), apps: [...project().apps, 'discord'] };
  const discord = win('Discord.exe', '#general');
  const blocked = teachPreset(preset, { apps: ['discord.exe'], sites: [] }, 'block');
  assert.ok(!blocked.apps.includes('discord'), 'name rule for the same app removed');
  const res = evaluateActiveWindow(discord, blocked);
  assert.equal(res.verdict, 'distracted');
  assert.equal(res.explicitlyBlocked, true);
  assert.equal(presetTreats(blocked, { apps: ['discord.exe'], sites: [] }), 'block');
});

test('teaching twice changes nothing more, and keeps the rest of the preset', () => {
  const preset = project();
  const once = teachPreset(preset, { apps: [], sites: ['youtube'] }, 'allow');
  assert.deepEqual(teachPreset(once, { apps: [], sites: ['youtube.com'] }, 'allow'), once);
  assert.deepEqual(once.apps, preset.apps);
  assert.equal(once.blockedKeywords.length, preset.blockedKeywords.length - 1);
});

test('Insights rows map back to entries; the "other" buckets cannot be taught', () => {
  assert.deepEqual(entriesForDetour('YouTube'), { apps: [], sites: ['youtube'] });
  assert.deepEqual(entriesForDetour('Discord'), { apps: ['discord.exe'], sites: [] });
  assert.deepEqual(entriesForDetour('Steam'), { apps: ['steam.exe'], sites: [] });
  assert.deepEqual(entriesForDetour('Figma'), { apps: ['figma.exe'], sites: ['figma'] }, 'both the app and the site');
  assert.deepEqual(entriesForDetour('Vlc'), { apps: ['vlc.exe'], sites: [] });
  assert.deepEqual(entriesForDetour('marca.com'), { apps: [], sites: ['marca.com'] });
  for (const bucket of [OTHER_SITE_KEY, OTHER_APP_KEY, OTHER_LEGACY_KEY, '', 'Chrome']) {
    assert.equal(entriesForDetour(bucket), null, bucket);
  }
});

test('presetTreats reports nothing for a fresh entry', () => {
  assert.equal(presetTreats(project(), { apps: ['vlc.exe'], sites: [] }), null);
  assert.equal(presetTreats(project(), { apps: [], sites: [] }), null);
  assert.equal(presetTreats(project(), { apps: [], sites: ['youtube'] }), 'block');
  assert.equal(presetTreats(project(), { apps: [], sites: ['github'] }), 'allow');
});

test('allowing a site does not let its app in', () => {
  const app = win('Discord.exe', '#general');
  const page = win('chrome.exe', '#general | Discord - Google Chrome');
  const preset = teachPreset(project(), { apps: [], sites: ['discord'] }, 'allow');
  assert.ok(preset.blockedKeywords.includes('discord.exe'));
  assert.equal(evaluateActiveWindow(app, preset).explicitlyBlocked, true);
  assert.equal(evaluateActiveWindow(page, preset).verdict, 'focus');
  const both = teachPreset(project(), { apps: ['discord.exe'], sites: ['discord'] }, 'allow');
  assert.equal(evaluateActiveWindow(app, both).verdict, 'focus');
});

test('allowing a site beats the block of one of its pages', () => {
  const page = win('chrome.exe', 'News - example.com - Google Chrome');
  const preset = { ...project(), blockedKeywords: ['https://example.com/games', 'other.org'] };
  assert.equal(evaluateActiveWindow(page, preset).explicitlyBlocked, true, 'a title does not tell the page');
  const taught = teachPreset(preset, { apps: [], sites: ['example.com'] }, 'allow');
  assert.deepEqual(taught.blockedKeywords, ['other.org']);
  assert.equal(evaluateActiveWindow(page, taught).verdict, 'focus');
});
