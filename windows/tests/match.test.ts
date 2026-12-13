import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession, defaultSettings, evaluateTick } from '../src/shared/engine.ts';
import {
  cleanBrowserTitle,
  defaultPresets,
  evaluateActiveWindow,
  forgetLearnedBrowserProfiles,
  friendlyTarget,
  isNeutralWindow,
} from '../src/shared/match.ts';
import type { ActiveWindow } from '../src/shared/types.ts';

function win(overrides: Partial<ActiveWindow>): ActiveWindow {
  return {
    processName: 'Code.exe',
    windowTitle: 'app.ts - pop_OUT - Visual Studio Code',
    exePath: 'C:\\Program Files\\Microsoft VS Code\\Code.exe',
    isSelf: false,
    idleSeconds: 0,
    timestamp: 1000,
    ...overrides,
  };
}

test('matches allowed Windows desktop executables case-insensitively', () => {
  const [project] = defaultPresets('en');
  assert.equal(evaluateActiveWindow(win({ processName: 'CODE.EXE' }), project).verdict, 'focus');
  assert.equal(evaluateActiveWindow(win({ processName: 'WindowsTerminal.exe', windowTitle: 'PowerShell' }), project).verdict, 'focus');
  assert.equal(evaluateActiveWindow(win({ processName: 'Discord.exe', windowTitle: '#general - Discord' }), project).verdict, 'distracted');
});

test('strips Windows Edge zero-width space and recognizes browser tabs cleanly', () => {
  const [project] = defaultPresets('en');
  const ytEdge = win({
    processName: 'msedge.exe',
    windowTitle: '(2) lofi hip hop beats - YouTube - Microsoft\u200b Edge',
  });
  assert.equal(cleanBrowserTitle(ytEdge.windowTitle), 'lofi hip hop beats - YouTube');
  assert.equal(friendlyTarget(ytEdge), 'YouTube');
  assert.equal(evaluateActiveWindow(ytEdge, project).verdict, 'distracted');

  const ghChrome = win({
    processName: 'chrome.exe',
    windowTitle: 'adnanbkz/pop_OUT · GitHub - Google Chrome',
  });
  assert.equal(friendlyTarget(ghChrome), 'GitHub');
  assert.equal(evaluateActiveWindow(ghChrome, project).verdict, 'focus');
});

test('blockedKeywords override allowUnknownBrowsers', () => {
  const [base] = defaultPresets('en');
  const relaxed = { ...base, allowUnknownBrowsers: true };
  const yt = win({ processName: 'chrome.exe', windowTitle: 'Funny cats - YouTube - Google Chrome' });
  const randomDocs = win({ processName: 'chrome.exe', windowTitle: 'Random Tech Blog - Google Chrome' });
  assert.equal(evaluateActiveWindow(yt, relaxed).verdict, 'distracted');
  assert.equal(evaluateActiveWindow(randomDocs, relaxed).verdict, 'focus');
});

test('treats Windows shell, pop_OUT itself, and New Tab as neutral', () => {
  assert.equal(isNeutralWindow(win({ isSelf: true })), true);
  assert.equal(isNeutralWindow(win({ processName: 'explorer.exe', windowTitle: 'Task Switching' })), true);
  assert.equal(isNeutralWindow(win({ processName: 'SearchHost.exe', windowTitle: 'Search' })), true);
  assert.equal(isNeutralWindow(win({ processName: 'msedge.exe', windowTitle: 'Nueva pestaña - Microsoft\u200b Edge' })), true);
  assert.equal(isNeutralWindow(win({ processName: 'chrome.exe', windowTitle: '新标签页 - Google Chrome' })), true);
  assert.equal(isNeutralWindow(win({ processName: 'chrome.exe', windowTitle: 'علامة تبويب جديدة - Google Chrome' })), true);
});

test('tempAllowed lets user allow an app for the current session', () => {
  const [project] = defaultPresets('en');
  const spotify = win({ processName: 'Spotify.exe', windowTitle: 'Focus Playlist - Spotify' });
  assert.equal(evaluateActiveWindow(spotify, project, []).verdict, 'distracted');
  assert.equal(evaluateActiveWindow(spotify, project, ['Spotify']).verdict, 'focus');
});

// --- Blocked keywords must only hit the blocked site or app itself (WIN-01) ---

test('blocked keywords never hit allowed desktop app titles', () => {
  const [project] = defaultPresets('en');
  for (const title of [
    'youtube_api.py - yt-tool - Visual Studio Code',
    'discord_bot.ts - bots - Visual Studio Code',
    'reddit-clone - server.ts - Visual Studio Code',
    'steam_reviews.ipynb - Visual Studio Code',
  ]) {
    const res = evaluateActiveWindow(win({ processName: 'Code.exe', windowTitle: title }), project);
    assert.equal(res.verdict, 'focus', title);
    assert.equal(res.explicitlyBlocked, false, title);
  }
  // An unlisted app whose title mentions a blocked site is off track, but not "blocked".
  const excel = evaluateActiveWindow(win({ processName: 'EXCEL.EXE', windowTitle: 'youtube ad budget.xlsx - Excel' }), project);
  assert.equal(excel.explicitlyBlocked, false);
});

