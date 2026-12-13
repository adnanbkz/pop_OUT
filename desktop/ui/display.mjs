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

// The duration field is plain text: WebKitGTK draws a number field in the digits of the system
// locale (Arabic-Indic under an Arabic one), whatever the page language, while the clock and the
// rest of pop_OUT use Western digits. Typed Arabic-Indic, Persian and full-width digits still count.
const digitRanges = [0x0660, 0x06f0, 0xff10];
export const maxMinutes = 180;

function westernDigits(value) {
  return String(value).trim().replace(/[٠-٩۰-۹０-９]/g, (digit) => {
    const code = digit.codePointAt(0);
    return String(code - digitRanges.find((zero) => code >= zero && code <= zero + 9));
  });
}

/** Whole minutes from the duration field, 1 to 180, or null when it holds anything else. */
export function parseMinutes(value) {
  const digits = westernDigits(value);
  if (!/^\d{1,3}$/.test(digits)) return null;
  const minutes = Number(digits);
  return minutes >= 1 && minutes <= maxMinutes ? minutes : null;
}

/** Empty means valid, like taskError. */
export function minutesError(value, labels) {
  return parseMinutes(value) === null ? labels.minutesInvalid : '';
}

/**
 * What the duration spin button tells screen readers: the number when it is a valid duration,
 * otherwise the text as typed, or "blank". Without aria-valuenow WebKitGTK reports a spin button's
 * value as 0, so Orca would say "0" after you type 181 or clear the field.
 */
export function minutesAria(value, labels) {
  const minutes = parseMinutes(value);
  if (minutes !== null) return { valueNow: String(minutes), valueText: null };
  return { valueNow: null, valueText: String(value).trim() || labels.minutesBlank };
}

/** The up and down arrow keys move the duration by a minute, as in a number field. */
export function stepMinutes(value, delta) {
  const digits = westernDigits(value);
  const current = /^\d+$/.test(digits) ? Number(digits) : 25;
  return Math.min(maxMinutes, Math.max(1, current + delta));
}
