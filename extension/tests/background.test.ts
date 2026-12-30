// Whole sessions replayed against the real background script, with a fake clock.
// Each test is a bug the review reproduced (EXT-xx), so reverting a fix makes it fail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootBackground, FakeBrowser, fakeFetch, ownFile, setBrowserLanguages } from './helpers/fake-browser.ts';
import { loadAsPage, loadSource } from './helpers/load-source.ts';

const { defaultSettings } = await loadSource<typeof import('../src/shared/clean.ts')>('src/shared/clean.ts');

const { DICT } = await loadSource<typeof import('../src/shared/i18n.ts')>('src/shared/i18n.ts');

const MIN = 60_000;
const GITHUB = 'https://github.com/adnanbkz/pop_OUT';
const YOUTUBE = 'https://www.youtube.com/watch?v=1';

type Fake = Awaited<ReturnType<typeof bootBackground>>;
/** What the buttons of the last bubble ask for. */
const asks = (fake: Fake) => (fake.bubble?.buttons ?? []).map((b) => b.send);
const goesBack = (fake: Fake) => asks(fake).some((cmd) => cmd?.type === 'back-to-work');

const start = (fake: Fake, goalMin = 25, presetId = 'project') =>
  fake.send({ type: 'start', presetId, task: 'Essay', goalMin });

// ---------- EXT-01: browsers without some APIs ----------

for (const missing of [['idle', 'notifications'], ['windows'], ['idle', 'notifications', 'windows']] as const) {
  test(`the background works without ${missing.join(' + ')}`, async () => {
    const fake = await bootBackground({ missing: [...missing] });
    assert.equal(fake.chrome.alarms.onAlarm.count(), 1, 'alarm listener registered');
    assert.equal(fake.chrome.runtime.onStartup.count(), 1, 'startup listener registered');

    assert.deepEqual(await start(fake), { ok: true });
    assert.equal(fake.session.status, 'focus');

    await fake.goTo(YOUTUBE);
    assert.equal(fake.session.status, 'distracted');
    assert.ok(fake.alarm('nudge'), 'nudge armed');

    // A page the pet can't be drawn on, and no notifications to fall back on: no crash.
    fake.chrome.scripting.executeScript = async () => {
      throw new Error('cannot access this page');
    };
    await fake.advance(30_000);
    assert.equal(fake.session.totalNudges, 1);
  });
}

// ---------- EXT-02: sleep is not focus ----------

test('a 3 h sleep on an allowed site banks at most 90 s', async () => {
  const fake = await bootBackground();
  await start(fake, 120);
  assert.equal(fake.session.status, 'focus');
  await fake.advance(10_000);

  const rung = await fake.sleep(3 * 60 * MIN); // the missed alarm rings on wake
  assert.deepEqual(rung, ['check']);
  assert.ok(fake.session.focusedMs <= 90_000, `focusedMs=${fake.session.focusedMs}`);
  assert.equal(fake.session.done, false);
  assert.notEqual(fake.badge, '✓');
  assert.equal(fake.log.injected.length, 0, 'no "You did it!" for sleeping');
});

test('waking up into a tab switch (before the alarm) is capped too', async () => {
  const fake = await bootBackground();
  await start(fake, 120);
  fake.now += 3 * 60 * MIN; // asleep, then the first thing seen is a tab switch
  await fake.goTo('https://stackoverflow.com/q/1');
  assert.ok(fake.session.focusedMs <= 90_000, `focusedMs=${fake.session.focusedMs}`);
  assert.equal(fake.session.done, false);
});

test('a long stretch of real focus still counts in full', async () => {
  const fake = await bootBackground();
  await start(fake, 120);
  await fake.advance(45 * MIN);
  assert.equal(fake.session.focusedMs, 45 * MIN);
  assert.equal(fake.badge, '75');
});

// ---------- EXT-03: one grace period per distraction streak ----------

test('hopping between distracting sites keeps one grace period', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await start(fake);
  for (const url of ['https://reddit.com/r/all', YOUTUBE, 'https://x.com/home', YOUTUBE]) {
    await fake.advance(5_000);
    await fake.goTo(url);
  }
  assert.equal(fake.log.alarmsCreated.filter((a) => a.name === 'nudge').length, 1, 'the nudge alarm was set once');
  assert.deepEqual(fake.session.distractions, { 'youtube.com': 3, 'reddit.com': 1, 'x.com': 1 });

  await fake.advance(10_000); // 30 s after the first distracting site
  assert.equal(fake.session.totalNudges, 1);
  assert.equal(fake.log.injected.length, 1);
});

test('passing through a new tab does not restart the grace period', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await start(fake);
  const due = fake.alarm('nudge');
  await fake.advance(10_000);
  await fake.goTo('chrome://newtab/');
  await fake.advance(5_000);
  await fake.goTo('https://reddit.com/');
  assert.equal(fake.alarm('nudge'), due, 'same alarm, same time');
  await fake.advance(15_000);
  assert.equal(fake.session.totalNudges, 1);
});

test('staying distracted escalates, and coming back says welcome back', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await start(fake);
  await fake.advance(30_000);
  assert.equal(fake.bubble?.clip, 'tap', 'first nudge is gentle');
  await fake.goTo('https://reddit.com/'); // another site: same streak
  await fake.advance(2 * MIN);
  assert.equal(fake.session.totalNudges, 2);
  assert.equal(fake.bubble?.clip, 'point', 'second nudge is firm');

  await fake.goTo(GITHUB);
  assert.equal(fake.session.status, 'focus');
  assert.equal(fake.bubble?.clip, 'cheer', 'welcome back');
  assert.deepEqual(fake.answers, [], 'good news asks nothing');
  await fake.advance(MIN);
  assert.equal(fake.alarm('nudge'), undefined, 'really back: the detour is over');
  assert.equal(fake.session.streakNudges, 0);
});

test('leaving for a new tab past the grace period gives no nudge', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await start(fake);
  await fake.goTo('chrome://newtab/');
  await fake.advance(MIN);
  assert.equal(fake.session.totalNudges, 0);
  assert.equal(fake.alarm('nudge'), undefined);
});

// ---------- EXT-04: missing or deleted presets ----------

test('starting with a preset that no longer exists is refused', async () => {
  const fake = await bootBackground();
  const reply = await start(fake, 25, 'deleted-preset');
  assert.equal(reply.ok, false);
  assert.equal(fake.session, undefined);
  assert.equal(fake.alarms.size, 0);
});

test('deleting the running preset keeps the session working', async () => {
  const fake = await bootBackground();
  await start(fake);
  const settings = defaultSettings();
  settings.presets = settings.presets.filter((p) => p.id !== 'project');
  await fake.saveSettings(settings);
  await fake.goTo('https://stackoverflow.com/q/1');
  assert.equal(fake.session.status, 'focus');
  await fake.goTo(YOUTUBE);
  assert.equal(fake.session.status, 'distracted');
});

test('adding the current site to the preset counts it right away', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await start(fake);
  assert.equal(fake.session.status, 'distracted');
  const settings = defaultSettings();
  settings.presets.find((p) => p.id === 'project')!.sites.push('youtube.com');
  await fake.saveSettings(settings);
  assert.equal(fake.session.status, 'focus');
  await fake.advance(MIN);
  assert.equal(fake.session.totalNudges, 0);
  assert.equal(fake.alarm('nudge'), undefined);
});