test('a GitHub page about YouTube is GitHub, not YouTube', () => {
  const [project] = defaultPresets('en');
  const gh = win({
    processName: 'chrome.exe',
    windowTitle: 'ytdl-org/youtube-dl: Command-line program to download videos from YouTube.com - GitHub - Google Chrome',
  });
  assert.equal(friendlyTarget(gh), 'GitHub');
  const res = evaluateActiveWindow(gh, project);
  assert.equal(res.verdict, 'focus');
  assert.equal(res.explicitlyBlocked, false);
  const blog = win({ processName: 'chrome.exe', windowTitle: 'youtube-dl tutorial - Some Dev Blog - Google Chrome' });
  assert.equal(evaluateActiveWindow(blog, project).explicitlyBlocked, false);
});

test('real distractions are still blocked', () => {
  const presets = defaultPresets('en');
  const [project] = presets;
  const writing = presets.find((p) => p.id === 'writing')!;
  const blocked = (w: ActiveWindow, p = project) => {
    const res = evaluateActiveWindow(w, p);
    return res.verdict === 'distracted' && res.explicitlyBlocked;
  };
  assert.ok(blocked(win({ processName: 'chrome.exe', windowTitle: 'Funny cats - YouTube - Google Chrome' })));
  assert.ok(blocked(win({ processName: 'chrome.exe', windowTitle: '(3) YouTube - Google Chrome' })));
  assert.ok(blocked(win({ processName: 'chrome.exe', windowTitle: 'www.youtube.com/watch?v=abc - Google Chrome' })));
  assert.ok(blocked(win({ processName: 'firefox.exe', windowTitle: 'What is your hot take? : r/AskReddit — Mozilla Firefox' })));
  assert.ok(blocked(win({ processName: 'firefox.exe', windowTitle: 'Reddit - Dive into anything — Mozilla Firefox' })));
  assert.ok(blocked(win({ processName: 'msedge.exe', windowTitle: 'Name (@name) • Instagram photos and videos - Microsoft\u200b Edge' })));
  assert.ok(blocked(win({ processName: 'chrome.exe', windowTitle: 'Netflix - Google Chrome' })));
  assert.ok(blocked(win({ processName: 'chrome.exe', windowTitle: 'Home / X - Google Chrome' }), writing));
  assert.ok(blocked(win({ processName: 'Discord.exe', windowTitle: '#general - Discord' })));
  assert.ok(blocked(win({ processName: 'steam.exe', windowTitle: 'Steam' })));
  // Steam's window belongs to steamwebhelper.exe: same app, so "steam.exe" still covers it.
  assert.ok(blocked(win({ processName: 'steamwebhelper.exe', windowTitle: 'Steam' })));
  // A custom blocked site by name or address, matched on the site part of the title.
  const custom = { ...project, blockedKeywords: ['marca.com', 'hacker news'] };
  assert.ok(blocked(win({ processName: 'chrome.exe', windowTitle: 'Última hora del Madrid | MARCA - Google Chrome' }), custom));
  assert.ok(blocked(win({ processName: 'chrome.exe', windowTitle: 'Hacker News - Google Chrome' }), custom));
  assert.ok(!blocked(win({ processName: 'chrome.exe', windowTitle: 'marca-parser - GitHub - Google Chrome' }), custom));
});

test('an app the user allowed wins over the blocked list', () => {
  const [project] = defaultPresets('en');
  const withDiscord = { ...project, apps: [...project.apps, 'discord.exe'] };
  const res = evaluateActiveWindow(win({ processName: 'Discord.exe', windowTitle: '#standup - Discord' }), withDiscord);
  assert.equal(res.verdict, 'focus');
  // Process names match exactly: "code.exe" does not allow a Discord channel named #code-review.
  const review = evaluateActiveWindow(win({ processName: 'Discord.exe', windowTitle: '#code-review - Discord' }), project);
  assert.equal(review.verdict, 'distracted');
});

test('the Instant Shield never intercepts a work app whose title mentions a blocked site', () => {
  const settings = defaultSettings('en');
  assert.equal(settings.blockMode, 'shield');
  const session = createSession('project', 'Ship it', 25, 1000);
  const out = evaluateTick(
    session,
    settings,
    win({ processName: 'Code.exe', windowTitle: 'youtube_api.py - yt-tool - Visual Studio Code', timestamp: 2000 }),
    2000,
  );
  assert.equal(out.session.status, 'focus');
  assert.equal(out.shieldIntercept, null);
});

