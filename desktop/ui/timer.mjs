export function createSession(duration, now) {
  return { deadline: now + duration, pausedMs: null, resumedAt: now };
}

/** A session brought back after pop_OUT was closed: paused, with the time it had left. */
export function restoreSession(remainingMs) {
  return { deadline: null, pausedMs: remainingMs, resumedAt: null };
}

export function remaining(session, now) {
  return session.pausedMs ?? Math.max(0, session.deadline - now);
}

export function status(session, now) {
  if (remaining(session, now) === 0) return 'done';
  return session.pausedMs === null ? 'running' : 'paused';
}

/**
 * Stops the countdown. `excludeMs` gives back time that turned out not to be focus, such as the
 * minutes without input before pop_OUT learned you were away. It never gives back more than the
 * time since the countdown last started.
 */
export function pause(session, now, excludeMs = 0) {
  if (status(session, now) !== 'running') return session;
  const giveBack = Math.min(Math.max(0, excludeMs), Math.max(0, now - session.resumedAt));
  return { deadline: null, pausedMs: remaining(session, now) + giveBack, resumedAt: null };
}

export function resume(session, now) {
  return status(session, now) === 'paused'
    ? createSession(session.pausedMs, now)
    : session;
}