// ---------- EXT-10: exact one-shot alarms, nothing while paused ----------

test('the goal is reached when it is due, not at the next minute', async () => {
  const fake = await bootBackground();
  const t0 = fake.now;
  await start(fake, 1);
  await fake.advance(20_000);
  await fake.goTo(YOUTUBE);
  await fake.advance(30_000);
  await fake.goTo(GITHUB); // 20 s banked, 40 s to go: the goal is at t0 + 90 s
  await fake.advance(39_000);
  assert.equal(fake.session.done, false);
  await fake.advance(1_000);
  assert.equal(fake.session.done, true);
  assert.equal(fake.now - t0, 90_000);
  assert.equal(fake.badge, '✓');
  assert.equal(fake.alarms.size, 0, 'nothing left scheduled');
});

test('an 8 h pause asks once, after 15 minutes, and then wakes and writes nothing', async () => {
  const fake = await bootBackground();
  await start(fake);
  await fake.send({ type: 'pause', minutes: null });
  assert.equal(fake.session.status, 'paused');
  assert.deepEqual([...fake.alarms.keys()], ['pause-reminder'], 'one alarm, no other');
  assert.equal(fake.alarm('pause-reminder'), fake.now + 15 * MIN);
  let writes = fake.log.writes;
  await fake.goTo(YOUTUBE); // browsing while paused changes nothing
  await fake.goTo(GITHUB);
  assert.equal(fake.log.writes, writes);

  await fake.advance(15 * MIN);
  assert.equal(fake.log.injected.length, 1);
  assert.equal(fake.bubble?.kind, 'pause');
  assert.deepEqual(asks(fake), [{ type: 'resume' }, undefined, { type: 'stop' }], 'carry on, a bit longer, or leave it');
  assert.equal(fake.session.status, 'paused', 'asking changes nothing');
  assert.equal(fake.alarms.size, 0, 'and it is not asked again');

  writes = fake.log.writes;
  await fake.advance(8 * 60 * MIN);
  await fake.goTo(YOUTUBE);
  await fake.goTo(GITHUB);
  assert.equal(fake.log.writes, writes);
  assert.equal(fake.log.injected.length, 1);

  await fake.send({ type: 'resume' });
  assert.equal(fake.session.status, 'focus');
  assert.equal(fake.session.focusedMs, 0, 'the pause was not counted');
});

test('carrying on before the 15 minutes, or a break with an end, brings no question', async () => {
  const fake = await bootBackground();
  await start(fake);
  await fake.send({ type: 'pause', minutes: null });
  await fake.advance(10 * MIN);
  await fake.send({ type: 'resume' });
  assert.equal(fake.alarm('pause-reminder'), undefined);
  await fake.send({ type: 'pause', minutes: 5 });
  assert.deepEqual([...fake.alarms.keys()], ['break-end']);
  await fake.advance(5 * MIN);
  assert.deepEqual(fake.log.injected.map((b) => b.kind), ['news'], 'only "the break is over"');
});

test('a second pause gets its own question', async () => {
  const fake = await bootBackground();
  await start(fake);
  for (let i = 1; i <= 2; i++) {
    await fake.send({ type: 'pause', minutes: null });
    await fake.advance(20 * MIN);
    assert.equal(fake.log.injected.filter((b) => b.kind === 'pause').length, i);
    await fake.send({ type: 'resume' });
  }
});

test('a 5-minute break ends by itself', async () => {
  const fake = await bootBackground();
  await start(fake);
  await fake.send({ type: 'pause', minutes: 5 });
  assert.equal(fake.alarm('break-end'), fake.now + 5 * MIN);
  await fake.advance(5 * MIN);
  assert.equal(fake.session.status, 'focus');
  assert.equal(fake.session.pausedUntil, null);
});

test('milestones pop at 25 % steps while focused', async () => {
  const fake = await bootBackground();
  await start(fake, 20);
  await fake.advance(5 * MIN);
  assert.match(fake.log.injected.at(-1)?.text ?? '', /25%/);
  await fake.advance(5 * MIN);
  assert.match(fake.log.injected.at(-1)?.text ?? '', /50%/);
});

test('the idle threshold follows the setting', async () => {
  const fake = await bootBackground();
  fake.chrome.runtime.onInstalled.fire({ reason: 'install' });
  await fake.settle();
  assert.deepEqual(fake.log.idleIntervals, [300]);
  const settings = defaultSettings();
  settings.idleMinutes = 2;
  await fake.saveSettings(settings);
  assert.equal(fake.log.idleIntervals.at(-1), 120);

  await start(fake);
  await fake.setIdle('idle');
  assert.equal(fake.session.status, 'idle');
  assert.equal(fake.alarms.size, 0, 'nothing ticks while away');
  await fake.setIdle('active');
  assert.equal(fake.session.status, 'focus');
});

// Half of the session, as in every app: a short one could reach its goal with nobody there.
test('in a short session the browser says sooner that nobody is there', async () => {
  const fake = await bootBackground();
  const last = () => [fake.log.idleIntervals.at(-1), fake.log.idleAsked.at(-1)];
  await start(fake, 5);
  assert.deepEqual(last(), [150, 150]);
  const settings = defaultSettings();
  await fake.saveSettings({ ...settings, idleMinutes: 2 });
  assert.deepEqual(last(), [120, 120], 'the minutes chosen, when they are less');
  await fake.saveSettings({ ...settings, idleMinutes: 10 });
  assert.deepEqual(last(), [150, 150]);
  await fake.restart([fake.tab.url]);
  assert.deepEqual(last(), [150, 150], 'also after the browser starts again');
  fake.chrome.runtime.onInstalled.fire({ reason: 'update' });
  await fake.settle();
  assert.deepEqual(last(), [150, 150], 'or the extension is updated');
  await start(fake, 60);
  assert.deepEqual(last(), [600, 600], 'the next session has its own');
  await start(fake, 1);
  assert.deepEqual(last(), [60, 60], 'never less than a minute');
});

// ---------- EXT-11: restart and update ----------

test('after a browser restart the status is checked again', async () => {
  const fake = await bootBackground();
  await start(fake);
  await fake.advance(MIN);
  fake.alarms.clear();
  fake.now += 60 * MIN; // browser closed for an hour
  fake.chrome.runtime.onStartup.fire();
  await fake.settle();
  assert.equal(fake.session.status, 'focus');
  assert.equal(fake.session.focusedMs, MIN, 'the closed hour is not counted');
  assert.equal(fake.badge, '24');
  assert.ok(fake.alarm('check'), 'the check alarm is back');
});

test('a session left halfway days ago ends at the next browser start, on the day it was worked on', async () => {
  const { dayKey } = await loadSource<typeof import('../src/shared/stats.ts')>('src/shared/stats.ts');
  const fake = await bootBackground();
  await start(fake);
  await fake.advance(5 * MIN);
  const worked = dayKey(fake.now);
  fake.now += 3 * 24 * 60 * MIN;
  await fake.restart([GITHUB]);
  assert.equal(fake.session, undefined);
  assert.equal(fake.badge, '');
  assert.equal(fake.alarm('check'), undefined);
  assert.deepEqual(Object.keys(fake.store.totals), [worked]);
  assert.equal(fake.store.totals[worked].focusedMs, 5 * MIN);
  assert.equal(fake.store.totals[worked].goals, 0);
});

