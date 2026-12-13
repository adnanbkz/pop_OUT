// The nudge, mirrored in the main window.
//
// The pet's window never takes keyboard focus (so it can't steal typing), which also means a
// keyboard or screen-reader user can't reach its buttons. The main window therefore shows the same
// nudge, with the same buttons, as an alert. Going to the main window (Alt-Tab) closes the pet's
// bubble, so the copy there stays until the user answers it or is back on track.
import type { Session } from './types.ts';

export interface NudgeMirror {
  text: string;
  offerBreak: boolean;
  allowTarget: string | null;
  /** Label of the "Always allow in {preset}" button, when the target can be added to the preset. */
  alwaysAllowLabel?: string | null;
}

/** Keep showing the nudge? Only while the session is still off track or between windows. */
export function keepNudgeMirror(mirror: NudgeMirror | null, session: Session | null): NudgeMirror | null {
  if (!mirror || !session || session.done) return null;
  return session.status === 'distracted' || session.status === 'neutral' ? mirror : null;
}
