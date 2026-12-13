import assert from 'node:assert/strict';
import test from 'node:test';
import { react } from '../src/shared/brain.ts';
import { createSession, defaultSettings, evaluateTick, restoreSession, sessionForDisk } from '../src/shared/engine.ts';
import { LANGUAGES } from '../src/shared/i18n.ts';
import {
  buildShieldPlan,
  isProtectedDomain,
  isProtectedProcess,
  restoredSessionShieldPlan,
  sessionShieldPlan,
  SHIELD_PLAN_MARGIN_MS,
  shieldPlanAfterTeaching,
  validateIpOrCidr,
} from '../src/shared/shield.ts';
import { defaultPresets, teachPreset } from '../src/shared/match.ts';
import type { ShieldPlan, ShieldStatus } from '../src/shared/types.ts';

test('validates public IPv4, IPv6, and safe CIDR blocks', () => {
  const v4 = validateIpOrCidr('198.51.100.42');
  assert.equal(v4.ok, true);
  if (v4.ok) {
    assert.equal(v4.normalized, '198.51.100.42');
    assert.equal(v4.family, 'v4');
    assert.equal(v4.isCidr, false);
  }

  const cidr4 = validateIpOrCidr('203.0.113.0/24');
  assert.equal(cidr4.ok, true);
  if (cidr4.ok) {
    assert.equal(cidr4.normalized, '203.0.113.0/24');
    assert.equal(cidr4.isCidr, true);
  }

  const v6 = validateIpOrCidr('2001:db8::1');
  assert.equal(v6.ok, true);
  if (v6.ok) assert.equal(v6.family, 'v6');

  const cidr6 = validateIpOrCidr('2001:db8::/32');
  assert.equal(cidr6.ok, true);
});

test('unconditionally rejects localhost, private LAN routers, broadcast, and overly broad CIDRs', () => {
  for (const bad of [
    '127.0.0.1',
    '127.0.0.0/8',
    '192.168.1.1',
    '192.168.0.0/16',
    '10.0.0.1',
    '172.16.0.1',
    '169.254.1.1',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::1',
    '::',
    'fe80::1',
    'fc00::1',
  ]) {
    const res = validateIpOrCidr(bad);
    assert.equal(res.ok, false, `Expected ${bad} to be rejected`);
    if (!res.ok) assert.equal(res.reason, 'protected_local');
  }

  const broad4 = validateIpOrCidr('198.51.100.0/4');
  assert.equal(broad4.ok, false);
  if (!broad4.ok) assert.equal(broad4.reason, 'too_broad');

  const broad6 = validateIpOrCidr('2001:db8::/16');
  assert.equal(broad6.ok, false);
  if (!broad6.ok) assert.equal(broad6.reason, 'too_broad');

  for (const garbage of ['', 'not-an-ip', '999.1.1.1', '1.2.3.4/99', '1.2.3.4; rm -rf /']) {
    const res = validateIpOrCidr(garbage);
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, 'invalid');
  }
});

test('protects critical Windows system processes and local connectivity domains', () => {
  assert.equal(isProtectedProcess('explorer.exe'), true);
  assert.equal(isProtectedProcess('TASKMGR.EXE'), true);
  assert.equal(isProtectedProcess('svchost.exe'), true);
  assert.equal(isProtectedProcess('pop-out-windows.exe'), true);
  assert.equal(isProtectedProcess('steam.exe'), false);
  assert.equal(isProtectedProcess('discord.exe'), false);

  assert.equal(isProtectedDomain('localhost'), true);
  assert.equal(isProtectedDomain('msftconnecttest.com'), true);
  assert.equal(isProtectedDomain('my-server.local'), true);
  assert.equal(isProtectedDomain('youtube.com'), false);
});

test('builds safe ShieldPlan expanding known sites and filtering unsafe entries', () => {
  const preset = defaultPresets('en')[0];
  preset.blockedKeywords.push('marca.com', 'explorer.exe', 'localhost', '203.0.113.55');
  preset.blockedIps = ['198.51.100.10', '192.168.1.1', '203.0.113.0/24'];

  const plan = buildShieldPlan(preset, 999_999);
  assert.ok(plan.domains.includes('youtube.com'));
  assert.ok(plan.domains.includes('www.youtube.com'));
  assert.ok(plan.domains.includes('marca.com'));
  assert.ok(plan.domains.includes('www.marca.com'));
  assert.ok(!plan.domains.includes('localhost'));

  assert.ok(plan.ips.includes('198.51.100.10'));
  assert.ok(plan.ips.includes('203.0.113.55'));
  assert.ok(plan.ips.includes('203.0.113.0/24'));
  assert.ok(!plan.ips.includes('192.168.1.1'));

  assert.ok(plan.blockedApps.includes('steam.exe'));
  assert.ok(!plan.blockedApps.includes('explorer.exe'));
});

