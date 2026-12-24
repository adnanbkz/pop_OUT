// Respect the system's "less motion" setting (prefers-reduced-motion): no walk across the screen.
import type { Tone } from './types.ts';

/** True when the user asked the system for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Should the pet walk to the middle of the screen before this bubble? Only for nudges (and the
 * test), only in the firm tone, and never when they asked for less motion.
 */
export function shouldWalkIn(kind: string, tone: Tone, reducedMotion: boolean): boolean {
  if (tone !== 'firm' || reducedMotion) return false;
  return kind === 'distracted' || kind === 'blocked' || kind === 'test';
}
