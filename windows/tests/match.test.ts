import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cleanBrowserTitle,
  defaultPresets,
  evaluateActiveWindow,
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