test('a long lunch with the session paused does not end it', async () => {
  const fake = await bootBackground();
  await start(fake);
  await fake.advance(5 * MIN);
  await fake.send({ type: 'pause', minutes: null });
  fake.now += 3 * 60 * MIN;
  await fake.restart([GITHUB]);
  assert.equal(fake.session.status, 'paused');
  assert.equal(fake.session.focusedMs, 5 * MIN);
});

test('a distracting tab restored at startup gets a fresh grace period', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await start(fake);
  fake.alarms.clear();
  fake.now += 60 * MIN;
  fake.chrome.runtime.onStartup.fire();
  await fake.settle();
  assert.equal(fake.session.status, 'distracted');
  assert.equal(fake.alarm('nudge'), fake.now + 30_000);
});

test('a browser update is left to the restart, which does not count the closed time', async () => {
  const fake = await bootBackground();
  await start(fake);
  fake.alarms.clear();
  fake.now += 60 * MIN; // closed for the update
  fake.chrome.runtime.onInstalled.fire({ reason: 'chrome_update' });
  fake.chrome.runtime.onStartup.fire();
  await fake.settle();
  assert.equal(fake.session.focusedMs, 0);
  assert.equal(fake.session.status, 'focus');
});

test('an update re-arms the alarms of a running session', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await start(fake);
  const due = fake.alarm('nudge');
  fake.alarms.clear(); // updates can drop alarms
  fake.alarms.set('tick', { name: 'tick', scheduledTime: fake.now + MIN }); // from an older version
  fake.chrome.runtime.onInstalled.fire({ reason: 'update', previousVersion: '0.2.0' });
  await fake.settle();
  assert.equal(fake.alarm('nudge'), due);
  assert.equal(fake.alarm('tick'), undefined, 'the old once-a-minute alarm is gone');
  assert.equal(fake.badge, '25');

  await fake.goTo(GITHUB);
  fake.alarms.clear();
  fake.chrome.runtime.onInstalled.fire({ reason: 'update', previousVersion: '0.2.0' });
  await fake.settle();
  assert.ok(fake.alarm('check'));
});

// EXT-U5 (round 2): the welcome card is for new installs, not for everyone who updates.
test('an update skips the first-run welcome; an install keeps it', async () => {
  const updated = await bootBackground();
  updated.chrome.runtime.onInstalled.fire({ reason: 'update', previousVersion: '0.2.0' });
  await updated.settle();
  assert.equal(updated.store.welcomed, true);

  const installed = await bootBackground();
  installed.chrome.runtime.onInstalled.fire({ reason: 'install' });
  await installed.settle();
  assert.equal(installed.store.welcomed, undefined);
  assert.equal(installed.log.optionsOpened, 1, 'Settings opens, with the card');
});

// ---------- EXT-16: local files ----------

test('a local PDF is neutral, not a distraction with no name', async () => {
  const fake = await bootBackground({ url: 'file:///Users/me/Downloads/chapter3.pdf' });
  await start(fake, 25, 'study');
  assert.equal(fake.session.status, 'neutral');
  assert.equal(fake.alarm('nudge'), undefined);
  assert.deepEqual(fake.session.distractions, {});
});

test('a local folder in the preset counts as focus', async () => {
  const fake = await bootBackground({ url: 'file:///Users/me/Study/chapter3.pdf' });
  const settings = defaultSettings();
  settings.presets.find((p) => p.id === 'study')!.sites.push('file:///Users/me/Study');
  await fake.saveSettings(settings);
  await start(fake, 25, 'study');
  assert.equal(fake.session.status, 'focus');
});

// ---------- EXT-08: visited sites are forgotten when the session ends ----------

test('reaching the goal wipes the names of the distracting sites', async () => {
  const fake = await bootBackground();
  await start(fake, 1);
  await fake.goTo(YOUTUBE);
  await fake.goTo('https://reddit.com/');
  await fake.goTo(GITHUB);
  assert.deepEqual(fake.session.distractions, { 'youtube.com': 1, 'reddit.com': 1 }, 'kept while it runs');
  await fake.advance(MIN);
  assert.equal(fake.session.done, true);
  assert.deepEqual(fake.session.distractions, {});
  assert.equal(fake.session.currentHost, '');
});

test('a goal reached on the way to a distracting site keeps no site name either', async () => {
  const fake = await bootBackground();
  await start(fake, 1);
  fake.now += MIN + 1_000; // the check alarm hasn't rung yet when the tab switch arrives
  await fake.goTo(YOUTUBE);
  assert.equal(fake.session.done, true);
  assert.deepEqual(fake.session.distractions, {});
  assert.equal(fake.session.currentHost, '');
});

test('a finished session is deleted at the next browser start', async () => {
  const fake = await bootBackground();
  await start(fake, 1);
  await fake.advance(MIN);
  assert.equal(fake.badge, '✓');
  fake.chrome.runtime.onStartup.fire();
  await fake.settle();
  assert.equal(fake.session, undefined);
  assert.equal(fake.badge, '');
});

test('an update wipes the sites an older version kept in a finished session', async () => {
  const fake = await bootBackground();
  await start(fake, 1);
  await fake.advance(MIN);
  fake.store.session = { ...fake.session, currentHost: 'x.com', distractions: { 'x.com': 2 } };
  fake.chrome.runtime.onInstalled.fire({ reason: 'update', previousVersion: '0.2.0' });
  await fake.settle();
  assert.equal(fake.session.done, true, 'the summary is still there');
  assert.deepEqual(fake.session.distractions, {});
  assert.equal(fake.session.currentHost, '');
});

// ---------- EXT-06: celebrations reach you when the browser is in the background ----------

test('a goal reached while you work in another app also sends a notification', async () => {
  const fake = await bootBackground();
  await start(fake, 1); // Project keeps counting outside the browser
  await fake.setWindowFocused(false);
  assert.equal(fake.session.status, 'focus');
  await fake.advance(MIN);
  assert.equal(fake.session.done, true);
  assert.equal(fake.log.notified.length, 1);
  assert.match(fake.log.notified[0], /Essay|1 min/); // some of its lines name the task, all of them the minutes
  const bubble = fake.log.injected.at(-1);
  assert.equal(bubble?.text, fake.log.notified[0], 'the pet waits on the page too');
  assert.equal(bubble?.autoHide, 0, 'and stays until you dismiss it');
});

test('Firefox shows the notification too: it takes no option it does not know', async () => {
  for (const firefox of [true, false]) {
    const fake = await bootBackground({ firefox });
    await start(fake, 1);
    await fake.setWindowFocused(false);
    await fake.advance(MIN);
    assert.equal(fake.log.notified.length, 1, firefox ? 'Firefox' : 'Chrome');
    assert.equal('silent' in fake.log.notes[0], !firefox, 'in Chrome it makes no sound');
  }
});

