// The network block (hosts file and firewall) as the window sees it. Only Windows has it: on the other
// systems nothing here is ever asked for (see blockModeHere). Windows asks for permission
// on every change, so changes run one after another and the page says what is going on.
import { sessionShieldPlan, SHIELD_PLAN_MARGIN_MS, shieldPlanAfterTeaching } from '../../../crates/popout-wasm/core.ts';
import { applyOsShield, clearOsShield } from '../shared/bridge.ts';
import type { Key } from '../shared/i18n.ts';
import { blockModeHere } from '../shared/platform.ts';
import type { ShieldApplyResult, ShieldPlan } from '../shared/types.ts';
import { app, draw, running } from './app-state.ts';

/** What Windows is being asked to do right now (its permission question, then netsh). */
type Job = 'shieldApplying' | 'shieldUpdating' | 'shieldClearing';
let job: Job | null = null;
/** How the last change went; it goes away by itself. */
let result: Key | null = null;
let resultTimer: number | undefined;
let queue: Promise<unknown> = Promise.resolve();
let onChanged = () => {};

/** `then` runs after each change, so that session.json says whether the block is on. */
export function whenShieldChanges(then: () => void): void {
  onChanged = then;
}

export const shieldBusy = () => job !== null;

const blocksNetwork = () => blockModeHere(app.state.settings.blockMode) === 'strict';

/** True when the network block belongs to the running session, so it should stay on. */
export function shieldInUse(): boolean {
  return running() !== null && blocksNetwork();
}

/** What to say about it above the views, and whether to offer to remove it. */
export function shieldMessage(): { key: Key; restore: boolean } | null {
  if (job) return { key: job, restore: false };
  if (result) return { key: result, restore: false };
  // A crash or a forced quit left the block on with no session using it.
  return app.shield.osActive && !shieldInUse() ? { key: 'shieldLeftover', restore: true } : null;
}

function report(key: Key): void {
  result = key;
  clearTimeout(resultTimer);
  resultTimer = window.setTimeout(() => {
    result = null;
    draw();
  }, 6000);
  draw();
}

function run(kind: Job, change: () => Promise<ShieldApplyResult>): Promise<ShieldApplyResult> {
  const step = async (): Promise<ShieldApplyResult> => {
    job = kind;
    draw();
    try {
      const res = await change();
      app.shield = res.status;
      onChanged();
      return res;
    } finally {
      job = null;
      draw();
    }
  };
  const next = queue.then(step, step);
  queue = next.catch(() => undefined);
  return next;
}

/** Turn the block on for the running session (Windows asks first) and say so if it failed. */
export async function turnOnShield(plan: ShieldPlan): Promise<void> {
  const res = await run('shieldApplying', () => applyOsShield(plan));
  // Putting blocked windows away still works without administrator rights.
  if (!res.ok) report(res.cancelled ? 'shieldRefused' : 'shieldApplyFailed');
}

export async function shieldForNewSession(presetId: string, now: number, goalMin: number): Promise<void> {
  const preset = app.state.settings.presets.find((p) => p.id === presetId);
  const plan = blocksNetwork() && preset ? sessionShieldPlan(preset, now, goalMin * 60_000) : null;
  if (plan) await turnOnShield(plan);
}

/**
 * Remove the block. At the end of a session it only speaks up when something went wrong; the
 * other times the user asked for it or should know.
 */
export async function removeShield(reason: 'sessionEnd' | 'userRestore' | 'leftover'): Promise<void> {
  const res = await run('shieldClearing', () => clearOsShield());
  if (!res.ok) report(res.cancelled ? 'shieldClearRefused' : 'shieldClearFailed');
  else if (reason !== 'sessionEnd') report('shieldRestored');
}

/** The block to put in place of the one now on, for the session's profile as it is now. */
function narrowedPlan(): ShieldPlan | null {
  const session = running();
  if (!session || !shieldInUse()) return null;
  const preset = app.state.settings.presets.find((p) => p.id === session.presetId);
  if (!preset) return null;
  const leftMs = Math.max(0, session.goalMin * 60_000 - session.focusedMs);
  return shieldPlanAfterTeaching(app.shield, preset, Date.now() + leftMs + SHIELD_PLAN_MARGIN_MS);
}

/**
 * Allowing a site during a session with the network block changes the window check at once, but the
 * hosts file and firewall still block it. Changing them needs administrator rights, so Windows
 * asks again. If the user says no, the block stays as it was until the session ends, and we say so.
 */
export async function narrowShield(): Promise<void> {
  // While Windows is still busy (the question at the start, say), the block it ends up with is only
  // known afterwards: queue the check behind it rather than decide now.
  if (!shieldBusy() && !narrowedPlan()) return;
  const res = await run('shieldUpdating', async () => {
    // Worked out again when its turn comes: a change queued before it may already have done it.
    const plan = narrowedPlan();
    if (!plan) return { ok: true, cancelled: false, message: '', status: app.shield };
    // Nothing left to block: remove it (an empty plan would change nothing).
    return plan.domains.length > 0 || plan.ips.length > 0 ? applyOsShield(plan) : clearOsShield();
  });
  if (!res.ok) report(res.cancelled ? 'shieldUpdateRefused' : 'shieldUpdateFailed');
}
