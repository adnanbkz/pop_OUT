// Why the timer is doing what it does, in a few words for the popup ("youtube.com isn't in
// Project", "Break: 3:12 left"). A status alone ("Waiting", "Away") reads as if it were stuck.
// Built from what the session already keeps: nothing new is stored to explain it.
import { FOREVER } from './engine';
import { presetLabel, t, tf } from './i18n';
import { isFileUrl } from './match';
import type { Session, Settings } from './types';

/** 65_000 → "01:05", 3_725_000 → "1:02:05". */
export function clock(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * The reason line under the status. `tabUrl` is the tab the popup was opened on: it only tells
 * a local file from a new tab, and it's read when the popup draws, never stored.
 */
export function statusReason(session: Session, settings: Settings, tabUrl: string, now: number): string {
  const lang = settings.lang;
  if (session.done) return '';
  switch (session.status) {
    case 'focus':
      return '';
    case 'distracted': {
      const preset = settings.presets.find((p) => p.id === session.presetId);
      const name = preset ? presetLabel(preset, lang) : t(lang, 'thisPreset');
      return session.currentHost
        ? tf(lang, 'whyOffSite', { site: session.currentHost, preset: name })
        : tf(lang, 'whyOffPage', { preset: name });
    }
    case 'neutral':
      return t(lang, isFileUrl(tabUrl) ? 'whyLocalFile' : 'whyBrowserPage');
    case 'idle':
      return tf(lang, 'whyIdle', { min: settings.idleMinutes });
    case 'paused': {
      const until = session.pausedUntil;
      if (until === null || until >= FOREVER) return t(lang, 'whyPaused');
      return tf(lang, 'whyBreak', { time: clock(until - now) });
    }
  }
}
