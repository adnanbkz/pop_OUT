// Runs the session check ("evaluation") that follows every window switch, deadline and wake.
//
// It used to live inside app.ts with no tests. Three things made it fragile:
// - Several checks could run at once (a window event while a deadline check waited on Windows),
//   so one could work on a session another had just changed or ended. A check after Stop could
//   crash (session was null) or show a nudge for a session that was over.
// Now checks run one at a time, in order, and every check looks at the session again after each
// wait. The app (session.ts) plugs in the parts that talk to Windows and draw the UI.
//
// What the check decides, and what it remembers from the last one (the computer slept, this window was
// just put away), is in the shared rules: see checkWindow in core.ts.
import { checkWindow, countShieldBlock, type EngineOutput, type ShieldIntercept } from '../../../crates/popout-wasm/core.ts';
import type { BrainEvent } from './brain.ts';
import type { ActiveWindow, Session, Settings } from './types.ts';

/** Runs async jobs one after another, in the order they were added. A failed job doesn't block the next. */
export function createSerialQueue(): <T>(job: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(job: () => Promise<T>): Promise<T> => {
    const run = tail.then(job, job);
    tail = run.catch(() => undefined);
    return run;
  };
}

/** The title of the pet's window (tauri.conf.json): it tells it apart from the main one. */
export const PET_WINDOW_TITLE = 'pop_OUT Pet';

/** What the evaluator needs from the app. Everything that waits is a Promise. */
export interface EvaluationHost {
  now(): number;
  getSession(): Session | null;
  setSession(session: Session): void;
  settings(): Settings;
  /** The window to check: the last one Windows reported, or a fresh look (may wait). */
  readWindow(fromOsEvent: boolean, checkIdle: boolean): Promise<ActiveWindow | null>;
  recordAllowed(): void;
  /** Minimize (or close) the blocked window; true when it was. */
  enforceShield(intercept: ShieldIntercept, closeApp: boolean): Promise<boolean>;
  showEvent(event: BrainEvent): Promise<void>;
  /** The user is on track and nothing new was said: close a distraction nudge still on screen. */
  closeNudge(): void;
}

export interface EvaluationResult {
  /** The session as the check found it, and the engine's verdict. */
  before: Session;
  out: EngineOutput;
  now: number;
  /** False when the session ended (or a new one started) while this check was waiting. */
  alive: boolean;
}

export class Evaluator {
  private readonly enqueue = createSerialQueue();
  /** A check that is queued but not started yet; an identical request just joins it. */
  private readonly waiting = new Map<string, Promise<EvaluationResult | null>>();

  private readonly host: EvaluationHost;

  constructor(host: EvaluationHost) {
    this.host = host;
  }

  /**
   * Queue a check. `after` runs inside the queue too, so the next check can't start before the
   * app has finished acting on this one (saving, banking a finished session, scheduling).
   */
  run(
    fromOsEvent: boolean,
    checkIdle: boolean,
    after?: (result: EvaluationResult) => Promise<void> | void,
  ): Promise<EvaluationResult | null> {
    const key = `${fromOsEvent}|${checkIdle}|${after ? 'after' : ''}`;
    const queued = this.waiting.get(key);
    // Ten window events in a row need one check, not ten: it reads the latest window anyway.
    if (queued) return queued;
    const job = this.enqueue(async () => {
      this.waiting.delete(key);
      const result = await this.step(fromOsEvent, checkIdle);
      if (result && after) await after(result);
      return result;
    });
    this.waiting.set(key, job);
    return job;
  }

  /** Something else that must not happen in the middle of a check: it waits for its turn. */
  between<T>(job: () => Promise<T>): Promise<T> {
    return this.enqueue(job);
  }

  private async step(fromOsEvent: boolean, checkIdle: boolean): Promise<EvaluationResult | null> {
    const first = this.host.getSession();
    if (!first || first.done) return null;
    const startedAt = first.startedAt;
    const alive = () => this.host.getSession()?.startedAt === startedAt;

    const win = await this.host.readWindow(fromOsEvent, checkIdle);
    // Stopped (or replaced) while Windows was answering: nothing left to check.
    const session = this.host.getSession();
    if (!session || session.startedAt !== startedAt || session.done) return null;

    const now = this.host.now();
    const settings = this.host.settings();
    const checked = checkWindow(session, settings, win, now);
    if (!checked) return null;
    const { before, out, enforce } = checked;
    this.host.setSession(out.session);

    if (out.recordAllowed) this.host.recordAllowed();

    const intercept = out.shieldIntercept;
    if (intercept && enforce) {
      const closeApp = !intercept.isBrowser && settings.shieldCloseApps;
      const enforced = await this.host.enforceShield(intercept, closeApp);
      const current = this.host.getSession();
      if (enforced && current && alive() && !current.done) {
        const [counted, event] = countShieldBlock(current, intercept);
        this.host.setSession(counted);
        await this.host.showEvent(event);
      }
    }

    for (const event of out.events) {
      // Stop pressed while an earlier bubble was opening: don't show the rest.
      if (!alive()) break;
      await this.host.showEvent(event);
    }
    const current = this.host.getSession();
    // A press on the bubble puts the pet's window in front before the button comes up. That is
    // somebody answering, not somebody back at work: closing it now would lose their click.
    const onThePet = win?.isSelf === true && win.windowTitle === PET_WINDOW_TITLE;
    if (current && alive() && current.status !== 'distracted' && out.events.length === 0 && !onThePet) this.host.closeNudge();

    return { before, out, now, alive: alive() };
  }
}