test('engine emits shieldIntercept only for explicitly blocked targets when shield is active', () => {
  const settings = defaultSettings('en');
  settings.blockMode = 'shield';
  const session = createSession(settings.presets[0].id, 'Ship Focus Shield', 25, 1000);

  // Blocked distraction app -> intercepted immediately
  const blockedRes = evaluateTick(
    session,
    settings,
    {
      processName: 'Steam.exe',
      windowTitle: 'Steam',
      exePath: '',
      isSelf: false,
      idleSeconds: 0,
      timestamp: 2000,
    },
    2000,
  );
  assert.ok(blockedRes.shieldIntercept);
  assert.equal(blockedRes.shieldIntercept.processName, 'Steam.exe');
  assert.equal(blockedRes.shieldIntercept.isBrowser, false);

  // Unlisted utility app (Calculator) -> pauses timer, does NOT aggressively intercept
  const utilRes = evaluateTick(
    session,
    settings,
    {
      processName: 'CalculatorApp.exe',
      windowTitle: 'Calculator',
      exePath: '',
      isSelf: false,
      idleSeconds: 0,
      timestamp: 3000,
    },
    3000,
  );
  assert.equal(utilRes.session.status, 'distracted');
  assert.equal(utilRes.shieldIntercept, null);

  // Gentle nudge mode -> never intercepts windows
  settings.blockMode = 'nudge';
  const nudgeRes = evaluateTick(
    session,
    settings,
    {
      processName: 'Steam.exe',
      windowTitle: 'Steam',
      exePath: '',
      isSelf: false,
      idleSeconds: 0,
      timestamp: 4000,
    },
    4000,
  );
  assert.equal(nudgeRes.shieldIntercept, null);
});

test('companion brain produces clean blocked messages in all 5 languages', () => {
  for (const info of LANGUAGES) {
    const res = react({ kind: 'blocked', target: 'Steam', task: 'Deep Work' }, info.code, () => 0);
    assert.ok(res.text.length > 5);
    assert.ok(!res.text.includes('{'), `Unreplaced placeholder in ${info.code}: ${res.text}`);
    assert.equal(res.allowTarget, 'Steam');
  }
});

test('a Strict session picked back up after Quit turns its network block back on', () => {
  const [project] = defaultPresets('en');
  const t0 = 1_000_000;
  // Quit 10 minutes into a 25-minute Strict session: saved with the block on, then Quit removed
  // it. Opened again 5 minutes later.
  const running = { ...createSession('project', 'Ship it', 25, t0, project), focusedMs: 10 * 60_000, lastTick: t0 + 10 * 60_000 };
  const saved = JSON.parse(JSON.stringify(sessionForDisk(running, true)));
  const now = t0 + 15 * 60_000;
  const { session } = restoreSession(saved, now);
  assert.ok(session);

  const plan = restoredSessionShieldPlan(session, 'strict', false, project, now);
  assert.ok(plan, 'the block goes back on');
  assert.ok(plan.domains.includes('youtube.com'));
  // Valid until the 15 minutes still to go, plus the usual margin.
  assert.equal(plan.expiresAtMs, now + 15 * 60_000 + SHIELD_PLAN_MARGIN_MS);

  // A paused session keeps its block too, as it does on a normal break.
  assert.ok(restoredSessionShieldPlan({ ...session, status: 'paused' }, 'strict', false, project, now));

  // Nothing to do: the block survived (crash, restart), another mode, no session, goal reached,
  // a finished session, or a preset with nothing to block.
  assert.equal(restoredSessionShieldPlan(session, 'strict', true, project, now), null);
  assert.equal(restoredSessionShieldPlan(session, 'shield', false, project, now), null);
  assert.equal(restoredSessionShieldPlan(session, 'nudge', false, project, now), null);
  assert.equal(restoredSessionShieldPlan(null, 'strict', false, project, now), null);
  assert.equal(restoredSessionShieldPlan({ ...session, focusedMs: 25 * 60_000 }, 'strict', false, project, now), null);
  assert.equal(restoredSessionShieldPlan({ ...session, done: true }, 'strict', false, project, now), null);
  const nothingBlocked = { ...project, blockedKeywords: ['solitaire.exe'], blockedIps: [] };
  assert.equal(restoredSessionShieldPlan(session, 'strict', false, nothingBlocked, now), null);
  assert.equal(restoredSessionShieldPlan(session, 'strict', false, undefined, now), null);
});

