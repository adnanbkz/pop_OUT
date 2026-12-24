// Regression for Codex's finding X-001: pressing Stop while a nudge is still
// drawing the pet must not bring the old session back.
//
// These run the real background script against a fake browser (tests/helpers/fake-browser.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootBackground } from './helpers/fake-browser.ts';

test('Stop during a pending nudge wins', async () => {
  const fake = await bootBackground({ url: 'https://www.youtube.com/watch?v=1' });
  fake.blockInjection = true;

  await fake.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
  assert.equal(fake.session.status, 'distracted');

  fake.now = fake.alarm('nudge')!;
  void fake.ringDue();
  await fake.injectionStarted; // the pet is being drawn…
  const stopped = fake.send({ type: 'stop' }); // …and the user presses Stop
  fake.release();
  await stopped;
  await fake.settle();

  assert.equal(fake.session, undefined, 'session must stay deleted');
  assert.equal(fake.badge, '', 'badge must be cleared');
  assert.equal(fake.alarms.size, 0, 'no alarm left behind');
  assert.equal(fake.onPage.size, 0, 'the bubble that was being drawn leaves too');
});

// Regression for Codex's review of PR #3: a slow test pop-up held the queue, so a
// tab switch was only read after the user had already come back.
test('a slow pop-up does not delay tracking tab switches', async () => {
  const fake = await bootBackground();
  fake.blockInjection = true;
  await fake.send({ type: 'start', presetId: 'project', task: 'Essay', goalMin: 25 });
  assert.equal(fake.session.status, 'focus');

  const preview = fake.send({ type: 'test-pop' });
  await fake.injectionStarted; // the pet is still being drawn…
  await fake.goTo('https://www.youtube.com/'); // …and the user drifts

  assert.equal(fake.session.status, 'distracted', 'the switch is seen while the pop-up is still drawing');
  assert.equal(fake.session.distractions['youtube.com'], 1);
  fake.release();
  await preview;
});
