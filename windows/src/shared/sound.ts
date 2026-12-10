// 100% Offline Web Audio engine:
// 1. Soft wooden/kalimba chimes for nudges, welcome back, milestones, and goal reached.
// 2. Optional ambient focus soundscapes (Soft Rain, Warm Brown Noise, Deep Lo-fi Drone)
//    inspired by Spirit City: Lofi Sessions & Endel — synthesized purely in Web Audio
//    (0 KB audio assets, zero network calls, completely disconnected when set to 'off').
import type { AmbientSound } from './types.ts';

type ChimeKind = 'nudge' | 'back' | 'milestone' | 'done';

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) audioCtx = new Ctor();
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak: number,
): void {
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
        playTone(ctx, 659.25, 0, 0.16, 0.065);
        playTone(ctx, 523.25, 0.11, 0.22, 0.055);
        break;
      case 'back':
        playTone(ctx, 523.25, 0, 0.15, 0.055);
        playTone(ctx, 783.99, 0.09, 0.24, 0.055);
        break;
      case 'milestone':
        playTone(ctx, 523.25, 0, 0.16, 0.05);
        playTone(ctx, 659.25, 0.09, 0.18, 0.05);
        playTone(ctx, 783.99, 0.18, 0.28, 0.06);
        break;
      case 'done':
        playTone(ctx, 523.25, 0, 0.22, 0.055);
        playTone(ctx, 659.25, 0.1, 0.24, 0.055);
        playTone(ctx, 783.99, 0.2, 0.28, 0.06);
        playTone(ctx, 1046.5, 0.3, 0.55, 0.065);
        break;
    }
  } catch {
    // Ignore audio errors on headless/muted systems
  }
}

// ==================== AMBIENT FOCUS SOUNDSCAPES ====================

interface AmbientRig {
  kind: AmbientSound;
  master: GainNode;
  stop: () => void;
}

let activeRig: AmbientRig | null = null;

function createNoiseBuffer(ctx: AudioContext, seconds: number, brown: boolean): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      } else {
        // Pink-ish rain texture
        last = 0.72 * last + 0.28 * white;
        data[i] = last * 0.9;
      }
    }
  }
  return buffer;
}

export function stopAmbient(): void {
  if (!activeRig) return;
  try {
    activeRig.stop();
  } catch {
    // Ignore teardown errors
  }
  activeRig = null;
}

export function setAmbientSound(kind: AmbientSound, volume: number): void {
  const clampedVol = Math.max(0.02, Math.min(1, volume));
  if (kind === 'off') {
    stopAmbient();
    return;
  }
  if (activeRig && activeRig.kind === kind) {
    try {
      const ctx = getCtx();
      if (ctx) {
        activeRig.master.gain.setTargetAtTime(clampedVol * 0.18, ctx.currentTime, 0.12);
      }
    } catch {
      // Ignore
    }
    return;
  }

  stopAmbient();
  try {
    const ctx = getCtx();
    if (!ctx) return;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(clampedVol * 0.18, ctx.currentTime + 0.6);
    master.connect(ctx.destination);

    const stoppers: Array<() => void> = [];

    if (kind === 'rain' || kind === 'brown') {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 4, kind === 'brown');
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = kind === 'brown' ? 'lowpass' : 'bandpass';
      filter.frequency.value = kind === 'brown' ? 320 : 1200;
      filter.Q.value = kind === 'brown' ? 0.7 : 0.45;

      src.connect(filter);
      filter.connect(master);
      src.start();
      stoppers.push(() => {
        src.stop();
        src.disconnect();
        filter.disconnect();
      });
    } else if (kind === 'drone') {
      // Warm Endel-inspired Cmaj9 harmonic pad (C3, G3, D4) with ultra-slow breathing LFO
      const freqs = [130.81, 196.0, 293.66];
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      filter.connect(master);

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.08;
      lfoGain.gain.value = 110;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      stoppers.push(() => {
        lfo.stop();
        lfo.disconnect();
        lfoGain.disconnect();
      });

      for (const f of freqs) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = f;
        g.gain.value = 0.28;
        osc.connect(g);
        g.connect(filter);
        osc.start();
        stoppers.push(() => {
          osc.stop();
          osc.disconnect();
          g.disconnect();
        });
      }
      stoppers.push(() => filter.disconnect());
    }

    activeRig = {
      kind,
      master,
      stop: () => {
        for (const fn of stoppers) fn();
        master.disconnect();
      },
    };
  } catch {
    activeRig = null;
  }
}
