import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession, defaultSettings, pauseSession } from '../src/shared/engine.ts';
import { mayShowScheduledMotivation, wantsMotivationTimer } from '../src/shared/motivation.ts';
import type { Session, Status } from '../src/shared/types.ts';

const t0 = 1_700_000_000_000;
const settings = defaultSettings('en');
const withStatus = (status: Status): Session => ({ ...createSession('project', 'Report', 25, t0), status });

test('no session, no motivational bubbles (the timer does not even run)', () => {
  assert.equal(wantsMotivationTimer(settings, null), false);
  assert.equal(mayShowScheduledMotivation(settings, null, false), false);
});

test('the timer runs during a session and stops for breaks, away time, the end and going off track', () => {
  assert.equal(wantsMotivationTimer(settings, withStatus('focus')), true);
  assert.equal(wantsMotivationTimer(settings, withStatus('neutral')), true, 'Alt-Tab does not restart it');
  assert.equal(wantsMotivationTimer(settings, withStatus('distracted')), false);
  assert.equal(wantsMotivationTimer(settings, withStatus('idle')), false);
  assert.equal(wantsMotivationTimer(settings, pauseSession(withStatus('focus'), 5, t0)), false);
  assert.equal(wantsMotivationTimer(settings, { ...withStatus('focus'), done: true }), false);
  assert.equal(wantsMotivationTimer({ ...settings, motivationIntervalMin: 0 }, withStatus('focus')), false);
  assert.equal(wantsMotivationTimer({ ...settings, desktopPetEnabled: false }, withStatus('focus')), false);
});

test('a scheduled bubble shows only while focus time is counted, and never over full screen', () => {
  assert.equal(mayShowScheduledMotivation(settings, withStatus('focus'), false), true);
  assert.equal(mayShowScheduledMotivation(settings, withStatus('focus'), true), false, 'presentation or game');
  assert.equal(mayShowScheduledMotivation(settings, withStatus('neutral'), false), false);
});
