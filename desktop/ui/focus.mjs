import { fill } from './i18n.mjs';

export function appPhase(snapshot, allowed) {
  // Away or locked pauses every session, including a manual timer.
  if (snapshot.idle || snapshot.locked) return 'idle';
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

/** Marks a nudge as sent and schedules the next one, or none when repeats are off. */
export function nudged(current, now, repeatMs = 0) {
  return { ...current, notified: true, deadline: repeatMs > 0 ? now + repeatMs : Infinity };
}

/** One-off things to do when the phase changes, so they happen once and not on every redraw. */
export function sessionEffects(previous, phase) {
  return phase === 'done' && previous !== 'done' && previous !== 'ready' ? ['done'] : [];
}

/** Pip's sprite row for each state. */
export function mood(phase, notified) {
  if (phase === 'running') return 'happy';
  if (phase === 'distracted') return notified ? 'annoyed' : 'alert';
  if (phase === 'done') return 'celebrate';
  return 'idle';
}

/**
 * The detection line under the form. It only promises nudges when they can happen: detection
 * works and the session (or, before starting, the list) has work apps.
 */
export function footerNote({ available, backend, sessionActive, allowedCount, selectedCount, grace }, labels) {
  if (!available) return labels.manual;
  if ((sessionActive ? allowedCount : selectedCount) === 0) return labels.manualNoApps;
  const platform = { macos: 'macOS', wayland: 'Wayland', x11: 'X11' };
  return fill(labels.automatic, { backend: platform[backend] ?? 'X11', seconds: grace });
}