// --- Microsoft Edge profiles (WIN-06) ---

test('Edge profile names are not mistaken for sites', () => {
  forgetLearnedBrowserProfiles();
  const edge = (title: string) => win({ processName: 'msedge.exe', windowTitle: title });
  assert.equal(friendlyTarget(edge('Pricing plans - Acme Corp - Personal - Microsoft\u200b Edge')), 'Acme Corp');
  assert.equal(friendlyTarget(edge('Some random blog post - Work - Microsoft Edge')), 'Some random blog post');
  assert.equal(friendlyTarget(edge('Cool article and 3 more pages - Profile 1 - Microsoft\u200b Edge')), 'Cool article');
  assert.equal(friendlyTarget(edge('Cool article y 2 páginas más - Perfil 2 - Microsoft\u200b Edge')), 'Cool article');
  assert.equal(friendlyTarget(edge('Funny cats - YouTube - Personal - Microsoft\u200b Edge')), 'YouTube');
  assert.equal(isNeutralWindow(edge('New tab - Work - Microsoft\u200b Edge')), true);
});

test('custom Edge profile names are learned from a New Tab page', () => {
  forgetLearnedBrowserProfiles();
  const edge = (title: string) => win({ processName: 'msedge.exe', windowTitle: title });
  assert.equal(isNeutralWindow(edge('New tab - Adnan - Microsoft\u200b Edge')), true);
  assert.equal(friendlyTarget(edge('Pricing plans - Acme Corp - Adnan - Microsoft\u200b Edge')), 'Acme Corp');
  forgetLearnedBrowserProfiles();
});

test('a site page titled "Settings - YouTube" does not teach "YouTube" as an Edge profile', () => {
  forgetLearnedBrowserProfiles();
  const [project] = defaultPresets('en');
  const edge = (title: string) => win({ processName: 'msedge.exe', windowTitle: `${title} - Microsoft​ Edge` });
  const check = (title: string) => evaluateActiveWindow(edge(title), project);

  // A site's own settings page is that site.
  assert.equal(check('Settings - YouTube').verdict, 'distracted');
  assert.equal(check('Extensions - Reddit').verdict, 'distracted');
  check('Settings - Twitch');
  check('Settings - GitHub');

  // Afterwards the sites keep their names: blocked ones stay blocked, allowed ones allowed.
  const lofi = check('lofi - YouTube');
  assert.equal(lofi.verdict, 'distracted');
  assert.equal(lofi.explicitlyBlocked, true);
  assert.equal(lofi.statsKey, 'YouTube');
  assert.equal(check('Ninja - Twitch').explicitlyBlocked, true);
  assert.equal(check('Some post : r/rust - Reddit').explicitlyBlocked, true);
  assert.equal(check('adnanbkz/pop_OUT: focus app - GitHub').verdict, 'focus');

  // And the Instant Shield still tucks Twitch away.
  const session = createSession('project', 'Ship it', 25, 1000, project);
  const out = evaluateTick(session, defaultSettings('en'), { ...edge('Ninja - Twitch'), timestamp: 2000 }, 2000);
  assert.notEqual(out.shieldIntercept, null);
  forgetLearnedBrowserProfiles();
});

// Only Edge's own New Tab page teaches a profile name, so whatever it names is trusted, even a
// name that is also a site's (review 2). Each case was learned and blocked correctly before
// a3d54c4, and read as the site itself after it.
test('a profile named like a well-known site is still learned: profile "Claude" (French, Project)', () => {
  forgetLearnedBrowserProfiles();
  const [project] = defaultPresets('fr');
  const edge = (title: string) => win({ processName: 'msedge.exe', windowTitle: `${title} - Microsoft\u200b Edge` });
  const check = (title: string) => evaluateActiveWindow(edge(title), project);

  assert.equal(check('Nouvel onglet - Claude').verdict, 'neutral');
  const lofi = check('lofi - YouTube - Claude');
  assert.equal(lofi.verdict, 'distracted');
  assert.equal(lofi.explicitlyBlocked, true);
  assert.equal(lofi.statsKey, 'YouTube');
  // Claude itself (allowed in Project) still counts in that profile.
  assert.equal(check('Nouvelle discussion - Claude - Claude').verdict, 'focus');
  forgetLearnedBrowserProfiles();
});

