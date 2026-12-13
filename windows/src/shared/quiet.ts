// Busy moments: a presentation, a full-screen game or video, the lock screen, or Windows'
// "quiet time" (see notification_state_is_busy in the Rust code). An always-on-top pet popping
// up over a shared screen is the fastest way to get uninstalled, so during those moments:
// - good news (a milestone, a motivational line) waits and shows at the next focused moment,
// - "welcome back" is skipped (it would be stale later), but the nudge it replaces still closes,
// - nudges and "goal reached" still show, but the pet doesn't walk across the screen.
// Windows is asked only when a bubble is about to show, never on a timer.
import type { BrainEvent } from './brain.ts';
import type { Session } from './types.ts';

export interface BubblePlan {
  /** Show it now. */
  show: boolean;
  /** Keep it for the next focused moment. */
  hold: boolean;
  /** The pet may walk to the middle of the screen first (if the user turned the walk on). */
  allowWalk: boolean;
}

/** Bubbles worth asking Windows about before they show. */
export function needsBusyCheck(kind: BrainEvent['kind'], wantsWalk: boolean): boolean {
  if (kind === 'milestone' || kind === 'motivate' || kind === 'back') return true;
  // A nudge shows anyway; Windows only decides whether the pet walks.
  return wantsWalk;
}

/** What to do with a bubble, given whether the user is busy and whether they asked for it. */
export function planBubble(kind: BrainEvent['kind'], busy: boolean, userAsked: boolean): BubblePlan {
  if (userAsked || !busy) return { show: true, hold: false, allowWalk: true };
  if (kind === 'milestone' || kind === 'motivate') return { show: false, hold: true, allowWalk: false };
  if (kind === 'back') return { show: false, hold: false, allowWalk: false };
  return { show: true, hold: false, allowWalk: false };
}

export interface HeldRelease {
  /** Show this now (brought up to date), or nothing yet. */
  show: BrainEvent | null;
  /** Keep holding it (nothing to show yet, but it still makes sense later). */
  keep: boolean;
}

/**
 * What to do with the held bubble at a check: show it now while focus time is counted, keep it
 * while the user is elsewhere, or drop it once the session is over.
 */
export function releaseHeld(held: BrainEvent | null, session: Session | null): HeldRelease {
  if (!held || !session || session.done) return { show: null, keep: false };
  if (session.status !== 'focus') return { show: null, keep: true };
  if (held.kind === 'milestone') {
    // "50% done, 12 min left" was true when it was held; the minutes have moved on since.
    const leftMin = Math.max(1, Math.ceil((session.goalMin * 60_000 - session.focusedMs) / 60_000));
    return { show: { ...held, leftMin }, keep: false };
  }
  return { show: held, keep: false };
}
