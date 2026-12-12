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