test('a resumed Strict session asks again only if its block was on when it was saved', () => {
  const [project] = defaultPresets('en');
  const t0 = 1_000_000;
  const running = { ...createSession('project', 'Ship it', 25, t0, project), focusedMs: 10 * 60_000, lastTick: t0 + 10 * 60_000 };
  const now = t0 + 15 * 60_000;
  const resumed = (networkBlockOn: boolean) =>
    restoreSession(JSON.parse(JSON.stringify(sessionForDisk(running, networkBlockOn))), now).session;

  // The user declined Windows' prompt at the start, or removed the block ("Restore all blocks"):
  // every launch within the hour would ask again otherwise.
  assert.equal(restoredSessionShieldPlan(resumed(false), 'strict', false, project, now), null);
  // A session file from before this was saved: no surprise prompt either.
  assert.equal(restoredSessionShieldPlan(running, 'strict', false, project, now), null);
  assert.ok(restoredSessionShieldPlan(resumed(true), 'strict', false, project, now));
});

/** The network block Windows reports after applying `plan` (Rust writes IPv6 in its short form). */
function installedFrom(plan: ShieldPlan, ips = plan.ips): ShieldStatus {
  return {
    osActive: true,
    domainsCount: plan.domains.length,
    ipsCount: ips.length,
    domains: [...plan.domains],
    ips: [...ips],
    expiresAtMs: plan.expiresAtMs,
    staleRecovery: false,
    isElevated: false,
  };
}

// CODEX-20 (PR #20): "Always allow" or "It's work" during a Network Block session changed the
// preset, and the window check let YouTube through, but youtube.com stayed in the hosts file
// until the session ended.
test('allowing a site during a Network Block session takes it out of the installed block, and only it', () => {
  const project = { ...defaultPresets('en')[0], blockedIps: ['2001:0db8::1', '198.51.100.14'] };
  const plan = sessionShieldPlan(project, 1_000, 25 * 60_000)!;
  assert.ok(plan.domains.includes('youtube.com') && plan.domains.includes('discord.com'));
  const installed = installedFrom(plan, ['198.51.100.14', '2001:db8::1']);

  // Nothing taught: nothing to change, so Windows isn't asked.
  assert.equal(shieldPlanAfterTeaching(installed, project, 99), null);

  // "Always allow" YouTube: its domains leave the block, everything else stays.
  const youtubeOk = teachPreset(project, { apps: [], sites: ['youtube'] }, 'allow');
  const next = shieldPlanAfterTeaching(installed, youtubeOk, 99)!;
  assert.deepEqual(
    next.domains,
    plan.domains.filter((d) => !['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(d)),
  );
  assert.ok(next.domains.includes('reddit.com'));
  // The same IPs, even though the app and Windows spell the IPv6 one differently.
  assert.deepEqual(next.ips, ['198.51.100.14', '2001:db8::1']);
  assert.equal(next.expiresAtMs, plan.expiresAtMs, 'keeps the end it was given');

  // "It's work" for the Discord app: discord.com was blocked because of discord.exe.
  const discordOk = teachPreset(project, { apps: ['discord.exe'], sites: [] }, 'allow');
  assert.ok(!shieldPlanAfterTeaching(installed, discordOk, 99)!.domains.includes('discord.com'));

  // Taught to block something new: never added during the session (no admin prompt for it).
  const xBlocked = teachPreset(project, { apps: [], sites: ['x.com'] }, 'block');
  assert.equal(shieldPlanAfterTeaching(installed, xBlocked, 99), null);

  // Already narrowed (an earlier change did it): nothing more to do.
  assert.equal(shieldPlanAfterTeaching(installedFrom(next), youtubeOk, 99), null);

  // No block on (declined at Start, or removed): nothing to change.
  assert.equal(shieldPlanAfterTeaching({ ...installed, osActive: false }, youtubeOk, 99), null);

  // Everything allowed: an empty plan, which means remove the block.
  const allOk = { ...project, blockedKeywords: [], blockedIps: [] };
  const none = shieldPlanAfterTeaching(installed, allOk, 99)!;
  assert.deepEqual([none.domains, none.ips], [[], []]);

  // An entry that can't be compared stays blocked; an unknown end gets the fallback.
  const odd = { ...installedFrom(plan, ['::ffff:198.51.100.7']), expiresAtMs: null };
  const kept = shieldPlanAfterTeaching(odd, youtubeOk, 99)!;
  assert.deepEqual(kept.ips, ['::ffff:198.51.100.7']);
  assert.equal(kept.expiresAtMs, 99);
});

