// Why the pet at home says what it says. It speaks again only when this changes.
import type { Status } from './types.ts';

/**
 * Between two windows it goes on as it was, but only with what is still true of a running clock: after
 * a pause, or when the session has just started, "we are resting" and "hello" are over.
 */
export function reasonToSpeak(status: Status, before: string): string {
  if (status !== 'neutral') return status;
  return before === 'distracted' ? before : 'focus';
}