test('milestones reached outside the browser notify; with the browser in front they do not', async () => {
  const fake = await bootBackground();
  await start(fake, 20);
  await fake.advance(5 * MIN);
  assert.match(fake.log.injected.at(-1)?.text ?? '', /25%/);
  assert.equal(fake.log.notified.length, 0, 'the pet on the page is enough');
  await fake.setWindowFocused(false);
  await fake.advance(5 * MIN);
  assert.equal(fake.log.notified.length, 1);
  assert.match(fake.log.notified[0], /50%/);
});

// ---------- EXT-15: pages can't tell pop_OUT is installed ----------

test('the built-in pet travels inside the message, not as a link to an extension file', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await fake.send({ type: 'test-pop' });
  await fake.settle();
  const sheet = fake.bubble?.pet?.sheet.url ?? '';
  assert.match(sheet, /^data:image\/png;base64,/, 'a PNG, inline');
  assert.equal(Buffer.from(sheet.split(',')[1], 'base64').equals(ownFile('ext://art/pip.png')), true, 'byte for byte');
  assert.doesNotMatch(JSON.stringify(fake.bubble), /ext:/, 'and no address of the extension anywhere else');
});

test('a pop-up brings the chosen pet only, and stays light', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await fake.send({ type: 'test-pop' });
  await fake.settle();
  const message = JSON.stringify(fake.bubble);
  // Up to 0.3 the picture alone was 78 KB (Pip), and up to 400 KB with an imported pet.
  assert.ok(message.length < 60_000, `${message.length} bytes`);
  assert.doesNotMatch(message, /"bio"|"species"/, 'nothing the bubble does not show');
});

// ---------- EXT-09: the keyboard can reach the pet ----------

test('the keyboard shortcut asks the active tab to move to the pet', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  fake.chrome.commands.onCommand.fire('focus-pet');
  await fake.settle();
  assert.deepEqual(fake.log.tabMessages, [{ tabId: 1, msg: { type: 'focus-pet' } }]);
  fake.chrome.commands.onCommand.fire('something-else');
  await fake.settle();
  assert.equal(fake.log.tabMessages.length, 1);
});

test('a browser without keyboard shortcuts still runs the timer', async () => {
  const fake = await bootBackground({ missing: ['commands'] });
  assert.deepEqual(await start(fake), { ok: true });
  assert.equal(fake.session.status, 'focus');
});

// ---------- EXT-U1: "Allow this site" from the nudge and the popup ----------

const project = () => defaultSettings().presets.find((p) => p.id === 'project')!;

test('the nudge offers to allow its site, which then counts for this session only', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await start(fake);
  await fake.advance(30_000);
  assert.ok(asks(fake).some((cmd) => cmd?.type === 'allow-host' && cmd.host === 'youtube.com' && !cmd.toPreset));
  const shown = fake.log.injected.length;

  assert.deepEqual(await fake.sendFromPage({ type: 'allow-host', host: 'youtube.com' }), { ok: true });
  assert.equal(fake.session.status, 'focus');
  assert.deepEqual(fake.session.allowed, ['youtube.com']);
  assert.equal(fake.alarm('nudge'), undefined, 'no more nudges');
  assert.equal(fake.log.injected.length, shown, 'no "welcome back": you never left');
  assert.equal(fake.store.settings, undefined, 'the preset itself is unchanged');
  await fake.advance(MIN);
  assert.equal(fake.session.focusedMs, MIN);

  await fake.send({ type: 'stop' });
  await start(fake);
  assert.equal(fake.session.status, 'distracted', 'the next session starts from the preset again');
});

test('the time on a site that turned out to be for the task is not time off task', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await start(fake);
  await fake.advance(30_000);
  await fake.sendFromPage({ type: 'allow-host', host: 'youtube.com' });
  await fake.goTo('https://reddit.com/');
  await fake.advance(30_000);
  assert.equal(fake.bubble?.about, 'reddit.com, 30 s off task');
});

test('a page cannot pick which site gets allowed', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await start(fake);
  await fake.advance(30_000);
  await fake.sendFromPage({ type: 'allow-host', host: 'evil.example' });
  assert.deepEqual(fake.session.allowed, ['youtube.com'], 'the site of the tab, not the name sent');
});

test('sites allowed for the session are forgotten with the other site names', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await start(fake, 1);
  await fake.advance(30_000);
  await fake.sendFromPage({ type: 'allow-host', host: 'youtube.com' });
  await fake.advance(MIN);
  assert.equal(fake.session.done, true);
  assert.deepEqual(fake.session.allowed, []);
});

test('"Add to preset" in the popup saves the site in the running preset', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await start(fake);
  await fake.send({ type: 'allow-host', host: 'https://www.YouTube.com/', toPreset: true });
  const saved = (fake.store.settings as any).presets.find((p: any) => p.id === 'project');
  assert.deepEqual(saved.sites, [...project().sites, 'youtube.com']);
  assert.ok(!saved.blocked.includes('youtube.com'), 'and off the other list');
  assert.deepEqual(fake.session.allowed, [], 'kept in the preset, not as a session extra');
  assert.equal(fake.session.status, 'focus');
});

test('"Add to preset" with the preset deleted allows the site for this session', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await start(fake);
  const settings = defaultSettings();
  settings.presets = settings.presets.filter((p) => p.id !== 'project');
  await fake.saveSettings(settings);
  await fake.send({ type: 'allow-host', host: 'youtube.com', toPreset: true });
  assert.deepEqual(fake.session.allowed, ['youtube.com']);
  assert.equal(fake.session.status, 'focus');
});

test('the test pop-up shows the buttons, but none of them does anything', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await fake.send({ type: 'test-pop' });
  await fake.settle();
  assert.ok(fake.answers.length >= 3);
  assert.deepEqual(asks(fake).filter(Boolean), []);
});

test('"Always goes with" from the nudge changes the profile, only for the site it asked about', async () => {
  const fake = await bootBackground({ url: 'https://www.youtube.com/watch?v=1' });
  await start(fake);
  const always = { type: 'allow-host', host: 'evil.example', toPreset: true };
  await fake.sendFromPage(always);
  assert.equal(fake.store.settings, undefined, 'nobody had asked yet');
  await fake.send({ type: 'stop' });

  await start(fake);
  await fake.advance(30_000);
  assert.ok(fake.answers.includes('Always goes with “Code”'), fake.answers.join());
  await fake.sendFromPage(always);
  const saved = (fake.store.settings as any).presets.find((p: any) => p.id === 'project');
  assert.ok(saved.sites.includes('youtube.com') && !saved.sites.includes('evil.example'));
  assert.equal(fake.session.status, 'focus');
});

test('a page can only send what a bubble can: no sessions, tasks or diary', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await fake.sendFromPage({ type: 'start', presetId: 'project', task: 'x', goalMin: 5 });
  assert.equal(fake.session, undefined);
  await fake.sendFromPage({ type: 'task-add', text: 'spam' });
  assert.equal(fake.store.tasks, undefined);
  fake.store.totals = { '2023-11-14': { focusedMs: 60_000, sessions: 1, goals: 0, nudges: 0, comebacks: 0 } };
  await fake.sendFromPage({ type: 'forget-diary' });
  assert.ok(fake.store.totals);
});

// ---------- EXT-U2: "Take me back" returns to the tab you were working in ----------

