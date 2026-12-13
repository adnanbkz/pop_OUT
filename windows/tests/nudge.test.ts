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
  const langs = Object.keys(DICT) as Lang[];
  for (const lang of langs) {
    for (const key of ['trayDismissNudge', 'trayBreak5', 'closeWindow'] as const) {
      assert.ok(DICT[lang][key].trim(), `${lang}.${key}`);
    }
  }
  assert.notEqual(DICT.fr.trayBreak5, DICT.en.trayBreak5);
});

test('screen readers get a live status, a labelled task field and the nudge as an alert', () => {
  const html = readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="runStatusBadge" role="status" aria-live="polite"/);
  assert.match(html, /id="focusHeading"/);
  assert.match(html, /id="taskInput"\s+aria-labelledby="focusHeading"/);
  assert.match(html, /id="nudgeBanner" role="alert"/);
});