test('a work profile named after a company on the allowed list is still learned', () => {
  forgetLearnedBrowserProfiles();
  const [project] = defaultPresets('en');
  const preset = { ...project, browserKeywords: [...project.browserKeywords, 'contoso'] };
  const edge = (title: string) => win({ processName: 'msedge.exe', windowTitle: `${title} - Microsoft\u200b Edge` });
  const check = (title: string) => evaluateActiveWindow(edge(title), preset);

  assert.equal(check('New tab - Contoso').verdict, 'neutral');
  const lofi = check('lofi - YouTube - Contoso');
  assert.equal(lofi.verdict, 'distracted');
  assert.equal(lofi.explicitlyBlocked, true);
  assert.equal(check('Some post : r/rust - Reddit - Contoso').explicitlyBlocked, true);
  assert.equal(check('Team calendar - Contoso Portal - Contoso').verdict, 'focus');
  forgetLearnedBrowserProfiles();
});

test('a profile name that looks like an address is still learned: profile "j.doe"', () => {
  forgetLearnedBrowserProfiles();
  const [project] = defaultPresets('en');
  const edge = (title: string) => win({ processName: 'msedge.exe', windowTitle: `${title} - Microsoft\u200b Edge` });
  const check = (title: string) => evaluateActiveWindow(edge(title), project);

  assert.equal(check('New tab - j.doe').verdict, 'neutral');
  const lofi = check('lofi - YouTube - j.doe');
  assert.equal(lofi.verdict, 'distracted');
  assert.equal(lofi.explicitlyBlocked, true);
  assert.equal(lofi.statsKey, 'YouTube');
  assert.equal(check('Ninja - Twitch - j.doe').explicitlyBlocked, true);

  // So the Instant Shield tucks YouTube away in that profile too.
  const session = createSession('project', 'Ship it', 25, 1000, project);
  const out = evaluateTick(session, defaultSettings('en'), { ...edge('lofi - YouTube - j.doe'), timestamp: 2000 }, 2000);
  assert.notEqual(out.shieldIntercept, null);
  forgetLearnedBrowserProfiles();
});

// Sites title a page "New tab" now and then: a YouTube search for "new tab" is "new tab - YouTube".
// In an Edge window with no profile name, that taught "youtube" as a profile, and every later
// YouTube page lost its site (final review, WIN-06): no block, no Instant Shield. Then YouTube
// searches for an allowed word ("rust - YouTube") counted as focus, and a three-part video title
// lost "YouTube" (final review round 1). A blocked or distraction site is never a profile now.
test('a site page titled "New tab - YouTube" does not unblock YouTube in Edge', () => {
  for (const [lang, title] of [['en', 'new tab - YouTube'], ['fr', 'Nouvel onglet - YouTube']] as const) {
    forgetLearnedBrowserProfiles();
    const [project] = defaultPresets(lang);
    const edge = (t: string) => win({ processName: 'msedge.exe', windowTitle: `${t} - Microsoft\u200b Edge` });
    const check = (t: string) => evaluateActiveWindow(edge(t), project);

    // That page is YouTube's own (a search), not Edge's New Tab page in a profile called "YouTube".
    assert.equal(check(title).explicitlyBlocked, true, lang);
    // Afterwards YouTube keeps its name everywhere: still blocked, and the Shield still tucks it away.
    for (const page of [
      'lofi - YouTube',
      'rust - YouTube',
      'claude - YouTube',
      'chatgpt - YouTube',
      'GitHub - YouTube',
      'Rick Astley - Never Gonna Give You Up - YouTube',
      'lofi - YouTube and 2 more pages',
    ]) {
      const res = check(page);
      assert.equal(res.verdict, 'distracted', `${lang}: ${page}`);
      assert.equal(res.explicitlyBlocked, true, `${lang}: ${page}`);
      assert.equal(res.statsKey, 'YouTube', `${lang}: ${page}`);
      const session = createSession('project', 'Ship it', 25, 1000, project);
      const out = evaluateTick(session, defaultSettings(lang), { ...edge(page), timestamp: 2000 }, 2000);
      assert.notEqual(out.shieldIntercept, null, `${lang}: ${page}`);
    }
    assert.equal(friendlyTarget(edge('lofi - YouTube')), 'YouTube', 'the nudge names the site, not the video');
  }
  forgetLearnedBrowserProfiles();
});

test('a name on the Blocked list is never taken for an Edge profile', () => {
  forgetLearnedBrowserProfiles();
  const [project] = defaultPresets('es');
  const preset = { ...project, blockedKeywords: [...project.blockedKeywords, 'marca.com'] };
  const edge = (t: string) => win({ processName: 'msedge.exe', windowTitle: `${t} - Microsoft\u200b Edge` });
  const check = (t: string) => evaluateActiveWindow(edge(t), preset);
  assert.equal(check('Nueva pestaña - MARCA').explicitlyBlocked, true);
  assert.equal(check('Fichajes - Fútbol - MARCA').explicitlyBlocked, true);
  assert.equal(check('Fichajes - MARCA').explicitlyBlocked, true);
  forgetLearnedBrowserProfiles();
});

