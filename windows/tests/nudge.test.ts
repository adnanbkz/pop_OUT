import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createSession, pauseSession } from '../src/shared/engine.ts';
import { DICT, type Lang } from '../src/shared/i18n.ts';
import { keepNudgeMirror, type NudgeMirror } from '../src/shared/nudge.ts';
import type { Session, Status } from '../src/shared/types.ts';

const t0 = 1_700_000_000_000;
const nudge: NudgeMirror = { text: 'Quick check: is YouTube helping?', offerBreak: true, allowTarget: 'YouTube' };
const at = (status: Status): Session => ({ ...createSession('project', 'Report', 25, t0), status });

test('the nudge copy in the main window stays until the user answers or is back on track', () => {
  assert.equal(keepNudgeMirror(nudge, at('distracted')), nudge);
  assert.equal(keepNudgeMirror(nudge, at('neutral')), nudge, 'Alt-Tab to pop_OUT keeps it there to answer');
  assert.equal(keepNudgeMirror(nudge, at('focus')), null, 'back to work');
  assert.equal(keepNudgeMirror(nudge, pauseSession(at('distracted'), 5, t0)), null, 'on a break');
  assert.equal(keepNudgeMirror(nudge, null), null, 'stopped');
  assert.equal(keepNudgeMirror(nudge, { ...at('focus'), done: true }), null);
  assert.equal(keepNudgeMirror(null, at('distracted')), null);
});

test('the tray answers a nudge in every language', () => {
  for (const lang of Object.keys(DICT) as Lang[]) {
    for (const key of ['takeBack', 'giveMe5', 'itIsWork'] as const) assert.ok(DICT[lang][key].trim(), `${lang}.${key}`);
  }
  // The tray's own words live in Rust, next to its menu.
  const tray = readFileSync(new URL('../src-tauri/src/tray.rs', import.meta.url), 'utf8');
  for (const id of ['dismiss-nudge', 'break5']) assert.ok(tray.includes(`"${id}"`), id);
});

test('screen readers hear the nudge at once, and know the field and the state of the session', () => {
  const read = (name: string) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
  assert.match(read('overlay/overlay.html'), /id="bubble" role="alert"/);
  assert.match(read('ui/app.ts'), /'section\.strip\.warn',\s*\{ role: 'alert'/);
  assert.match(read('ui/app.ts'), /'section\.strip',\s*\{ role: 'status' \}/);
  const home = read('ui/home.ts');
  assert.match(home, /'label\.field\.big\.grow'[\s\S]{0,80}'span\.sr', \{\}, tr\('taskPlaceholder'\)/, 'the task field has a name');
  assert.match(home, /role: 'status'|'aria-live': 'polite'/, 'the state of the session is announced');
});
