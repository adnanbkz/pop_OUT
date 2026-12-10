export function appPhase(snapshot, allowed) {
  if (allowed.size === 0) return 'running';
  if (!snapshot.available) return 'unavailable';
  if (!snapshot.active) return 'waiting';
  return allowed.has(snapshot.active.toLowerCase()) ? 'running' : 'distracted';
}

export function distraction(current, phase, now) {
  if (phase !== 'distracted') return null;
  return current ?? { deadline: now + 30_000, notified: false };
}