// A profile named after an allowed site ("Claude", "GitHub", "Notion") must not swallow pages whose own
// title is just a site's name: "YouTube - Claude" is YouTube's home page in the "Claude" profile
// (final review round 2, WIN-06). It was read as Claude: focus time, no nudge, no Shield.
test('a site whose page title is only its name stays blocked in a profile named after a site', () => {
  for (const lang of ['en', 'fr'] as const) {
    const [project, work] = defaultPresets(lang);
    const newTab = lang === 'fr' ? 'Nouvel onglet' : 'New tab';
    const edge = (t: string) => win({ processName: 'msedge.exe', windowTitle: `${t} - Microsoft​ Edge` });
    const cases: [typeof project, string, string, string][] = [
      [project, 'Claude', 'YouTube', 'YouTube'],
      [project, 'Claude', '(3) YouTube', 'YouTube'],
      [project, 'GitHub', 'Netflix', 'Netflix'],
      [project, 'Claude', 'Twitch and 2 more pages', 'Twitch'],
      [work, 'Notion', 'YouTube', 'YouTube'],
    ];
    for (const [preset, profile, page, site] of cases) {
      forgetLearnedBrowserProfiles();
      const label = `${lang} ${preset.id}: ${page} - ${profile}`;
      assert.equal(evaluateActiveWindow(edge(`${newTab} - ${profile}`), preset).verdict, 'neutral', label);
      const res = evaluateActiveWindow(edge(`${page} - ${profile}`), preset);
      assert.equal(res.verdict, 'distracted', label);
      assert.equal(res.explicitlyBlocked, true, label);
      assert.equal(res.statsKey, site, label);
      assert.equal(friendlyTarget(edge(`${page} - ${profile}`)), site, label);
      const session = createSession(preset.id, 'Ship it', 25, 1000, preset);
      const out = evaluateTick(session, defaultSettings(lang), { ...edge(`${page} - ${profile}`), timestamp: 2000 }, 2000);
      assert.notEqual(out.shieldIntercept, null, label);
      // The profile's own site still counts as itself.
      assert.equal(evaluateActiveWindow(edge(`New chat - ${profile} - ${profile}`), preset).verdict, 'focus', label);
    }
  }
  forgetLearnedBrowserProfiles();
});

// After "new tab - YouTube" taught "youtube", only a page part that names a site on its own is taken
// for a page: a long video title is not a site, so it keeps YouTube's name.
test('a long video title after a "new tab - YouTube" page is still YouTube', () => {
  forgetLearnedBrowserProfiles();
  const [project] = defaultPresets('en');
  const edge = (t: string) => win({ processName: 'msedge.exe', windowTitle: `${t} - Microsoft​ Edge` });
  assert.equal(evaluateActiveWindow(edge('new tab - YouTube'), project).explicitlyBlocked, true);
  const long = 'Ten hours of relaxing rain sounds for deep sleep and study';
  const res = evaluateActiveWindow(edge(`${long} - YouTube`), project);
  assert.equal(res.explicitlyBlocked, true);
  assert.equal(res.statsKey, 'YouTube');
  forgetLearnedBrowserProfiles();
});

test('an allowed site with a page titled "New tab" keeps counting as that site', () => {
  forgetLearnedBrowserProfiles();
  const [project] = defaultPresets('en');
  const preset = { ...project, browserKeywords: [...project.browserKeywords, 'contoso'] };
  const edge = (t: string) => win({ processName: 'msedge.exe', windowTitle: `${t} - Microsoft\u200b Edge` });
  assert.equal(evaluateActiveWindow(edge('New tab - Contoso'), preset).verdict, 'neutral');
  assert.equal(evaluateActiveWindow(edge('Team calendar - Contoso'), preset).verdict, 'focus');
  forgetLearnedBrowserProfiles();
});

test('a name longer than a profile name is never learned from a New Tab page', () => {
  forgetLearnedBrowserProfiles();
  const [project] = defaultPresets('en');
  const edge = (title: string) => win({ processName: 'msedge.exe', windowTitle: `${title} - Microsoft\u200b Edge` });
  const long = 'A very long page heading that no profile would ever have';
  isNeutralWindow(edge(`New tab - ${long}`));
  assert.equal(cleanBrowserTitle(`Intro - ${long} - Microsoft\u200b Edge`), `Intro - ${long}`);
  assert.equal(evaluateActiveWindow(edge('lofi - YouTube'), project).explicitlyBlocked, true);
  forgetLearnedBrowserProfiles();
});

test("Edge's own settings page with a custom profile is neutral but teaches nothing", () => {
  forgetLearnedBrowserProfiles();
  const edge = (title: string) => win({ processName: 'msedge.exe', windowTitle: `${title} - Microsoft​ Edge` });
  assert.equal(isNeutralWindow(edge('Settings - Adnan')), true);
  // "Adnan" was not learned: it is still read as the page's last part.
  assert.equal(friendlyTarget(edge('Pricing plans - Adnan')), 'Adnan');
  assert.equal(isNeutralWindow(edge('New tab - Adnan')), true);
  assert.equal(friendlyTarget(edge('Pricing plans - Acme Corp - Adnan')), 'Acme Corp');
  forgetLearnedBrowserProfiles();
});

