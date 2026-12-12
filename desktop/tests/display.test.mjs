import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clockText, doneText, formatClock, nextTick, nudgeText, taskError, windowTitle,
} from '../ui/display.mjs';
import { copy } from '../ui/i18n.mjs';

test('the clock rounds up to the second and never goes below zero', () => {
  assert.equal(formatClock(25 * 60_000), '25:00');
  assert.equal(formatClock(59_001), '01:00');
  assert.equal(formatClock(1), '00:01');
  assert.equal(formatClock(-5), '00:00');
});

test('seconds show only while you look at pop_OUT', () => {
  assert.equal(clockText(90_500, true, copy.en), '01:31');
  assert.equal(clockText(90_500, false, copy.en), '2 min');
  assert.equal(clockText(60_000, false, copy.es), '1 min');
  assert.equal(clockText(60_000, false, copy.zh), '1 分钟');
  assert.equal(clockText(60_000, false, copy.ar), '1 د');
  assert.equal(clockText(60_000, false, copy.fr), '1\u00a0min');
});

test('an unwatched countdown wakes once a minute, on the minute', () => {
  // Focused: the next whole second.
  assert.equal(nextTick(90_500, true), 500);
  assert.equal(nextTick(90_000, true), 1000);
  // Unfocused: the next whole minute, when "2 min" becomes "1 min".
  assert.equal(nextTick(90_500, false), 30_500);
  assert.equal(nextTick(120_000, false), 60_000);
  assert.ok(nextTick(0, false) >= 1);
});

// U+2068 and U+2069 keep the task in its own direction run (see isolate in i18n.mjs).
const task = '\u2068Write report\u2069';

test('the taskbar title shows the minutes left during a session', () => {
  const running = { sessionActive: true, phase: 'running', ms: 23 * 60_000 + 1, task: 'Write report' };
  assert.equal(windowTitle(running, copy.en), `24 min · ${task}`);
  assert.equal(windowTitle({ ...running, phase: 'distracted' }, copy.es), `24 min · ${task}`);
  assert.equal(windowTitle(running, copy.ar), `24 د · ${task}`);
  assert.equal(windowTitle({ ...running, phase: 'done', ms: 0 }, copy.en), 'pop_OUT');
  assert.equal(windowTitle({ ...running, sessionActive: false }, copy.en), 'pop_OUT');
});

test('notifications name the task in every language, in its own direction run', () => {
  assert.deepEqual(nudgeText('Write report', copy.en), {
    title: 'Pip · pop_OUT', body: `Ready to get back to “${task}”?`,
  });
  assert.equal(nudgeText('Write report', copy.ar).body, `هل نعود إلى «${task}»؟`);
  assert.equal(nudgeText('اكتب التقرير', copy.en).body, 'Ready to get back to “\u2068اكتب التقرير\u2069”?');
  assert.deepEqual(doneText('Write report', 25, copy.zh), { title: '时间到！', body: `${task} · 专注 25 分钟` });
  assert.equal(doneText('Write report', 25, copy.fr).body, `${task} · 25\u00a0min de focus`);
  for (const labels of Object.values(copy)) {
    assert.ok(nudgeText('Write report', labels).body.includes(task));
    assert.ok(doneText('Write report', 25, labels).body.includes('25'));
  }
});

test('a task of only spaces gets a message instead of doing nothing', () => {
  assert.equal(taskError('   ', copy.en), 'Write what you’ll work on.');
  assert.equal(taskError('', copy.es), 'Escribe en qué vas a trabajar.');
  assert.equal(taskError('  Write report ', copy.en), '');
  assert.equal(taskError(' ', copy.ar), 'اكتب ما ستعمل عليه.');
});
