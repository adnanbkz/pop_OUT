// Soft offline Web Audio chimes (0 KB audio assets, zero network calls).
// Inspired by cozy focus tools (Endel / Spirit City / Session).

type ChimeKind = 'nudge' | 'back' | 'milestone' | 'done';

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) audioCtx = new Ctor();
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(ctx: AudioContext, freq: number, startOffset: number, duration: number, gainPeak: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(gainPeak, ctx.currentTime + startOffset + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.02);
}

export function playChime(kind: ChimeKind, enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getCtx();
    if (!ctx) return;
    switch (kind) {
      case 'nudge':
        // Gentle two-note marimba knock (E5 -> C5)
        playTone(ctx, 659.25, 0, 0.16, 0.07);
        playTone(ctx, 523.25, 0.11, 0.22, 0.06);
        break;
      case 'back':
        // Uplifting soft fifth (C5 -> G5)
        playTone(ctx, 523.25, 0, 0.15, 0.06);
        playTone(ctx, 783.99, 0.09, 0.24, 0.06);
        break;
      case 'milestone':
        // Bright triad (C5 -> E5 -> G5)
        playTone(ctx, 523.25, 0, 0.16, 0.055);
        playTone(ctx, 659.25, 0.09, 0.18, 0.055);
        playTone(ctx, 783.99, 0.18, 0.28, 0.065);
        break;
      case 'done':
        // Warm celebratory chord arpeggio (C5 -> E5 -> G5 -> C6)
        playTone(ctx, 523.25, 0, 0.22, 0.06);
        playTone(ctx, 659.25, 0.1, 0.24, 0.06);
        playTone(ctx, 783.99, 0.2, 0.28, 0.065);
        playTone(ctx, 1046.5, 0.3, 0.55, 0.07);
        break;
    }
  } catch {
    // Ignore audio errors on headless/muted systems
  }
}