test('stray names cannot crowd out a profile that is still in use', () => {
  forgetLearnedBrowserProfiles();
  const edge = (title: string) => win({ processName: 'msedge.exe', windowTitle: `${title} - Microsoft​ Edge` });
  isNeutralWindow(edge('New tab - Adnan'));
  for (let i = 1; i <= 7; i++) isNeutralWindow(edge(`New tab - Stray ${i}`));
  // Seen again (every new tab in that profile): it moves to the back of the line.
  isNeutralWindow(edge('New tab - Adnan'));
  isNeutralWindow(edge('New tab - Stray 8'));
  isNeutralWindow(edge('New tab - Stray 9'));
  assert.equal(friendlyTarget(edge('Pricing plans - Acme Corp - Adnan')), 'Acme Corp');
  // The oldest stray name made room.
  assert.equal(friendlyTarget(edge('Pricing plans - Acme Corp - Stray 1')), 'Stray 1');
  forgetLearnedBrowserProfiles();
});

test('allowing one unknown Edge tab does not allow the whole profile', () => {
  forgetLearnedBrowserProfiles();
  const [project] = defaultPresets('en');
  const pricing = win({ processName: 'msedge.exe', windowTitle: 'Pricing plans - Acme Corp - Personal - Microsoft\u200b Edge' });
  const shop = win({ processName: 'msedge.exe', windowTitle: 'Deals of the day - ShopMart - Personal - Microsoft\u200b Edge' });
  const allowed = [friendlyTarget(pricing)];
  assert.equal(evaluateActiveWindow(pricing, project, allowed).verdict, 'focus');
  assert.equal(evaluateActiveWindow(shop, project, allowed).verdict, 'distracted');
  // Old sessions may still hold "Personal" from before the fix: it must not allow every tab.
  assert.equal(evaluateActiveWindow(shop, project, ['Personal']).verdict, 'distracted');
});

// --- Common work windows in the default presets (WIN-07) ---

test('Stack Overflow counts as the allowed "stackoverflow" keyword', () => {
  const [project] = defaultPresets('en');
  const so = win({
    processName: 'chrome.exe',
    windowTitle: 'python - How do I merge two dictionaries in a single expression? - Stack Overflow - Google Chrome',
  });
  assert.equal(friendlyTarget(so), 'Stack Overflow');
  assert.equal(evaluateActiveWindow(so, project).verdict, 'focus');
});

test('File Explorer folders and Windows Settings are neutral', () => {
  assert.equal(isNeutralWindow(win({ processName: 'explorer.exe', windowTitle: 'Downloads' })), true);
  assert.equal(isNeutralWindow(win({ processName: 'explorer.exe', windowTitle: 'Documentos' })), true);
  assert.equal(isNeutralWindow(win({ processName: 'SystemSettings.exe', windowTitle: 'Settings' })), true);
  assert.equal(isNeutralWindow(win({ processName: 'ApplicationFrameHost.exe', windowTitle: 'Paramètres' })), true);
  const [project] = defaultPresets('en');
  assert.equal(evaluateActiveWindow(win({ processName: 'explorer.exe', windowTitle: 'Downloads' }), project).verdict, 'neutral');
});

test('allowed site keywords match whole words, in any language', () => {
  const [project] = defaultPresets('en');
  const rustBook = win({ processName: 'chrome.exe', windowTitle: 'The Rust Programming Language - Google Chrome' });
  const trust = win({ processName: 'chrome.exe', windowTitle: 'Trust and safety news - Google Chrome' });
  assert.equal(evaluateActiveWindow(rustBook, project).verdict, 'focus');
  assert.equal(evaluateActiveWindow(trust, project).verdict, 'distracted');
  const zh = { ...project, browserKeywords: ['知乎'] };
  assert.equal(evaluateActiveWindow(win({ processName: 'chrome.exe', windowTitle: '如何学习编程 - 知乎 - Google Chrome' }), zh).verdict, 'focus');
});

/** What Edge adds to a window's title when it has more tabs ("Page and 2 more pages"), per language. */
const MORE_PAGES_TEXT = {
  en: ' and 2 more pages',
  fr: ' et 2 autres pages',
  es: ' y 2 páginas más',
  zh: ' 和另外 2 个页面',
  ar: ' و 2 صفحات أخرى',
} as const;

