import { fill, isolate } from './i18n.mjs';

/** 25:00 style, rounding up so the clock never shows 00:00 before the end. */
export function formatClock(ms) {
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}

/** Seconds while you look at pop_OUT; whole minutes otherwise, which change once a minute. */
export function clockText(ms, precise, labels) {
  return precise ? formatClock(ms) : fill(labels.minutesLeft, { minutes: Math.ceil(ms / 60_000) });
}

/**
 * How long until a running countdown needs redrawing: the next second while you look at pop_OUT,
 * otherwise the next minute, so a timer behind your work wakes once a minute instead of every second.
 */
export function nextTick(ms, precise) {
  const step = precise ? 1000 : 60_000;
  return Math.max(1, ms % step || step);
}

/** The taskbar title: the minutes left and the task during a session, the app name otherwise. */
export function windowTitle({ sessionActive, phase, ms, task }, labels) {
  return sessionActive && phase !== 'done'
    ? fill(labels.windowTitle, { minutes: Math.ceil(ms / 60_000), task: isolate(task) })
    : 'pop_OUT';
}

/** The nudge notification, naming the task you chose. */
export function nudgeText(task, labels) {
  return { title: labels.notifyTitle, body: fill(labels.nudgeBody, { task: isolate(task) }) };
}

/** The notification at the end of a session. */
export function doneText(task, minutes, labels) {
  return { title: labels.doneTitle, body: fill(labels.doneBody, { task: isolate(task), minutes }) };
}

/** `required` lets a task of only spaces through, so check the trimmed text. Empty means valid. */
export function taskError(value, labels) {
  return value.trim() ? '' : labels.taskRequired;
}
