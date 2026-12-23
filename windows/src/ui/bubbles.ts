// What the pet says out loud: nudges, good news and small talk. This file decides when it speaks
// and how (its own bubble, or a notification of the system while it is hidden or cannot come out), and
// keeps the same nudge in the main window for people who use the keyboard.
import {
  entriesForWindow,
  keepNudgeMirror,
  liveFocusedMs,
  mayShowScheduledMotivation,
  needsBusyCheck,
  planBubble,
  releaseHeld,
  wantsMotivationTimer,
  type NudgeMirror,
  type PresetEntries,
} from '../../../crates/popout-wasm/core.ts';
import type { PetPlayer } from '../../../pets/player.ts';
import { react, type BrainEvent } from '../shared/brain.ts';
import {
  dismissPetBubble,
  hideToast,
  isUserBusy,
  resetDesktopPetPosition,
  showPetOverlay,
  showToast,
  syncDesktopPet,
} from '../shared/bridge.ts';
import { prefersReducedMotion, shouldWalkIn } from '../shared/motion.ts';
import { createPetSyncer, petTimer } from '../shared/petsync.ts';
import { can } from '../shared/platform.ts';
import { NudgeToastMemory, toastButtons, toastTagFor, type NudgeCloseReason } from '../shared/toast.ts';
import type { Session } from '../shared/types.ts';
import { app, currentPet, draw, drawWith, lang, persist, resolvedTheme, running, tr } from './app-state.ts';

// ---------- The pet on the desktop ----------

/** The clip that goes with how the session is going. */
export function clipFor(session: Session | null): string {
  if (!session) return 'idle';
  if (session.done) return 'celebrate';
  switch (session.status) {
    case 'focus':
      return 'work';
    case 'distracted':
      return session.streakNudges > 0 ? 'upset' : 'look';
    case 'paused':
      return 'sit';
    case 'idle':
      return 'sleep';
    default:
      return 'idle';
  }
}

/** On the desktop now: the person wants it there, and the system lets it stand in front of the rest. */
const petIsOut = () => app.state.settings.desktopPetEnabled && can().floatingPet;

/** Sends the pet a snapshot only when something it shows changed (it counts its timer itself). */
const petSyncer = createPetSyncer((state) => void syncDesktopPet(state));

export function syncPet(force = false): void {
  const pet = currentPet();
  if (!pet) return;
  const { session } = app;
  const { settings } = app.state;
  const now = Date.now();
  petSyncer.push(
    {
      visible: petIsOut(),
      petId: pet.id,
      clip: clipFor(session),
      lang: settings.lang,
      theme: resolvedTheme(),
      corner: settings.overlayCorner,
      petSize: settings.petSize,
      petPosition: settings.petPosition,
      status: session ? (session.done ? 'focus' : session.status) : 'ready',
      timer: petTimer(session, session ? liveFocusedMs(session, now, settings.idleMinutes) : 0, now),
      hasSession: running() !== null,
      isPaused: session?.status === 'paused',
      soundEnabled: settings.soundEnabled,
    },
    pet,
    force,
  );
}

/** The pet's page (re)loaded and has nothing yet: send it everything, picture included. */
export function sendPetAgain(): void {
  petSyncer.reset();
  syncPet(true);
}

export async function setDesktopPet(enabled: boolean): Promise<void> {
  app.state.settings.desktopPetEnabled = enabled;
  // The pet speaks again, so a nudge notification still up goes: kept, it would swallow every
  // later "welcome back", and its buttons would answer a nudge pop_OUT no longer follows.
  if (enabled && nudgeToast.close('over')) void hideToast('nudge');
  await persist();
  syncMotivationTimer();
  syncPet(true);
  draw();
}

export async function resetPetPosition(): Promise<void> {
  const { settings } = app.state;
  settings.petPosition = await resetDesktopPetPosition(settings.overlayCorner, settings.petSize);
  await persist();
  syncPet(true);
}