test('the nudge takes you back to the tab you were working in', async () => {
  const fake = await bootBackground(); // tab 1: github
  await start(fake);
  await fake.openTab(YOUTUBE);
  await fake.advance(30_000);
  const nudge = fake.log.injected.at(-1);
  assert.equal(goesBack(fake), true);
  assert.equal(nudge?.tabId, 2, 'drawn on the YouTube tab');

  await fake.sendFromPage({ type: 'back-to-work' });
  await fake.settle();
  assert.deepEqual(fake.log.activated, [1]);
  assert.deepEqual(fake.log.focusedWindows, [1], 'its window comes to the front too');
  assert.equal(fake.session.status, 'focus');
  assert.equal(fake.bubble?.clip, 'cheer', 'welcome back, on the work tab');
});

test('browsing away inside the work tab gives the plain "I\'m on it"', async () => {
  const fake = await bootBackground();
  await start(fake);
  await fake.goTo(YOUTUBE); // same tab
  await fake.advance(30_000);
  assert.equal(goesBack(fake), false);
});

test('a work tab closed since then: "Take me back" does nothing and breaks nothing', async () => {
  const fake = await bootBackground();
  await start(fake);
  await fake.openTab(YOUTUBE);
  await fake.advance(30_000);
  assert.equal(goesBack(fake), true);
  fake.closeTab(1);
  assert.deepEqual(await fake.sendFromPage({ type: 'back-to-work' }), { ok: true });
  assert.deepEqual(fake.log.activated, []);
  assert.equal(fake.session.status, 'distracted');
});

test('a work tab closed before the nudge: no "Take me back" button that would do nothing', async () => {
  const fake = await bootBackground();
  await start(fake);
  await fake.openTab(YOUTUBE);
  fake.closeTab(1);
  await fake.advance(30_000);
  assert.equal(goesBack(fake), false);
  assert.equal(fake.answers[0], 'I’m on it');
  assert.equal(fake.session.workTab, null, 'forgotten');
});

// The bubble's texts follow the browser's language. The fake browser used to take this computer's, so
// the English label above failed on a PC in Spanish. It is English now unless a test asks otherwise.
test('the fake browser speaks the language a test asks for, never this computer\'s', async () => {
  const thisComputer = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!;
  Object.defineProperty(globalThis, 'navigator', { value: { language: 'fr-FR', languages: ['fr-FR'] }, configurable: true });
  try {
    const firstLabel = async (opts: Parameters<typeof bootBackground>[0]) => {
      const fake = await bootBackground({ url: YOUTUBE, ...opts });
      await start(fake);
      await fake.advance(30_000);
      return fake.answers[0];
    };
    assert.equal(await firstLabel({}), 'I’m on it');
    assert.equal(await firstLabel({ languages: ['es-ES', 'en'] }), DICT.es.imOnIt);
  } finally {
    Object.defineProperty(globalThis, 'navigator', thisComputer);
  }
});

test('after a browser restart, "Take me back" never leads to a tab of the last run', async () => {
  const fake = await bootBackground(); // tab 1: github
  await start(fake);
  assert.deepEqual(fake.session.workTab, { tabId: 1 });
  // Ids start over: 1 is now an unrelated restored tab, and you're on YouTube in tab 2.
  await fake.restart(['https://news.ycombinator.com/', YOUTUBE]);
  assert.equal(fake.session.workTab, null);
  await fake.advance(30_000);
  assert.equal(goesBack(fake), false);
  await fake.sendFromPage({ type: 'back-to-work' });
  await fake.settle();
  assert.deepEqual(fake.log.activated, [], 'Hacker News is not brought forward');

  await fake.openTab(GITHUB); // working again in this run: a new work tab
  assert.deepEqual(fake.session.workTab, { tabId: 3 });
});

test('a work tab that drifted to a distracting site is not offered', async () => {
  const fake = await bootBackground(); // tab 1: github
  await start(fake);
  await fake.goTo(YOUTUBE); // the same tab moves on
  assert.equal(fake.session.workTab, null);
  await fake.openTab('https://www.reddit.com/');
  await fake.advance(30_000);
  assert.equal(goesBack(fake), false, 'no button that leads to YouTube');
  await fake.sendFromPage({ type: 'back-to-work' });
  await fake.settle();
  assert.deepEqual(fake.log.activated, []);
});

test('a work tab that moved on while you were in another tab is not offered', async () => {
  const fake = await bootBackground(); // tab 1: github
  await start(fake);
  await fake.openTab(YOUTUBE);
  fake.tabs.get(1)!.url = 'https://www.reddit.com/'; // a link or a redirect, out of sight
  await fake.advance(30_000);
  assert.equal(goesBack(fake), false);
  assert.equal(fake.session.workTab, null);
});

test('"Take me back" brings forward the window the work tab is in now', async () => {
  const fake = await bootBackground(); // tab 1: github, window 1
  await start(fake);
  await fake.openTab(YOUTUBE);
  fake.tabs.get(1)!.windowId = 2; // dragged out into its own window
  await fake.advance(30_000);
  assert.equal(goesBack(fake), true);
  await fake.sendFromPage({ type: 'back-to-work' });
  await fake.settle();
  assert.deepEqual(fake.log.activated, [1]);
  assert.deepEqual(fake.log.focusedWindows, [2], 'not the window it used to be in');
});

test('a pause on the work tab keeps it', async () => {
  const fake = await bootBackground(); // tab 1: github
  await start(fake);
  await fake.send({ type: 'pause', minutes: null });
  await fake.openTab(YOUTUBE);
  await fake.send({ type: 'resume' });
  assert.equal(fake.session.status, 'distracted');
  await fake.advance(30_000);
  assert.equal(goesBack(fake), true);
});

test('a work tab that drifted during a pause is caught before the nudge', async () => {
  const fake = await bootBackground(); // tab 1: github
  await start(fake);
  await fake.send({ type: 'pause', minutes: null });
  await fake.goTo(YOUTUBE); // a pause writes nothing, so the work tab is still remembered here
  await fake.openTab('https://www.reddit.com/');
  await fake.send({ type: 'resume' });
  await fake.advance(30_000);
  assert.equal(goesBack(fake), false);
});

test('the work tab is only taken from a tab you are looking at', async () => {
  const fake = await bootBackground({ url: YOUTUBE }); // tab 1: distracting from the start
  await start(fake);
  assert.equal(fake.session.workTab, null);
  await fake.setWindowFocused(false); // Project counts time in other apps: focus, but not this tab
  assert.equal(fake.session.status, 'focus');
  assert.equal(fake.session.workTab, null);
  await fake.setWindowFocused(true);
  await fake.advance(30_000);
  assert.equal(goesBack(fake), false, 'nowhere to go back to');
});

test('a finished session forgets the work tab', async () => {
  const fake = await bootBackground();
  await start(fake, 1);
  assert.deepEqual(fake.session.workTab, { tabId: 1 });
  await fake.advance(MIN);
  assert.equal(fake.session.done, true);
  assert.equal(fake.session.workTab, null);
});

// ---------- EXT-U6: a keyboard shortcut pauses and resumes ----------

