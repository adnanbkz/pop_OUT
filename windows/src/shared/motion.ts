// Respect Windows' "Animation effects" off (prefers-reduced-motion): no walk across the screen.

/** True when the user asked Windows (or the browser) for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Should the pet walk to the middle of the screen before this bubble? Only for nudges (and the
 * test), only when the user turned the walk on, and never when they asked for less motion.
 */
export function shouldWalkIn(kind: string, walkOnDistraction: boolean, reducedMotion: boolean): boolean {
  if (!walkOnDistraction || reducedMotion) return false;
  return kind === 'distracted' || kind === 'blocked' || kind === 'test';
}

export interface PetActivity {
  hasSession: boolean;
  status: string;
  bubbleOpen: boolean;
  menuOpen: boolean;
  walking: boolean;
  /** Just patted: it plays for a moment. */
  awake: boolean;
}

/**
 * May the desktop pet hold still (one frame, no animation)? Yes when nothing is happening: no
 * session, or a paused or idle one, and no bubble, menu, walk or pat. The pet sits on top of
 * everything all day, and each animation frame makes Windows redraw that see-through window.
 * Hovering the pet still plays it (CSS).
 */
export function petCanRest(a: PetActivity): boolean {
  if (a.bubbleOpen || a.menuOpen || a.walking || a.awake) return false;
  if (!a.hasSession) return true;
  return a.status === 'paused' || a.status === 'idle';
}