// ---------- The nudge on screen ----------

/** The distraction nudge still on screen, if any. */
let openNudge: { id: number } | null = null;

/** The nudge notification on screen while the pet is hidden (see NudgeToastMemory). */
export const nudgeToast = new NudgeToastMemory();

/**
 * The nudge as the main window and the tray show it. The pet's window never takes the keyboard (so
 * it can't steal typing), which also means a keyboard or a screen reader can't reach its buttons:
 * the main window has the same nudge, and going there does not close it.
 */
let mirror: NudgeMirror | null = null;
let onMirror = () => {};

export const nudgeInWindow = () => mirror;

/** `then` runs when the nudge in the main window appears or goes away. */
export function whenNudgeChanges(then: () => void): void {
  onMirror = then;
}

export function setNudge(next: NudgeMirror | null): void {
  if (next === mirror) return;
  mirror = next;
  onMirror();
}

/** Back on track, paused or stopped: the copy in the main window goes away. */
export function keepNudge(): void {
  setNudge(keepNudgeMirror(mirror, app.session));
}

/**
 * Close a nudge the user has already acted on (went back to work through Alt-Tab or the taskbar,
 * paused, or ended the session). Nudges don't close quickly by themselves, so without this the pet
 * could stay in the middle of the screen. Rust ignores the id if that bubble is gone. Just being
 * back at work (`back`) leaves an Instant Shield notification up.
 */
export function closeNudge(reason: NudgeCloseReason = 'answered'): void {
  if (nudgeToast.close(reason)) void hideToast('nudge');
  if (!openNudge) return;
  const { id } = openNudge;
  openNudge = null;
  void dismissPetBubble(id);
}

/** The user answered the nudge (here, in the tray or on the pet), or is back at work: close it everywhere. */
export function answerNudge(reason: NudgeCloseReason = 'answered'): void {
  closeNudge(reason);
  setNudge(null);
}

/** The question about a forgotten pause: on the pet (its id) or, with the pet hidden, as a notification. */
let pauseQuestion: { id: number | null; asToast: boolean } | null = null;

/** The pause ended or another one began (here, in the tray, with a shortcut): the question is old. */
export function closePauseQuestion(): void {
  if (!pauseQuestion) return;
  const { id, asToast } = pauseQuestion;
  pauseQuestion = null;
  void (asToast ? hideToast('news') : dismissPetBubble(id));
}

/** Close whatever the pet is saying; a pet that came to the middle of the screen goes home. */
export function closeAnyBubble(): void {
  answerNudge();
  closePauseQuestion();
  void dismissPetBubble(null);
}

/** Take every pop_OUT notification away (quitting, or the computer is shutting down). */
export async function clearToasts(): Promise<void> {
  nudgeToast.removed();
  await Promise.all([hideToast('nudge'), hideToast('news')]);
}

/**
 * What "Always allow in {profile}" would add for the nudge on screen: the app's .exe or the site's
 * keyword, never a window title (see entriesForWindow). Memory only.
 */
let lesson: { target: string; presetId: string; entries: PresetEntries } | null = null;

/** Profile names can be long; the button has to fit in the pet's bubble. */
const short = (name: string) => (name.length > 18 ? `${name.slice(0, 17).trimEnd()}…` : name);

function prepareLesson(event: BrainEvent, allowTarget: string | null): string | null {
  const session = app.session;
  if ((event.kind !== 'distracted' && event.kind !== 'blocked') || !allowTarget || !session) return null;
  const preset = app.state.settings.presets.find((p) => p.id === session.presetId);
  const entries = entriesForWindow(session.currentProcess, session.currentTitle, preset, app.latestWindow?.sees);
  lesson = preset && entries ? { target: allowTarget, presetId: preset.id, entries } : null;
  return lesson && preset ? tr('alwaysAllowIn', { preset: short(preset.name) }) : null;
}