test('the pause shortcut pauses a running session and resumes it', async () => {
  const fake = await bootBackground();
  await start(fake);
  fake.chrome.commands.onCommand.fire('toggle-pause');
  await fake.settle();
  assert.equal(fake.session.status, 'paused');
  assert.deepEqual([...fake.alarms.keys()], ['pause-reminder']);
  fake.chrome.commands.onCommand.fire('toggle-pause');
  await fake.settle();
  assert.equal(fake.session.status, 'focus');
  assert.equal(fake.session.pausedUntil, null);
  assert.equal(fake.alarm('pause-reminder'), undefined);
});

test('the pause shortcut ends a 5-minute break early', async () => {
  const fake = await bootBackground();
  await start(fake);
  await fake.send({ type: 'pause', minutes: 5 });
  fake.chrome.commands.onCommand.fire('toggle-pause');
  await fake.settle();
  assert.equal(fake.session.status, 'focus');
  assert.equal(fake.alarm('break-end'), undefined);
});

test('the pause shortcut does nothing without a session, or after the goal', async () => {
  const fake = await bootBackground();
  fake.chrome.commands.onCommand.fire('toggle-pause');
  await fake.settle();
  assert.equal(fake.session, undefined);
  await start(fake, 1);
  await fake.advance(MIN);
  fake.chrome.commands.onCommand.fire('toggle-pause');
  await fake.settle();
  assert.equal(fake.session.done, true);
  assert.equal(fake.session.status, 'focus');
});

// ---------- EXT-U4: daily totals, no site names ----------

test('a reached goal is added to today\'s totals once, with nudges and comebacks', async () => {
  const { dayKey } = await loadSource<typeof import('../src/shared/stats.ts')>('src/shared/stats.ts');
  const fake = await bootBackground();
  await start(fake, 2);
  await fake.goTo(YOUTUBE);
  await fake.advance(30_000); // nudged
  await fake.goTo(GITHUB); // came back
  await fake.advance(2 * MIN);
  assert.equal(fake.session.done, true);
  assert.equal(fake.session.comebacks, 1);
  const today = { focusedMs: 2 * MIN, sessions: 1, goals: 1, nudges: 1, comebacks: 1 };
  assert.deepEqual(fake.store.totals, { [dayKey(fake.now)]: today });
  assert.doesNotMatch(JSON.stringify(fake.store.totals), /youtube|github|Essay/);

  await fake.send({ type: 'stop' }); // "New session" on the done screen
  assert.deepEqual(fake.store.totals, { [dayKey(fake.now)]: today }, 'not counted twice');
});

test('a stopped session counts its focus up to the moment you stop', async () => {
  const { dayKey } = await loadSource<typeof import('../src/shared/stats.ts')>('src/shared/stats.ts');
  const fake = await bootBackground();
  await start(fake);
  await fake.advance(10 * MIN + 20_000); // the last 20 s aren't banked by an alarm yet
  await fake.send({ type: 'stop' });
  assert.deepEqual(fake.store.totals, {
    [dayKey(fake.now)]: { focusedMs: 10 * MIN + 20_000, sessions: 1, goals: 0, nudges: 0, comebacks: 0 },
  });
});

test('starting and stopping straight away leaves no totals', async () => {
  const fake = await bootBackground({ url: 'chrome://newtab/' });
  await start(fake);
  await fake.send({ type: 'stop' });
  assert.equal(fake.store.totals, undefined);
});

test('a storage too full for the totals never blocks the goal or Stop', async () => {
  const fake = await bootBackground();
  const set = fake.chrome.storage.local.set;
  fake.chrome.storage.local.set = async (obj: Record<string, unknown>) => {
    if ('totals' in obj) throw new Error('QuotaExceededError');
    return set(obj);
  };
  await start(fake, 1);
  await fake.advance(MIN);
  assert.equal(fake.session.done, true);
  assert.equal(fake.badge, '✓');
  await fake.send({ type: 'stop' });
  await start(fake);
  await fake.advance(MIN);
  assert.deepEqual(await fake.send({ type: 'stop' }), { ok: true });
  assert.equal(fake.session, undefined);
});

// EXT-U4 (round 2): "kept 14 days" must hold even when no session ends for a while.
test('days older than 14 are dropped when the browser starts or pop_OUT updates', async () => {
  const { dayKey } = await loadSource<typeof import('../src/shared/stats.ts')>('src/shared/stats.ts');
  const day = { focusedMs: MIN, sessions: 1, goals: 0, nudges: 0, comebacks: 0 };
  const fake = await bootBackground();
  const recent = dayKey(fake.now - 3 * 24 * 60 * MIN);
  fake.store.totals = { [dayKey(fake.now - 20 * 24 * 60 * MIN)]: day, [recent]: day };
  fake.chrome.runtime.onStartup.fire();
  await fake.settle();
  assert.deepEqual(fake.store.totals, { [recent]: day });

  const writes = fake.log.writes;
  fake.chrome.runtime.onStartup.fire();
  await fake.settle();
  assert.equal(fake.log.writes, writes, 'nothing to drop, nothing written');

  fake.now += 12 * 24 * 60 * MIN; // the recent day is now 15 days old
  fake.chrome.runtime.onInstalled.fire({ reason: 'update', previousVersion: '0.2.0' });
  await fake.settle();
  assert.equal(fake.store.totals, undefined, 'no day left: the key is gone');
});

// ---------- EXT-U7: Chinese, Arabic and French ----------

test('an Arabic nudge comes with its buttons already in Arabic', async () => {
  const fake = await bootBackground(); // tab 1: github
  fake.store.settings = { ...defaultSettings(), lang: 'ar' };
  await start(fake);
  await fake.openTab(YOUTUBE);
  await fake.advance(30_000);
  const nudge = fake.bubble!;
  assert.equal(nudge.lang, 'ar');
  const { ar } = DICT;
  assert.deepEqual(fake.answers.slice(0, 3), [ar.takeBack, ar.giveMe5, ar.itIsWork]);
  assert.match(nudge.closeLabel, /[\u0600-\u06ff]/);
  // The site and the task keep their own direction inside the sentence.
  assert.ok(nudge.about.includes('\u2068youtube.com\u2069'), nudge.about);
  assert.doesNotMatch(nudge.text.replaceAll(/\u2068[^\u2069]*\u2069/g, ''), /[a-z]/i, nudge.text);
});

test('a bubble with nothing to answer has no buttons but the one to close it', async () => {
  const fake = await bootBackground();
  fake.store.settings = { ...defaultSettings(), lang: 'zh' };
  await start(fake, 4);
  await fake.advance(MIN); // 25 % of the goal
  assert.match(fake.bubble!.text, /25%/);
  assert.deepEqual(fake.answers, []);
  assert.equal(fake.bubble!.closeLabel, DICT.zh.close);
});

test('the test pop-up names a task in the user language', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  fake.store.settings = { ...defaultSettings(), lang: 'fr' };
  await fake.send({ type: 'test-pop' });
  await fake.settle();
  assert.match(fake.bubble!.text, /youtube\.com/);
  assert.doesNotMatch(fake.bubble!.text, /your project/);
});

// ---------- a bubble only answers for the moment it was drawn for ----------

