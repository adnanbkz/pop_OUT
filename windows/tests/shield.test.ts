import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
import './voices.ts';

test('validates public IPv4, IPv6, and safe CIDR blocks', () => {
  const v4 = validateIpOrCidr('9.9.9.9');
  assert.equal(v4.ok, true);
  if (v4.ok) {
    assert.equal(v4.normalized, '9.9.9.9');
    assert.equal(v4.family, 'v4');
    assert.equal(v4.isCidr, false);
  }

  const cidr4 = validateIpOrCidr('1.1.1.0/24');
  assert.equal(cidr4.ok, true);
  if (cidr4.ok) {
    assert.equal(cidr4.normalized, '1.1.1.0/24');
    assert.equal(cidr4.isCidr, true);
  }

  const v6 = validateIpOrCidr('2606:4700::1111');
  assert.equal(v6.ok, true);
  if (v6.ok) assert.equal(v6.family, 'v6');

  const cidr6 = validateIpOrCidr('2606:4700::/32');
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

// The same table as in windows/src-tauri/src/platform/shield.rs: what the app accepts and what the
// admin helper accepts must never drift apart. Change both together (the test below checks it).
const IP_CASES = `
8.8.8.8 -> ok
8.8.8.8/32 -> ok
1.1.1.0/24 -> ok
8.8.8.8/24 -> ok
8.0.0.0/8 -> ok
11.0.0.0/8 -> ok
100.0.0.0/10 -> ok
100.128.0.0/9 -> ok
169.255.0.0/16 -> ok
172.0.0.0/12 -> ok
172.15.255.255 -> ok
172.32.0.0/11 -> ok
192.0.3.0/24 -> ok
192.160.0.0/13 -> ok
192.169.0.0/16 -> ok
198.20.0.0/16 -> ok
203.0.114.0/24 -> ok
223.0.0.0/8 -> ok
2606:4700:4700::1111 -> ok
2606:4700:4700::1111/128 -> ok
2606:4700::/32 -> ok
2001:4860:4860::8888/48 -> ok
2001:DB7::/32 -> ok
2001:db9::/32 -> ok
3fff:1000::/32 -> ok
0.0.0.0 -> protected_local
0.0.0.0/8 -> protected_local
10.0.0.1 -> protected_local
10.0.0.0/8 -> protected_local
10.255.255.255/9 -> protected_local
100.64.0.1 -> protected_local
100.0.0.0/8 -> protected_local
100.0.0.0/9 -> protected_local
127.0.0.1 -> protected_local
127.0.0.0/8 -> protected_local
169.254.1.1 -> protected_local
169.0.0.0/8 -> protected_local
169.255.0.0/15 -> protected_local
172.16.0.1 -> protected_local
172.31.255.255 -> protected_local
172.0.0.0/8 -> protected_local
172.200.1.1/8 -> protected_local
172.0.0.0/11 -> protected_local
192.168.1.1 -> protected_local
192.168.0.0/16 -> protected_local
192.0.0.0/8 -> protected_local
192.160.0.0/11 -> protected_local
192.160.0.0/12 -> protected_local
192.169.0.0/15 -> protected_local
192.0.0.8 -> protected_local
192.0.2.1 -> protected_local
192.0.0.0/22 -> protected_local
198.18.0.0/15 -> protected_local
198.16.0.0/14 -> protected_local
198.51.100.14 -> protected_local
198.0.0.0/8 -> protected_local
203.0.113.0/24 -> protected_local
203.0.112.0/22 -> protected_local
224.0.0.1 -> protected_local
239.0.0.0/8 -> protected_local
240.0.0.0/8 -> protected_local
255.255.255.255 -> protected_local
:: -> protected_local
::1 -> protected_local
::/32 -> protected_local
::/96 -> protected_local
::ffff:808:808 -> protected_local
::ffff:c0a8:101 -> protected_local
::ffff:0:0/96 -> protected_local
64:ff9b::a00:1 -> protected_local
fc00::1 -> protected_local
fc00::/32 -> protected_local
fd12:3456::/48 -> protected_local
fe80::1 -> protected_local
fe80::/64 -> protected_local
febf::1 -> protected_local
ff02::1 -> protected_local
ff00::/32 -> protected_local
2001:db8::1 -> protected_local
2001:0DB8::/32 -> protected_local
3fff::1 -> protected_local
3fff:fff::/32 -> protected_local
0.0.0.0/0 -> too_broad
0.0.0.0/1 -> too_broad
128.0.0.0/1 -> too_broad
160.0.0.0/3 -> too_broad
8.0.0.0/7 -> too_broad
198.51.100.0/4 -> too_broad
::/0 -> too_broad
::/1 -> too_broad
2000::/3 -> too_broad
2001:db8::/16 -> too_broad
2606:4700::/31 -> too_broad
8.8.8.8/33 -> invalid
8.8.8.8/256 -> invalid
8.8.8.8/-1 -> invalid
8.8.8.0/+24 -> invalid
8.8.8.0/0024 -> invalid
8.8.8.0/ -> invalid
8.8.8.0/24/24 -> invalid
08.8.8.8 -> invalid
8.8.8 -> invalid
256.1.1.1 -> invalid
1.1.1.1,9.9.9.9 -> invalid
1.1.1.1-9.9.9.9 -> invalid
2606:4700::/129 -> invalid
2606:4700::1::1 -> invalid
::ffff:192.168.1.1 -> invalid
2001:4860::8.8.8.8 -> invalid
fe80::1%eth0 -> invalid
any -> invalid
LocalSubnet -> invalid
example.com -> invalid
1.2.3.4; whoami -> invalid
`;

test('IP rules match the table shared with the Rust helper', () => {
  for (const line of IP_CASES.trim().split('\n')) {
    const [input, verdict] = line.split(' -> ');
    const res = validateIpOrCidr(input);
    assert.equal(res.ok ? 'ok' : res.reason, verdict, input);
  }

  const rust = readFileSync(new URL('../src-tauri/src/platform/shield.rs', import.meta.url), 'utf8');
  assert.ok(rust.replaceAll('\r\n', '\n').includes(`r#"${IP_CASES}"#`), 'both suites hold the same table');
});

test('unsafe or damaged IP entries saved earlier are skipped, and the good ones still work', () => {
  const preset = defaultPresets('en')[0];
  // Ranges older versions accepted, and values only a damaged or hand-edited state.json can hold.
  const saved: unknown[] = ['192.0.0.0/8', '172.0.0.0/8', '::/1', '', null, 42, {}, '8.8.8.0/24'];
  preset.blockedIps = saved as string[];
  preset.blockedKeywords.push('169.0.0.0/8', '1.1.1.1');
  assert.deepEqual(buildShieldPlan(preset, 1).ips, ['1.1.1.1', '8.8.8.0/24']);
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
  preset.blockedKeywords.push('marca.com', 'explorer.exe', 'localhost', '1.1.1.55');
  preset.blockedIps = ['9.9.9.10', '192.168.1.1', '1.1.1.0/24'];

  const plan = buildShieldPlan(preset, 999_999);
  assert.ok(plan.domains.includes('youtube.com'));
  assert.ok(plan.domains.includes('www.youtube.com'));
  assert.ok(plan.domains.includes('marca.com'));
  assert.ok(plan.domains.includes('www.marca.com'));
  assert.ok(!plan.domains.includes('localhost'));

  assert.ok(plan.ips.includes('9.9.9.10'));
  assert.ok(plan.ips.includes('1.1.1.55'));
  assert.ok(plan.ips.includes('1.1.1.0/24'));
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
    const res = react({ kind: 'blocked', target: 'Steam', task: 'Deep Work' }, info.code);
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
  const project = { ...defaultPresets('en')[0], blockedIps: ['2606:0047::1', '9.9.9.14'] };
  const plan = sessionShieldPlan(project, 1_000, 25 * 60_000)!;
  assert.ok(plan.domains.includes('youtube.com') && plan.domains.includes('discord.com'));
  const installed = installedFrom(plan, ['2606:47::1', '9.9.9.14']);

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
  assert.deepEqual(next.ips, ['2606:47::1', '9.9.9.14']);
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

