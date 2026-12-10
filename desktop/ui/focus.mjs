export function appPhase(snapshot, allowed) {
  if (allowed.size === 0) return 'running';
  if (!snapshot.available) return 'unavailable';
  if (!snapshot.active) return 'waiting';
  return allowed.has(snapshot.active.toLowerCase()) ? 'running' : 'distracted';
}

export function distraction(current, phase, now, graceMs = 30_000) {
  // Some X11 window managers briefly clear the active window during a switch.
  if (phase === 'waiting' && current) {
    const waitingUntil = current.waitingUntil ?? now + 500;
    return now < waitingUntil ? { ...current, waitingUntil } : null;
  }

  if (phase !== 'distracted') return null;
  if (!current || (current.waitingUntil && now >= current.waitingUntil)) {
    return { deadline: now + graceMs, notified: false };
  }
  if (!current.waitingUntil) return current;
  return { deadline: current.deadline, notified: current.notified };
}