// Profile names are learned from Edge's New Tab page, so right after pop_OUT starts none is known
// (final review round 1): "lofi beats - YouTube - Adnan" was read as a site called "Adnan": no
// block, no Instant Shield. A blocked or distraction site right before a last part that could be a
// profile name is enough to know the last part is the profile.
test('a custom Edge profile keeps blocked sites blocked before any New Tab page was seen', () => {
  const more = MORE_PAGES_TEXT;
  for (const lang of ['en', 'fr', 'es', 'zh', 'ar'] as const) {
    const [project] = defaultPresets(lang);
    const edge = (t: string) => win({ processName: 'msedge.exe', windowTitle: `${t} - Microsoft\u200b Edge` });
    const blocked: Array<[string, string]> = [
      ['lofi beats - YouTube - Adnan', 'YouTube'],
      ['(2) lofi beats - YouTube - Adnan', 'YouTube'],
      [`lofi beats - YouTube${more[lang]} - Adnan`, 'YouTube'],
      ['Rick Astley - Never Gonna Give You Up - YouTube - Adnan', 'YouTube'],
      ['Ninja - Twitch - Adnan', 'Twitch'],
      ['Settings - Twitch - Adnan', 'Twitch'],
      ['Why is my build slow? - r/rust - Adnan', 'Reddit'],
      ['Home - Netflix - j.doe', 'Netflix'],
    ];
    for (const [title, site] of blocked) {
      forgetLearnedBrowserProfiles();
      const label = `${lang}: ${title}`;
      const res = evaluateActiveWindow(edge(title), project);
      assert.equal(res.verdict, 'distracted', label);
      assert.equal(res.explicitlyBlocked, true, label);
      assert.equal(res.statsKey, site, label);
      const session = createSession('project', 'Ship it', 25, 1000, project);
      const out = evaluateTick(session, defaultSettings(lang), { ...edge(title), timestamp: 2000 }, 2000);
      assert.notEqual(out.shieldIntercept, null, label);
    }
    forgetLearnedBrowserProfiles();
    // Work pages in such a profile still count as work.
    assert.equal(evaluateActiveWindow(edge('New chat - Claude - Adnan'), project).verdict, 'focus', lang);
    assert.equal(evaluateActiveWindow(edge('Pull request #12 - GitHub - Claude'), project).verdict, 'focus', lang);
    // Two parts stay as they are: Wikipedia's article about YouTube is Wikipedia, not YouTube.
    const wiki = evaluateActiveWindow(edge('YouTube - Wikipedia'), project);
    assert.equal(wiki.statsKey, 'Wikipedia', lang);
    assert.equal(wiki.explicitlyBlocked, false, lang);
  }
  forgetLearnedBrowserProfiles();
});

// With a single profile, which is most people's, Edge adds no profile name at all (round 2,
// L1-3). "Video script - YouTube - Google Docs" is a document called "Video script - YouTube": it
// was read as YouTube, blocked, and the Instant Shield minimized the user's own work. A last part
// that names a site (a well-known one, in any of our languages, a search engine, or one on the
// preset's lists) is never taken for an unlearned profile.
test('a work document that mentions YouTube is not taken for YouTube in a single-profile Edge', () => {
  const edge = (t: string) => win({ processName: 'msedge.exe', windowTitle: `${t} - Microsoft\u200b Edge` });
  const intercepted = (preset: ReturnType<typeof defaultPresets>[number], lang: 'en' | 'es' | 'fr' | 'zh' | 'ar', t: string) => {
    const session = createSession(preset.id, 'Plan the channel', 25, 1000, preset);
    return evaluateTick(session, defaultSettings(lang), { ...edge(t), timestamp: 2000 }, 2000).shieldIntercept !== null;
  };
  for (const lang of ['en', 'es', 'fr', 'zh', 'ar'] as const) {
    const presets = defaultPresets(lang);
    const byId = (id: string) => presets.find((p) => p.id === id)!;
    // Allowed work sites stay work.
    const focus: Array<[string, string]> = [
      ['writing', 'Video script - YouTube - Google Docs'],
      ['study', 'Video script - YouTube - Google Docs'],
      ['writing', 'Channel plan - YouTube - Notion'],
      ['work', 'Content calendar - YouTube - Google Sheets'],
      ['work', 'Sponsorship deck - Twitch - Notion'],
      ['writing', 'Guion del vídeo - YouTube - Documentos de Google'],
      ['writing', '视频脚本 - YouTube - Google 文档'],
      ['writing', 'نص الفيديو - YouTube - مستندات Google'],
      // A default profile name still goes: the page before it is the same document.
      ['writing', 'Video script - YouTube - Google Docs - Personal'],
    ];
    // A window with several tabs adds Edge's "and 2 more pages" to the last part (round 3): the
    // same document must stay a document.
    const withTabs = (title: string) => [title, `${title}${MORE_PAGES_TEXT[lang]}`];
    for (const [id, single] of focus) {
      for (const title of withTabs(single)) {
        forgetLearnedBrowserProfiles();
        const label = `${lang} ${id}: ${title}`;
        const res = evaluateActiveWindow(edge(title), byId(id));
        assert.equal(res.verdict, 'focus', label);
        assert.equal(res.explicitlyBlocked, false, label);
        assert.equal(intercepted(byId(id), lang, title), false, label);
      }
    }
    // In every preset, a document or a search is never taken for the blocked site it mentions.
    for (const preset of presets) {
      for (const title of [
        'Content calendar - YouTube - Google Sheets',
        'Sponsorship deck - Twitch - Google Slides',
        'Signup form - Netflix - Google Forms',
        'Hoja de ideas - YouTube - Hojas de cálculo de Google',
        'lofi - YouTube - Google Search',
        'lofi - YouTube - Buscar con Google',
        'lofi - YouTube - Recherche Google',
        'lofi - YouTube - Search',
        'Video script - YouTube - Claude',
        'Video script - YouTube - Google Docs',
        'Channel plan - YouTube - Notion',
      ].flatMap(withTabs)) {
        forgetLearnedBrowserProfiles();
        const label = `${lang} ${preset.id}: ${title}`;
        assert.equal(evaluateActiveWindow(edge(title), preset).explicitlyBlocked, false, label);
        assert.equal(intercepted(preset, lang, title), false, label);
      }
    }
  }
  forgetLearnedBrowserProfiles();
});

