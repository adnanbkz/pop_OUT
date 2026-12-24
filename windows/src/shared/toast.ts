// When the desktop pet is hidden, the nudge, milestones, "goal reached", "break's over" and the
// question about a forgotten pause come as notifications of the system instead of the pet popping out
// (it reads them to screen readers and holds them during Do not disturb). If it won't show one
// (pop_OUT not installed, or its notifications are off), the pet pops out as before.
// Where the pet cannot stand in front of other windows, everything it says outside comes this way.
import type { BrainEvent, Reaction } from './brain.ts';
import { t } from './i18n.ts';
import type { Lang } from './types.ts';

/** One notification per tag: a new nudge replaces the last one, good news replaces good news. */
export type ToastTag = 'nudge' | 'news';

export interface ToastButton {
  id: 'take-back' | 'break5' | 'allow-once' | 'resume' | 'stop';
  label: string;
}

/**
 * Which notification a bubble becomes while the pet is hidden, or null to keep the pet. `canFloat`:
 * the pet could come out here to say it.
 */
export function toastTagFor(kind: BrainEvent['kind'], petVisible: boolean, canFloat = true): ToastTag | null {
  if (petVisible) return null;
  if (kind === 'distracted' || kind === 'blocked') return 'nudge';
  if (kind === 'milestone' || kind === 'done' || kind === 'breakOver' || kind === 'pauseReminder' || kind === 'trayHello') return 'news';
  // Asked for (test, "say one now") or small talk (motivation, welcome back): the pet says it.
  // "Welcome back" is not worth a notification: taking the nudge away already says it.
  return canFloat || kind === 'back' ? null : 'news';
}

/** The same answers as the pet's bubble, in the same words. */
export function toastButtons(reaction: Reaction, lang: Lang): ToastButton[] {
  if (reaction.kind === 'pause') {
    return [
      { id: 'resume', label: t(lang, 'resume') },
      { id: 'stop', label: t(lang, 'stop') },
    ];
  }
  if (!reaction.offerBreak && !reaction.allowTarget) return [];
  const buttons: ToastButton[] = [{ id: 'take-back', label: t(lang, 'takeBack') }];
  if (reaction.offerBreak) buttons.push({ id: 'break5', label: t(lang, 'giveMe5') });
  if (reaction.allowTarget) buttons.push({ id: 'allow-once', label: t(lang, 'itIsWork') });
  return buttons;
}

/**
 * Why pop_OUT wants the nudge notification gone. `back`: the user is on track again (any check that
 * finds them at work, or "welcome back"). `answered`: they answered it (a button, the tray, the
 * close-bubble shortcut), paused, took a break, stopped or quit. `over`: it has nothing left to
 * answer: the goal was reached, or the desktop pet is back and speaks for itself.
 */
export type NudgeCloseReason = 'back' | 'answered' | 'over';

/**
 * How long the system keeps a nudge notification: toast_lifetime("nudge") in src-tauri/src/notify.rs.
 * After that it is gone from the screen and from the list of old ones, so pop_OUT forgets it too.
 */
export const NUDGE_TOAST_LIFETIME_MS = 10 * 60_000;

/**
 * The nudge notification on screen (one at a time: a new one replaces the last), so its
 * buttons answer that notification. A "Shield active, tucked YouTube away" notification is not
 * copied into the main window, so the main window's copy can be about an older nudge (Reddit):
 * "Allow this session" must allow what this notification named. Memory only.
 */
export class NudgeToastMemory {
  private target: string | null = null;
  /** What the notification on screen is: a distraction nudge, an Instant Shield notice, or none. */
  private kind: 'distraction' | 'shield' | null = null;
  /** When it went up, on `now`'s clock. */
  private shownAt = 0;
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /**
   * A notification went up. A distraction nudge and a Shield one ("tucked YouTube away") share
   * the nudge notification, so the newest one is what's up. Good news is a separate notification
   * and leaves the nudge alone.
   */
  shown(tag: ToastTag, event: BrainEvent['kind'], reaction: Reaction): void {
    if (tag !== 'nudge') return;
    this.target = reaction.allowTarget;
    this.kind = event === 'blocked' ? 'shield' : 'distraction';
    this.shownAt = this.now();
  }

  /**
   * Forget the notification if it should go for this reason; true when it should be hidden now.
   * Being back at work answers a distraction nudge. A Shield notice stays: the Shield itself puts
   * the user back on their work window, so taking the notice away then would hide it the moment it
   * went up, and the user would never learn why YouTube vanished (or reach "Allow this session").
   * It goes when they answer, pause or stop, when the goal is reached or the pet is shown again,
   * when a newer nudge replaces it, or when the system drops it.
   */
  close(reason: NudgeCloseReason): boolean {
    this.forgetExpired();
    if (this.kind === null) return false;
    if (reason === 'back' && this.kind === 'shield') return false;
    this.removed();
    return true;
  }

  /** Forget the notification (it was taken away, or pop_OUT is quitting and takes all of them). */
  removed(): void {
    this.target = null;
    this.kind = null;
  }

  /** A nudge notification is up, so "welcome back" doesn't make the hidden pet pop out instead. */
  isOpen(): boolean {
    this.forgetExpired();
    return this.kind !== null;
  }

  /** What "Allow this session" on the nudge notification allows, if anything. */
  allowTarget(): string | null {
    this.forgetExpired();
    return this.target;
  }

  /**
   * The system dropped a Shield notice after its lifetime: forget it, or it would keep every later
   * "welcome back" quiet. Nothing to do for a distraction nudge: the user coming back to work takes
   * it away, however long that takes. Checked when asked, so no timer runs.
   */
  private forgetExpired(): void {
    if (this.kind === 'shield' && this.now() - this.shownAt >= NUDGE_TOAST_LIFETIME_MS) this.removed();
  }
}
