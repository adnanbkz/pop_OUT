// What the popup knows only while it is open. None of it is saved.
import type { Pet } from '../../../pets/player.ts';
import type { Key } from '../shared/i18n';

/** A session that just ended here, while the popup still talks about it. */
export interface Ending {
  kind: 'finished' | 'stopped';
  task: string;
  presetId: string;
  focusedMs: number;
  /** When it started, to know which coins are its own. */
  startedAt: number;
  /** The whole time was used. Without it, they finished before the clock, and the pet says so. */
  goalMin?: number;
  /** What the pet answers to the reason the person tapped. The reason itself is not kept anywhere. */
  reply?: Key;
}

export interface Notice {
  key: Key;
  warn?: boolean;
  /** Closing it, when it can be closed. */
  close?: () => void;
  action?: { label: Key; run: () => void };
}

export const popup = {
  view: 'today' as 'today' | 'diary',
  pet: undefined as unknown as Pet,
  /** The tab the popup was opened on, to tell a local file from a new tab. */
  tabUrl: '',
  form: { task: '', presetId: '', goalMin: 25 },
  /** "I'm stopping" was pressed, and the kind question is on screen. */
  stopping: false,
  ending: null as Ending | null,
  notices: new Map<string, Notice>(),
  /** Draws the page (popup.ts). */
  draw: () => {},
};

/** Puts the keyboard on something that was just drawn. */
export function focusOn(key: string): void {
  document.querySelector<HTMLElement>(`[data-k="${key}"]`)?.focus();
}
