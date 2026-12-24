// What the main window tells the desktop pet, and when.
//
// The pet used to be re-sent every second (its timer text changed), each time with the whole pet
// image (up to ~1.3 MB for an imported pet) and five window operations in Rust. Now the main window
// sends a small snapshot only when something visible changes, the image only when the pet itself
// changes, and the pet counts its own timer down while focus time is running.
import type { Pet } from '../../../pets/player.ts';
import type { DesktopPetState, PetTimer, Session } from './types.ts';

/** mm:ss, or h:mm:ss from one hour up. */
export function fmtClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * Time left on the running session, given the focus it has right now (liveFocusedMs). While focus
 * time is being counted it has `endsAt` (when the goal would be reached if focus goes on), so the pet
 * can count down by itself. Otherwise the clock is frozen at `leftMs`. Null when there is no running
 * session. The number is passed in so that the pet's page does not have to load the rules.
 */
export function petTimer(session: Session | null, focusedMs: number, now: number): PetTimer | null {
  if (!session || session.done) return null;
  const leftMs = Math.max(0, session.goalMin * 60_000 - focusedMs);
  const counting = session.status === 'focus' && leftMs > 0;
  // Whole seconds, so the same countdown always gives the same snapshot.
  return counting ? { leftMs, endsAt: Math.round((now + leftMs) / 1000) * 1000 } : { leftMs, endsAt: null };
}

/** Time left at `now` for a timer from petTimer. */
export function timerLeftMs(timer: PetTimer, now: number): number {
  return timer.endsAt === null ? timer.leftMs : Math.max(0, timer.endsAt - now);
}

/** Everything the pet shows, except the image. Equal keys mean nothing visible changed. */
export function petSyncKey(state: DesktopPetState): string {
  return JSON.stringify([
    state.visible,
    state.petId,
    state.clip,
    state.lang,
    state.theme,
    state.corner,
    state.petSize,
    state.status,
    // A running countdown is the same snapshot until its end time moves.
    state.timer && (state.timer.endsAt !== null ? `ends ${state.timer.endsAt}` : `left ${state.timer.leftMs}`),
    state.hasSession,
    state.isPaused,
    state.soundEnabled,
  ]);
}

/** Identifies the pet image: an imported pet can be replaced under the same id. */
function artKey({ id, sheet }: Pet): string {
  return `${id}|${sheet.url.length}|${sheet.url.slice(-64)}`;
}

export interface PetSyncer {
  /** Send the snapshot if something changed (or `force`). The image goes along only when it changed. */
  push(state: DesktopPetState, pet: Pet, force?: boolean): boolean;
  /** The pet page reloaded: send everything, image included, on the next push. */
  reset(): void;
}

export function createPetSyncer(send: (state: DesktopPetState) => void): PetSyncer {
  let lastKey = '';
  let lastArt = '';
  return {
    push(state, pet, force = false) {
      const key = petSyncKey(state);
      const art = artKey(pet);
      if (!force && key === lastKey && art === lastArt) return false;
      const out: DesktopPetState = art === lastArt ? state : { ...state, pet };
      lastKey = key;
      lastArt = art;
      send(out);
      return true;
    },
    reset() {
      lastKey = '';
      lastArt = '';
    },
  };
}
