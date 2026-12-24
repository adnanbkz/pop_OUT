import test from 'node:test';
import assert from 'node:assert/strict';
import { reasonToSpeak } from '../src/shared/speech.ts';

test('between two windows the pet goes on with what it was saying about the task', () => {
  assert.equal(reasonToSpeak('neutral', 'focus'), 'focus');
  assert.equal(reasonToSpeak('neutral', 'distracted'), 'distracted');
});

test('a session that starts or goes on between two windows leaves behind the hello and the pause', () => {
  for (const before of ['', 'hello', 'paused', 'idle', 'done', 'end:stopped']) assert.equal(reasonToSpeak('neutral', before), 'focus');
});

test('every other moment has its own words', () => {
  for (const status of ['focus', 'distracted', 'paused', 'idle'] as const) assert.equal(reasonToSpeak(status, 'hello'), status);
});
