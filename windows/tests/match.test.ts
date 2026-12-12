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
