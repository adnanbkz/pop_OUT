import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession, defaultSettings, evaluateTick } from '../src/shared/engine.ts';
import { createPetSyncer, fmtClock, petSyncKey, petTimer, timerLeftMs } from '../src/shared/petsync.ts';
import type { ActiveWindow, DesktopPetState, Session, StoredPet } from '../src/shared/types.ts';

const t0 = 1_700_000_000_000;
const code: ActiveWindow = {
  processName: 'Code.exe',
  windowTitle: 'main.rs - Visual Studio Code',
  exePath: '',
  isSelf: false,
  idleSeconds: 0,
  timestamp: t0,
};

function pet(id: string, sheetUrl = `pets/${id}/sprites.png`): StoredPet {
  return {
    manifest: {
      format: 1,
      id,
      name: id,
      sheet: 'sprites.png',
      frameWidth: 256,
      frameHeight: 256,
      frames: 4,
      fps: 6,
      rows: { idle: 0, happy: 1, alert: 2, annoyed: 3, celebrate: 4 },
    },
    sheetUrl,
    builtin: false,
  };
}

function snapshot(session: Session | null, now: number, over: Partial<DesktopPetState> = {}): DesktopPetState {
  return {
    visible: true,
    petId: 'pip',
    mood: 'happy',
    lang: 'en',
    theme: 'obsidian',
    corner: 'bottom-right',
    petSize: 'sm',
    petPosition: null,
    status: session?.status ?? 'ready',
    timer: petTimer(session, now, 5),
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
  const timer = petTimer(s, t0 + 10_000, 5)!;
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
  assert.equal(petTimer(null, t0, 5), null);
  assert.equal(petTimer({ ...s, done: true }, t0, 5), null);
});

test('the pet image is sent once, then only when the pet changes', () => {
  const sent: DesktopPetState[] = [];
  const sync = createPetSyncer((st) => sent.push(st));
  const big = pet('kitsune', `data:image/png;base64,${'A'.repeat(200_000)}`);
  const s0 = snapshot(null, t0, { petId: 'kitsune' });

  assert.equal(sync.push(s0, big), true);
  assert.ok(sent[0].pet, 'first sync carries the image');
  assert.equal(sync.push(s0, big), false, 'nothing changed: nothing sent');
  assert.equal(sync.push({ ...s0, mood: 'alert' }, big), true);
  assert.equal(sent[1].pet, undefined, 'a mood change does not resend the image');
  assert.ok(JSON.stringify(sent[1]).length < 1_000);

  // Re-importing a different image under the same id resends it.
  const redrawn = pet('kitsune', `data:image/png;base64,${'B'.repeat(200_000)}`);
  sync.push({ ...s0, mood: 'alert' }, redrawn);
  assert.equal(sent[2].pet, redrawn);

  // The pet page reloaded: everything again, image included.
  sync.reset();
  sync.push({ ...s0, mood: 'alert' }, redrawn);
  assert.equal(sent[3].pet, redrawn);
  assert.equal(sent.length, 4);
});