test('an old pause bubble cannot stop another session, and leaves when its pause ends', async () => {
  const fake = await bootBackground(); // tab 1
  await start(fake);
  await fake.send({ type: 'pause', minutes: null });
  await fake.advance(15 * MIN);
  const old = fake.onPage.get(1);
  assert.equal(old?.kind, 'pause');
  await fake.openTab(GITHUB);
  assert.equal(fake.onPage.has(1), true, 'still paused: it stays');
  await fake.send({ type: 'stop' });
  assert.equal(fake.onPage.has(1), false, 'its session is over');

  await start(fake);
  const { startedAt } = fake.session;
  for (const cmd of [{ type: 'stop' }, { type: 'pause', minutes: 5 }, { type: 'resume' }]) {
    assert.deepEqual(await fake.sendFromPage(cmd, old), { ok: true });
    assert.deepEqual([fake.session?.startedAt, fake.session?.status], [startedAt, 'focus'], cmd.type);
  }
});

test('the bubble of an earlier pause in the same session is old too', async () => {
  const fake = await bootBackground();
  await start(fake);
  await fake.send({ type: 'pause', minutes: null });
  await fake.advance(15 * MIN);
  const old = fake.onPage.get(1);
  await fake.send({ type: 'resume' });
  assert.equal(fake.onPage.has(1), false);
  await fake.send({ type: 'pause', minutes: null });
  await fake.sendFromPage({ type: 'stop' }, old);
  assert.equal(fake.session?.status, 'paused');

  await fake.advance(15 * MIN);
  await fake.sendFromPage({ type: 'stop' });
  assert.equal(fake.session, undefined, 'the one of now does answer');
});

test('a reminder leaves its page when you go back to work or on to another site, not for a new tab', async () => {
  const fake = await bootBackground(); // tab 1: github
  await start(fake);
  await fake.openTab(YOUTUBE);
  await fake.advance(30_000);
  const old = fake.onPage.get(2);
  assert.equal(old?.kind, 'nudge');
  await fake.openTab('chrome://newtab/');
  assert.equal(fake.onPage.has(2), true);
  await fake.openTab('https://reddit.com/');
  assert.equal(fake.onPage.has(2), false);
  await fake.sendFromPage({ type: 'pause', minutes: 5 }, old);
  assert.equal(fake.session.status, 'distracted');

  await fake.advance(3 * MIN);
  assert.equal(fake.onPage.has(4), true);
  await fake.openTab(GITHUB);
  assert.equal(fake.onPage.has(4), false);
});

test('what a session keeps about its bubble goes with it, and with a restart of the browser', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  await start(fake, 1);
  await fake.advance(30_000);
  assert.equal(fake.session.bubble.tabId, 1);
  await fake.restart([YOUTUBE]);
  assert.equal(fake.session.bubble, undefined);
  await fake.advance(30_000);
  await fake.sendFromPage({ type: 'allow-host', host: 'youtube.com' });
  await fake.advance(MIN);
  assert.equal(fake.session.done, true);
  assert.equal(fake.session.bubble, undefined);
});

// ---------- A pet that evolves ----------

/** The last days in the diary, with an hour each. */
const daysBefore = (now: number, n: number) => {
  const day = (ago: number) => {
    const d = new Date(now);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - ago);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const totals = { focusedMs: 60 * MIN, sessions: 1, goals: 1, nudges: 0, comebacks: 0 };
  return Object.fromEntries(Array.from({ length: n }, (_, i) => [day(i + 1), totals]));
};

test('with the third day in a row and two hours together the pet evolves, and comes in its new form', async () => {
  const fake = await bootBackground();
  fake.store.settings = { ...defaultSettings(), petId: 'pip' };
  fake.store.totals = daysBefore(fake.now, 2);
  fake.store.growth = { pip: { ms: 110 * MIN, form: 1 } };
  await start(fake, 25);
  await fake.advance(25 * MIN);
  assert.equal(fake.session.done, true);
  assert.deepEqual(fake.store.growth, { pip: { ms: 135 * MIN, form: 2 } });
  assert.equal(fake.store.evolved, 'pip', 'the popup has something to say');
  const drawn = Buffer.from(fake.bubble!.pet!.sheet.url.split(',')[1], 'base64');
  assert.ok(drawn.equals(ownFile('ext://art/evolved/pip-2.png')), 'it celebrates in its new form');
});

test('hours without days, or days with another pet, change nothing yet', async () => {
  const fake = await bootBackground();
  fake.store.settings = { ...defaultSettings(), petId: 'miso' };
  fake.store.totals = daysBefore(fake.now, 5);
  fake.store.growth = { pip: { ms: 110 * MIN, form: 1 } };
  await start(fake, 25);
  await fake.advance(25 * MIN);
  assert.deepEqual(fake.store.growth, { pip: { ms: 110 * MIN, form: 1 }, miso: { ms: 25 * MIN, form: 1 } });
  assert.equal(fake.store.evolved, undefined);
});

test('a session stopped halfway counts for the pet, and deleting the diary takes the hours but not the form', async () => {
  const fake = await bootBackground();
  fake.store.settings = { ...defaultSettings(), petId: 'pip' };
  fake.store.growth = { pip: { ms: 60 * MIN, form: 2 }, miso: { ms: MIN, form: 1 } };
  await start(fake, 25);
  await fake.advance(10 * MIN);
  await fake.send({ type: 'stop' });
  assert.equal((fake.store.growth as any).pip.ms, 70 * MIN);
  await fake.send({ type: 'forget-diary' });
  assert.deepEqual(fake.store.growth, { pip: { ms: 0, form: 2 } });
});

test('changing pet in the middle of a session leaves each one the minutes it was there', async () => {
  const fake = await bootBackground();
  const settings = { ...defaultSettings(), petId: 'pip' };
  await fake.chrome.storage.local.set({ settings });
  await start(fake, 25);
  await fake.advance(20 * MIN);
  await fake.chrome.storage.local.set({ settings: { ...settings, petId: 'miso' } });
  await fake.advance(5 * MIN);
  assert.equal(fake.session.done, true);
  assert.deepEqual(fake.store.growth, { pip: { ms: 20 * MIN, form: 1 }, miso: { ms: 5 * MIN, form: 1 } });
  assert.equal(fake.store.together, undefined, 'nothing is left of it');
});

test('studying gives coins, and the shop refuses what cannot be paid', async () => {
  const fake = await bootBackground();
  fake.store.settings = { ...defaultSettings(), petId: 'pip' };
  await start(fake, 25);
  await fake.advance(25 * MIN);
  assert.equal(fake.session.done, true);
  const purse = () => fake.store.purse as any;
  assert.equal(purse().coins, 40 + 30, 'the gift, 25 minutes and the goal');
  await fake.send({ type: 'answer-finish', answer: 'yes' });
  assert.equal(purse().coins, 70, 'only once');
  assert.deepEqual(await fake.send({ type: 'shop', deed: { do: 'buy', pet: 'pip', wear: 'beanie' } }), { ok: true });
  assert.deepEqual([purse().coins, purse().outfits], [10, { pip: { head: 'beanie' } }]);
  const refused = await fake.send({ type: 'shop', deed: { do: 'buy', pet: 'pip', wear: 'cap' } });
  assert.equal(refused.ok, false);
  assert.deepEqual([purse().coins, purse().owned], [10, ['beanie']]);
});

