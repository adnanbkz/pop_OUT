export function createSession(duration, now) {
  return { deadline: now + duration, pausedMs: null };
}

export function remaining(session, now) {
  return session.pausedMs ?? Math.max(0, session.deadline - now);
}

export function status(session, now) {
  if (remaining(session, now) === 0) return 'done';
  return session.pausedMs === null ? 'running' : 'paused';
}

export function pause(session, now) {
  return status(session, now) === 'running'
    ? { deadline: null, pausedMs: remaining(session, now) }
    : session;
}

export function resume(session, now) {
  return status(session, now) === 'paused'
    ? createSession(session.pausedMs, now)
    : session;
}