// The price of the test above: a profile named after a site ("Claude", "GitHub") can't be told from
// that site's own page until Edge's New Tab page has been in front once, the same as "YouTube -
// Claude" (see the README). After that, the profile is learned and YouTube is blocked again.
test('a profile named after a site is recognized once its New Tab page has been seen', () => {
  forgetLearnedBrowserProfiles();
  const [project] = defaultPresets('en');
  const edge = (t: string) => win({ processName: 'msedge.exe', windowTitle: `${t} - Microsoft\u200b Edge` });
  assert.equal(evaluateActiveWindow(edge('lofi beats - YouTube - Claude'), project).statsKey, '');
  assert.equal(evaluateActiveWindow(edge('New tab - Claude'), project).verdict, 'neutral');
  for (const title of ['lofi beats - YouTube - Claude', '(2) lofi beats - YouTube - Claude']) {
    const res = evaluateActiveWindow(edge(title), project);
    assert.equal(res.explicitlyBlocked, true, title);
    assert.equal(res.statsKey, 'YouTube', title);
  }
  forgetLearnedBrowserProfiles();
  assert.equal(evaluateActiveWindow(edge('New tab - GitHub'), project).verdict, 'neutral');
  const rick = evaluateActiveWindow(edge('Rick Astley - Never Gonna Give You Up - YouTube - GitHub'), project);
  assert.equal(rick.explicitlyBlocked, true);
  assert.equal(rick.statsKey, 'YouTube');
  forgetLearnedBrowserProfiles();
});

// Edge puts "and 2 more pages" before the profile name, never after it. So in a window with several
// tabs, the part after it is the profile, even one named after a site, and no New Tab page is needed.
test('in an Edge window with several tabs, the name after "and N more pages" is the profile', () => {
  const edge = (t: string) => win({ processName: 'msedge.exe', windowTitle: `${t} - Microsoft\u200b Edge` });
  for (const lang of ['en', 'es', 'fr', 'zh', 'ar'] as const) {
    const [project] = defaultPresets(lang);
    for (const profile of ['Claude', 'GitHub', 'Notion', 'Adnan']) {
      forgetLearnedBrowserProfiles();
      const label = `${lang}: ${profile}`;
      const res = evaluateActiveWindow(edge(`lofi beats - YouTube${MORE_PAGES_TEXT[lang]} - ${profile}`), project);
      assert.equal(res.explicitlyBlocked, true, label);
      assert.equal(res.statsKey, 'YouTube', label);
      // The name is learned, so the same profile's single-tab windows are read right too.
      const single = evaluateActiveWindow(edge(`lofi beats - YouTube - ${profile}`), project);
      assert.equal(single.explicitlyBlocked, true, label);
      assert.equal(single.statsKey, 'YouTube', label);
      // Work in that profile stays work.
      const pr = evaluateActiveWindow(edge(`Pull request #12 - GitHub${MORE_PAGES_TEXT[lang]} - ${profile}`), project);
      assert.equal(pr.verdict, 'focus', label);
    }
    // A blocked site's name after it is still never a profile.
    forgetLearnedBrowserProfiles();
    const yt = evaluateActiveWindow(edge(`lofi${MORE_PAGES_TEXT[lang]} - YouTube`), project);
    assert.equal(yt.explicitlyBlocked, true, lang);
  }
  forgetLearnedBrowserProfiles();
});