/** Hands over what the nudge about `target` would teach, once. */
export function takeLesson(target: string): { presetId: string; entries: PresetEntries } | null {
  const mine = lesson?.target === target ? lesson : null;
  if (mine) lesson = null;
  return mine;
}

// ---------- Speaking ----------

/** The small line above a nudge: where they are and for how long they have been away. */
function aboutOf(event: BrainEvent): string | undefined {
  if (event.kind !== 'distracted' || !event.target.trim()) return undefined;
  const seconds = Math.round((app.session?.driftMs ?? 0) / 1000);
  if (seconds < 5) return event.target;
  const time = seconds < 90 ? tr('seconds', { n: seconds }) : tr('minutesShort', { n: Math.round(seconds / 60) });
  return tr('aboutAstray', { target: event.target, time });
}

/** Good news, or the question about a pause, kept for later because the system said the user was busy. */
let held: BrainEvent | null = null;
let heldAt = 0;

export const hasHeld = () => held !== null;
export function forgetHeld(): void {
  held = null;
}

interface SpeakOptions {
  /** The user asked for it ("Say one now", the test): it shows whatever is on screen. */
  userAsked?: boolean;
  /** Already known, so the system isn't asked twice. */
  busy?: boolean;
}

/** Returns whether it was shown. It never fails: a bubble must not stop what comes after it. */
export async function speak(event: BrainEvent, opts: SpeakOptions = {}): Promise<boolean> {
  const pet = currentPet();
  if (!pet) return false;
  const { settings } = app.state;
  const { floatingPet, noticeButtons } = can();
  const wantsWalk = floatingPet && shouldWalkIn(event.kind, settings.tone, prefersReducedMotion());
  // Presentation, full-screen game or video, lock screen: good news waits, nudges don't walk.
  const startedAt = app.session?.startedAt;
  const busy =
    opts.busy ?? (!opts.userAsked && needsBusyCheck(event.kind, wantsWalk) ? await isUserBusy() : false);
  // Stopped while Windows was answering: this was about a session that is over.
  if (app.session?.startedAt !== startedAt) return false;
  const plan = planBubble(event.kind, busy, opts.userAsked === true);
  if (plan.hold) {
    held = event;
    heldAt = Date.now();
  }
  if (!plan.show) {
    // A skipped "welcome back" still means the nudge it would have replaced is answered.
    if (event.kind === 'back') answerNudge('back');
    return false;
  }
  // The nudge came as a notification: "welcome back" just takes it away (no pop-out). An
  // Instant Shield notification stays up so the user can read it. Only while the pet is hidden:
  // once it is shown, it says "welcome back" itself.
  if (event.kind === 'back' && !petIsOut() && nudgeToast.isOpen()) {
    answerNudge('back');
    return false;
  }
  const reaction = react(event, settings.lang, { voice: pet.voice, tone: settings.tone });
  const alwaysAllowLabel = prepareLesson(event, reaction.allowTarget);
  // With the pet hidden, the system says it (if it will); otherwise the pet pops out as always. Where
  // it can't come out and there are no notifications either, only this window tells.
  const tag = toastTagFor(event.kind, petIsOut(), floatingPet);
  const buttons = noticeButtons ? toastButtons(reaction, settings.lang) : [];
  const asToast = tag !== null && (await showToast(tag, pet.name, reaction.text, buttons, !settings.soundEnabled));
  const popsOut = !asToast && floatingPet;
  const id = !popsOut
    ? null
    : await showPetOverlay({
        text: reaction.text,
        about: aboutOf(event),
        clip: reaction.clip,
        kind: reaction.kind,
        pet,
        lang: settings.lang,
        theme: resolvedTheme(),
        corner: settings.overlayCorner,
        petSize: settings.petSize,
        offerBreak: reaction.offerBreak,
        allowTarget: reaction.allowTarget,
        alwaysAllowLabel,
        autoHide: reaction.autoHide,
        soundEnabled: settings.soundEnabled,
        walkIn: wantsWalk && plan.allowWalk,
      });
  // A distraction nudge stays up until the user is back, answers, pauses or stops; a Shield
  // notification until they answer, pause or stop (or a newer nudge replaces it).
  if (asToast) nudgeToast.shown(tag, event.kind, reaction);
  // Any new bubble replaces the previous one; only a distraction nudge needs closing later.
  openNudge = event.kind === 'distracted' && id !== null ? { id } : null;
  const shown = asToast || id !== null;
  if (event.kind === 'pauseReminder') pauseQuestion = shown ? { id, asToast } : null;
  if (event.kind === 'distracted') {
    setNudge({
      text: reaction.text,
      offerBreak: reaction.offerBreak,
      allowTarget: reaction.allowTarget,
      alwaysAllowLabel,
    });
  } else if (event.kind === 'back' || event.kind === 'done') {
    setNudge(null);
  }
  return shown;
}

