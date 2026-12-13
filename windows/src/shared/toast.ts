// When the desktop pet is hidden, the nudge, milestones, "goal reached" and "break's over" come as
// Windows notifications instead of the pet popping out (Windows reads them to screen readers and
// holds them during Do not disturb). If Windows won't show one (pop_OUT not installed, or its
// notifications are off), the pet pops out as before.
import type { BrainEvent, Reaction } from './brain.ts';
import { t } from './i18n.ts';
import type { Lang } from './types.ts';

/** One notification per tag: a new nudge replaces the last one, good news replaces good news. */
export type ToastTag = 'nudge' | 'news';

export interface ToastButton {
  id: 'dismiss' | 'break5' | 'allow-once';
  label: string;
}

/** Which notification a bubble becomes while the pet is hidden, or null to keep the pet. */
export function toastTagFor(kind: BrainEvent['kind'], petVisible: boolean): ToastTag | null {
  if (petVisible) return null;
  if (kind === 'distracted' || kind === 'blocked') return 'nudge';
  if (kind === 'milestone' || kind === 'done' || kind === 'breakOver' || kind === 'trayHello') return 'news';
  // Asked for (test, "say one now") or small talk (motivation, welcome back): the pet says it.
  return null;
}

/** The same answers as the pet's bubble, in the same words. */
export function toastButtons(reaction: Reaction, lang: Lang): ToastButton[] {
  if (!reaction.offerBreak && !reaction.allowTarget) return [];
  const buttons: ToastButton[] = [{ id: 'dismiss', label: t(lang, 'backToWork') }];
  if (reaction.offerBreak) buttons.push({ id: 'break5', label: t(lang, 'break5') });
  if (reaction.allowTarget) buttons.push({ id: 'allow-once', label: t(lang, 'allowOnce') });
  return buttons;
}

/**
 * The nudge notification Windows is showing (one at a time: a new one replaces the last), so its
 * buttons answer that notification. A "Shield active, tucked YouTube away" notification is not
 * copied into the main window, so the main window's copy can be about an older nudge (Reddit):
 * "Allow this session" must allow what this notification named. Memory only.
 */
export class NudgeToastMemory {
  private target: string | null = null;
  private open = false;

  /**
   * A notification went up. A distraction nudge and a Shield one ("tucked YouTube away") share
   * the nudge notification, so either one is up until taken away. Good news is a separate
   * notification and leaves the nudge alone.
   */
  shown(tag: ToastTag, reaction: Reaction): void {
    if (tag !== 'nudge') return;
    this.target = reaction.allowTarget;
    this.open = true;
  }

  /** The nudge notification was taken away (answered, back on track, quitting). */
  removed(): void {
    this.target = null;
    this.open = false;
  }

  /**
   * A nudge notification is up: going back to work, answering, pausing or stopping takes it away
   * (and "welcome back" doesn't make the hidden pet pop out instead).
   */
  isOpen(): boolean {
    return this.open;
  }

  /** What "Allow this session" on the nudge notification allows, if anything. */
  allowTarget(): string | null {
    return this.target;
  }
}
