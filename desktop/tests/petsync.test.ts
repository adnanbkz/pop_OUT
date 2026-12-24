import assert from 'node:assert/strict';
import test from 'node:test';
import { createPetSyncer, fmtClock, petSyncKey, petTimer, timerLeftMs } from '../src/shared/petsync.ts';
import type { Pet } from '../../pets/player.ts';
import type { ActiveWindow, DesktopPetState, Session } from '../src/shared/types.ts';
import { createSession, defaultSettings, evaluateTick, liveFocusedMs } from './core.ts';

const t0 = 1_700_000_000_000;
const code: ActiveWindow = {
  processName: 'Code.exe',
  windowTitle: 'main.rs - Visual Studio Code',
  exePath: '',
  isSelf: false,
  idleSeconds: 0,
  timestamp: t0,
};

/** As bubbles.ts asks for it. */
const timerOf = (session: Session | null, now: number) => petTimer(session, session ? liveFocusedMs(session, now, 5) : 0, now);

function pet(id: string, url = `art/${id}.png`): Pet {
  return { id, name: id, builtin: false, sheet: { url, columns: 4, rows: 5, pixelated: false }, clips: {} };
}

function snapshot(session: Session | null, now: number, over: Partial<DesktopPetState> = {}): DesktopPetState {
  return {
    visible: true,
    petId: 'pip',
    clip: 'idle',
    lang: 'en',
    theme: 'obsidian',
    corner: 'bottom-right',
    petSize: 'sm',
    petPosition: null,
    status: session?.status ?? 'ready',
    timer: timerOf(session, now),
    hasSession: Boolean(session && !session.done),
    isPaused: false,
    soundEnabled: true,
    ...over,
  };
}

test('during focus the pet snapshot stays the same second after second (no sync per second)', () => {
  const settings = defaultSettings('en');
  const s = evaluateTick(createSession('project', 'Report', 25, t0), settings, code, t0).session;
  assert.equal(s.status, 'focus');
  const keys = new Set<string>();
  for (let i = 0; i < 60; i++) keys.add(petSyncKey(snapshot(s, t0 + 300 + i * 1000)));
  assert.equal(keys.size, 1, 'one minute of focus, one snapshot');
  const timer = timerOf(s, t0 + 10_000)!;
  assert.ok(timer.endsAt);
  assert.equal(fmtClock(timerLeftMs(timer, t0 + 10_000)), '24:50', 'the pet counts down by itself');
});

test('the pet clock freezes off track and the snapshot changes only when the status does', () => {
  const settings = defaultSettings('en');
  let s = evaluateTick(createSession('project', 'Report', 25, t0), settings, code, t0).session;
  s = evaluateTick(s, settings, { ...code, processName: 'Discord.exe', windowTitle: '#general - Discord' }, t0 + 60_000)
    .session;
  assert.equal(s.status, 'distracted');
  const a = snapshot(s, t0 + 61_000);
  const b = snapshot(s, t0 + 90_000);
  assert.equal(a.timer?.endsAt, null);
  assert.equal(a.timer?.leftMs, 24 * 60_000);
  assert.equal(petSyncKey(a), petSyncKey(b));
  assert.equal(timerOf(null, t0), null);
  assert.equal(timerOf({ ...s, done: true }, t0), null);
});

test('the pet image is sent once, then only when the pet changes', () => {
  const sent: DesktopPetState[] = [];
  const sync = createPetSyncer((st) => sent.push(st));
  const big = pet('kitsune', `data:image/png;base64,${'A'.repeat(200_000)}`);
  const s0 = snapshot(null, t0, { petId: 'kitsune' });

  assert.equal(sync.push(s0, big), true);
  assert.ok(sent[0].pet, 'first sync carries the image');
  assert.equal(sync.push(s0, big), false, 'nothing changed: nothing sent');
  assert.equal(sync.push({ ...s0, clip: 'look' }, big), true);
  assert.equal(sent[1].pet, undefined, 'a new clip does not resend the image');
  assert.ok(JSON.stringify(sent[1]).length < 1_000);

  // Re-importing a different image under the same id resends it.
  const redrawn = pet('kitsune', `data:image/png;base64,${'B'.repeat(200_000)}`);
  sync.push({ ...s0, clip: 'look' }, redrawn);
  assert.equal(sent[2].pet, redrawn);

  // The pet page reloaded: everything again, image included.
  sync.reset();
  sync.push({ ...s0, clip: 'look' }, redrawn);
  assert.equal(sent[3].pet, redrawn);
  assert.equal(sent.length, 4);
});