/** What changed while it waited: the phrases the person has now, and how long the pause lasts already. */
function broughtUpToDate(event: BrainEvent): BrainEvent {
  if (event.kind === 'motivate') return { ...event, customPhrases: app.state.settings.motivationPhrases };
  if (event.kind === 'pauseReminder') return { ...event, minutes: event.minutes + Math.floor((Date.now() - heldAt) / 60_000) };
  return event;
}

/** At a check: show what was held during a busy moment (good news, the question about a pause), if it's over. */
export async function releaseHeldNews(): Promise<void> {
  const next = releaseHeld(held, app.session);
  if (!next.show) {
    if (!next.keep) held = null;
    return;
  }
  if (await isUserBusy()) return;
  held = null;
  await speak(broughtUpToDate(next.show), { busy: false });
}

export async function testBubble(): Promise<void> {
  await speak({ kind: 'test', target: 'YouTube', task: app.session?.task || tr('testTask') }, { userAsked: true });
}

// ---------- A kind word now and then ----------

let motivationTimer: number | undefined;

/**
 * Asked for by the user ("Say one now", the pet's menu): always. From the timer: only while focus
 * time is counted and nothing is full screen.
 */
export async function motivate(source: 'user' | 'timer'): Promise<void> {
  if (source === 'timer' && !mayShowScheduledMotivation(app.state.settings, app.session)) return;
  await speak(
    { kind: 'motivate', customPhrases: app.state.settings.motivationPhrases, resting: !running() },
    { userAsked: source === 'user' },
  );
}

/** Runs the timer only while a session is running. Called on every change of status. */
export function syncMotivationTimer(): void {
  const want = wantsMotivationTimer(app.state.settings, app.session);
  if (!want) {
    clearTimeout(motivationTimer);
    motivationTimer = undefined;
  } else if (motivationTimer === undefined) {
    motivationTimer = window.setTimeout(() => {
      motivationTimer = undefined;
      void motivate('timer');
      syncMotivationTimer();
    }, app.state.settings.motivationIntervalMin * 60_000);
  }
}

/** How often it speaks changed: start counting again. */
export function motivationSoon(): void {
  clearTimeout(motivationTimer);
  motivationTimer = undefined;
  syncMotivationTimer();
}

// ---------- Pets inside the window ----------

const players = new Set<PetPlayer>();

/** A pet drawn in this window: it holds still while nobody looks at the window. */
export function watchPlayer(player: PetPlayer): PetPlayer {
  players.add(player);
  player.hold(still);
  return player;
}

let still = false;

/**
 * In the background (another window in front, minimized or in the tray) the pets of the main window
 * hold still: nobody is looking, and each drawing still costs a redraw. The same when the system is
 * set to show no animations.
 */
export function holdPets(on: boolean): void {
  still = on || prefersReducedMotion();
  settlePets();
}

/** After every redraw: the pet of a view that is gone holds still too, until it is back. */
function settlePets(): void {
  players.forEach((p) => p.hold(still || !p.onPage));
}
drawWith('after', settlePets);