test('a web page cannot spend the coins even with a live bubble stamp', async () => {
  const fake = await bootBackground();
  await start(fake, 25);
  await fake.openTab(YOUTUBE);
  await fake.advance(30_000);
  assert.ok(fake.session.bubble?.stamp, 'the bubble has a live stamp');
  await fake.sendFromPage({ type: 'shop', deed: { do: 'feed', pet: 'pip', food: 'apple' } });
  assert.equal(fake.store.purse, undefined);
});

test('deleting the diary leaves the coins and forgets when they were earned', async () => {
  const fake = await bootBackground();
  await start(fake, 25);
  await fake.advance(10 * MIN);
  await fake.send({ type: 'stop' });
  assert.equal((fake.store.purse as any).last.coins, 10);
  await fake.send({ type: 'forget-diary' });
  assert.deepEqual(fake.store.purse, { coins: 50, owned: [], outfits: {}, fed: {} });
});

test('a failed session save after earning coins never pays the same session twice', async () => {
  const fake = await bootBackground();
  await start(fake, 1);
  const set = fake.chrome.storage.local.set;
  let failedOnce = false;
  fake.chrome.storage.local.set = async (obj: Record<string, unknown>) => {
    // Let purse save, then fail the session write that marks it done.
    if (!failedOnce && 'session' in obj && (obj.session as { done?: boolean })?.done) {
      failedOnce = true;
      throw new Error('QuotaExceededError');
    }
    return set(obj);
  };
  await fake.advance(MIN);
  assert.equal(failedOnce, true);
  assert.equal((fake.store.purse as any).coins, 41);
  assert.equal(fake.session.done, false, 'session was not marked done yet');

  // Next event runs record() again for the same session.
  await fake.goTo(GITHUB);
  assert.equal(fake.session.done, true);
  assert.equal((fake.store.purse as any).coins, 41, 'still paid once');
});

test('removing an imported pet forgets it from the purse and blocks late shop actions', async () => {
  const { manifestFor } = await loadSource<typeof import('../src/shared/pets.ts')>('src/shared/pets.ts');
  const fake = await bootBackground();
  const dog = manifestFor('My Dog');
  fake.store.petIndex = [dog];
  fake.store[`pet:${dog.id}`] = 'data:image/png;base64,AA';
  assert.deepEqual(await fake.send({ type: 'shop', deed: { do: 'feed', pet: dog.id, food: 'apple' } }), { ok: true });
  assert.ok((fake.store.purse as any).fed[dog.id]);
  const coinsAfterFeed = (fake.store.purse as any).coins;

  assert.deepEqual(await fake.send({ type: 'remove-pet', id: dog.id }), { ok: true });
  assert.equal(fake.store[`pet:${dog.id}`], undefined);
  assert.deepEqual(fake.store.petIndex, []);
  assert.equal((fake.store.purse as any).fed[dog.id], undefined, 'deleted pet id is gone from purse');

  for (const deed of [
    { do: 'feed', pet: dog.id, food: 'apple' },
    { do: 'buy', pet: dog.id, wear: 'cap' },
    { do: 'wear', pet: dog.id, wear: 'cap' },
  ]) {
    const reply = await fake.send({ type: 'shop', deed });
    assert.equal(reply.ok, false, deed.do);
  }
  assert.equal((fake.store.purse as any).coins, coinsAfterFeed);
  assert.equal((fake.store.purse as any).fed[dog.id], undefined);
  assert.equal((fake.store.purse as any).outfits[dog.id], undefined);
});

test('drop-old removes expired purse dates and meals without extra writes', async () => {
  const { dayKey } = await loadSource<typeof import('../src/shared/stats.ts')>('src/shared/stats.ts');
  const fake = await bootBackground();
  const old = fake.now - 20 * 24 * 60 * MIN;
  fake.store.purse = {
    coins: 90,
    owned: ['beanie'],
    outfits: { pip: { head: 'beanie' } },
    today: { day: dayKey(old), coins: 30 },
    last: { session: old, coins: 30 },
    fed: {
      pip: { full: 100, at: fake.now - 25 * 60 * MIN },
      miso: { full: 50, at: fake.now - 10 * MIN },
    },
  };
  await fake.send({ type: 'drop-old' });
  assert.deepEqual(fake.store.purse, {
    coins: 90,
    owned: ['beanie'],
    outfits: { pip: { head: 'beanie' } },
    fed: { miso: { full: 50, at: fake.now - 10 * MIN } },
  });

  const writes = fake.log.writes;
  await fake.send({ type: 'drop-old' });
  assert.equal(fake.log.writes, writes, 'nothing left to drop, nothing written');
});

test('an extension page discards stale concurrent reads and keeps all changed keys', async () => {
  const fake = new FakeBrowser();
  fake.store.purse = { coins: 40, owned: [], outfits: {}, fed: {} };
  let holdFirst: (() => void) | undefined;
  let holds = 0;
  const realGet = fake.chrome.storage.local.get;
  const chrome = {
    ...fake.chrome,
    storage: {
      ...fake.chrome.storage,
      local: {
        ...fake.chrome.storage.local,
        get: async (keys: string | string[] | null) => {
          const result = await realGet(keys);
          // Delay only the first post-init purse read so a newer read finishes before it.
          if (keys === 'purse' && ++holds === 2) {
            await new Promise<void>((resolve) => (holdFirst = resolve));
          }
          return result;
        },
      },
    },
  };
  const g = globalThis as any;
  const saved = { window: g.window, document: g.document, fetch: g.fetch };
  g.fetch = fakeFetch;
  g.window = {
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
  };
  g.document = {
    documentElement: { lang: '', dir: '', dataset: {}, style: { setProperty: () => {} } },
  };
  setBrowserLanguages();
  try {
    const page = await loadAsPage<typeof import('../src/ui/app.ts')>('src/ui/app.ts', chrome);
    const seen: string[][] = [];
    await page.openPage((keys) => void seen.push(keys));
    assert.equal(page.app.purse.coins, 40);

    fake.chrome.storage.onChanged.fire({ petIndex: { oldValue: [], newValue: [] } }, 'local');
    for (let i = 0; i < 10 && !holdFirst; i++) await new Promise((r) => setImmediate(r));
    assert.ok(holdFirst, 'first read is waiting');

    fake.store.purse = { coins: 70, owned: [], outfits: {}, fed: {} };
    fake.chrome.storage.onChanged.fire({ purse: { oldValue: null, newValue: fake.store.purse } }, 'local');
    await fake.settle();
    assert.equal(page.app.purse.coins, 70);

    holdFirst!();
    await fake.settle();
    assert.equal(page.app.purse.coins, 70);
    assert.deepEqual(seen, [['petIndex', 'purse']]);
  } finally {
    g.window = saved.window;
    g.document = saved.document;
    g.fetch = saved.fetch;
  }
});

test('falling back to Pip when a chosen pet is gone still uses its evolved form', async () => {
  const fake = await bootBackground({ url: YOUTUBE });
  fake.store.settings = { ...defaultSettings(), petId: 'deleted-pet' };
  fake.store.growth = { pip: { ms: 120 * MIN, form: 2 } };
  await fake.send({ type: 'test-pop' });
  await fake.settle();
  const drawn = Buffer.from(fake.bubble!.pet!.sheet.url.split(',')[1], 'base64');
  assert.ok(drawn.equals(ownFile('ext://art/evolved/pip-2.png')), 'fallback pet shows its evolved form');
});
