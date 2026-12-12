import { fill } from './i18n.mjs';

/**
 * How a session went, from phase changes only (no extra timers). The countdown only moves while
 * you focus, so focused time is the duration minus what is left. A streak is one stretch of
 * focus; a drift, a switch to a non-work app. Briefly looking at pop_OUT ("waiting") doesn't
 * end a streak.
 */
export function newStats() {
  return { drifts: 0, longestMs: 0, streakFrom: null };
}

const breaksStreak = new Set(['distracted', 'paused', 'idle', 'done', 'unavailable']);

export function trackStats(stats, previous, phase, remainingMs) {
  let { drifts, longestMs, streakFrom } = stats;
  if (phase === 'distracted' && previous !== 'distracted') drifts += 1;
  if (phase === 'running' && streakFrom === null) streakFrom = remainingMs;
  if (breaksStreak.has(phase) && streakFrom !== null) {
    longestMs = Math.max(longestMs, streakFrom - remainingMs);
    streakFrom = null;
  }
  return { drifts, longestMs, streakFrom };
}

export function wholeMinutes(ms) {
  return Math.round(ms / 60_000);
}

// Plural forms by name. A language only lists the forms it needs; the rest use driftsOther.
const pluralKeys = { one: 'driftsOne', two: 'driftsTwo', few: 'driftsFew', many: 'driftsMany' };

export function summaryText({ focusedMs, drifts, longestMs }, labels, locale) {
  const rule = new Intl.PluralRules(locale).select(drifts);
  const driftText = drifts === 0
    ? labels.driftsZero
    : fill(labels[pluralKeys[rule]] ?? labels.driftsOther, { count: drifts });
  return fill(labels.summary, {
    minutes: wholeMinutes(focusedMs),
    drifts: driftText,
    streak: wholeMinutes(longestMs),
  });
}
