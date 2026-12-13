import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  clockText, doneText, formatClock, maxMinutes, minutesAria, minutesError, nextTick, nudgeText,
  parseMinutes, stepMinutes, taskError, windowTitle,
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

test('the duration field is text, so WebKitGTK cannot draw it in the system locale\'s digits', () => {
  // Under an Arabic system locale WebKitGTK showed a number field as "٢٥" next to a "25:00" clock.
  const html = readFileSync(new URL('../ui/index.html', import.meta.url), 'utf8');
  const field = html.match(/<input id="minutes"[^>]*>/)[0];
  assert.match(field, /type="text"/);
  assert.match(field, /inputmode="numeric"/);
  assert.doesNotMatch(html, /type="number"/);
});

test('screen readers still hear the duration as a 1 to 180 spin button, as with a number field', () => {
  // A plain text field lost the role, range and value that type=number gave Orca for free.
  const html = readFileSync(new URL('../ui/index.html', import.meta.url), 'utf8');
  const field = html.match(/<input id="minutes"[^>]*>/)[0];
  assert.match(field, /role="spinbutton"/);
  assert.match(field, /aria-valuemin="1"/);
  assert.match(field, new RegExp(`aria-valuemax="${maxMinutes}"`));
  // The starting value and the one announced match until app.mjs keeps them in step.
  assert.equal(field.match(/aria-valuenow="(\d+)"/)[1], field.match(/ value="(\d+)"/)[1]);
  // aria-valuetext is only for a duration that is not a valid number (see minutesAria).
  assert.doesNotMatch(field, /aria-valuetext/);
});

test('screen readers hear what was typed in the duration, never a made-up 0', () => {
  // Without aria-valuenow WebKitGTK gives the spin button a value of 0 over AT-SPI, so a wrong or
  // empty duration says what is really there through aria-valuetext, which Orca reads first.
  assert.deepEqual(minutesAria('45', copy.en), { valueNow: '45', valueText: null });
  assert.deepEqual(minutesAria(' ٤٥ ', copy.ar), { valueNow: '45', valueText: null });
  assert.deepEqual(minutesAria('181', copy.en), { valueNow: null, valueText: '181' });
  assert.deepEqual(minutesAria(' abc ', copy.fr), { valueNow: null, valueText: 'abc' });
  assert.deepEqual(minutesAria('٢٠٠', copy.ar), { valueNow: null, valueText: '٢٠٠' });
  assert.deepEqual(minutesAria('', copy.en), { valueNow: null, valueText: 'blank' });
  assert.deepEqual(minutesAria('  ', copy.es), { valueNow: null, valueText: 'en blanco' });
  // Orca ignores an empty aria-valuetext and says the 0 again, so "blank" is never empty.
  for (const labels of Object.values(copy)) assert.ok(minutesAria('', labels).valueText.trim());
});

test('the duration takes whole minutes from 1 to 180, in any digits people type', () => {
  assert.equal(parseMinutes('25'), 25);
  assert.equal(parseMinutes(' 5 '), 5);
  assert.equal(parseMinutes('025'), 25);
  assert.equal(parseMinutes('180'), 180);
  // Arabic-Indic, Persian and full-width (Chinese input method) digits.
  assert.equal(parseMinutes('٢٥'), 25);
  assert.equal(parseMinutes('۱۲۰'), 120);
  assert.equal(parseMinutes('４５'), 45);
  for (const wrong of ['', '0', '181', '1000', '2.5', '-5', '1e2', '25 min', 'abc', '٢5x']) {
    assert.equal(parseMinutes(wrong), null, wrong);
  }
});

test('a wrong duration gets a message in the page language; a right one none', () => {
  assert.equal(minutesError('25', copy.en), '');
  assert.equal(minutesError('0', copy.en), copy.en.minutesInvalid);
  assert.equal(minutesError('', copy.ar), copy.ar.minutesInvalid);
  for (const labels of Object.values(copy)) assert.match(labels.minutesInvalid, /1\D+180/);
});

test('arrow keys move the duration a minute at a time, within 1 to 180', () => {
  assert.equal(stepMinutes('25', 1), 26);
  assert.equal(stepMinutes('٢٥', -1), 24);
  assert.equal(stepMinutes('1', -1), 1);
  assert.equal(stepMinutes('180', 1), 180);
  assert.equal(stepMinutes('999', -1), 180);
  assert.equal(stepMinutes('', 1), 26);
});
