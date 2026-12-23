// Safe, deterministic Focus Shield validator and plan builder.
// Enforces hard safety guardrails so pop_OUT can NEVER block Windows core
// processes, localhost, private LAN routers, any IP range that contains them, or overly broad IP masks.
import type { BlockMode, Preset, Session, ShieldPlan, ShieldStatus } from './types.ts';
import { normalizeEntry, normalizeProcess } from './match.ts';

/** Critical Windows / self processes that pop_OUT unconditionally refuses to minimize, close, or block. */
export const PROTECTED_PROCESSES = new Set([
  'explorer.exe',
  'taskmgr.exe',
  'svchost.exe',
  'csrss.exe',
  'winlogon.exe',
  'lsass.exe',
  'dwm.exe',
  'services.exe',
  'smss.exe',
  'wininit.exe',
  'system',
  'registry',
  'conhost.exe',
  'control.exe',
  'mmc.exe',
  'regedit.exe',
  'shellexperiencehost.exe',
  'startmenuexperiencehost.exe',
  'searchhost.exe',
  'lockapp.exe',
  'logonui.exe',
  'pop-out-windows.exe',
  'pop_out.exe',
]);

/** Critical local / OS connectivity domains that must never be written to the Windows hosts file. */
export const PROTECTED_DOMAINS = new Set([
  'localhost',
  'localhost.localdomain',
  'local',
  'msftconnecttest.com',
  'www.msftconnecttest.com',
  'msftncsi.com',
  'www.msftncsi.com',
  'windowsupdate.com',
  'update.microsoft.com',
]);

/** Maps popular preset keywords to their real domains for clean hosts-file blocking. */
const KEYWORD_DOMAIN_MAP: Record<string, string[]> = {
  youtube: ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'],
  'youtube.com': ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'],
  'youtu.be': ['youtu.be', 'youtube.com', 'www.youtube.com'],
  tiktok: ['tiktok.com', 'www.tiktok.com', 'm.tiktok.com'],
  'tiktok.com': ['tiktok.com', 'www.tiktok.com', 'm.tiktok.com'],
  instagram: ['instagram.com', 'www.instagram.com'],
  'instagram.com': ['instagram.com', 'www.instagram.com'],
  reddit: ['reddit.com', 'www.reddit.com', 'old.reddit.com'],
  'reddit.com': ['reddit.com', 'www.reddit.com', 'old.reddit.com'],
  netflix: ['netflix.com', 'www.netflix.com'],
  'netflix.com': ['netflix.com', 'www.netflix.com'],
  twitch: ['twitch.tv', 'www.twitch.tv', 'm.twitch.tv'],
  'twitch.tv': ['twitch.tv', 'www.twitch.tv', 'm.twitch.tv'],
  'x.com': ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'],
  twitter: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'],
  'twitter.com': ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'],
  facebook: ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.com'],
  'facebook.com': ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.com'],
  'prime video': ['primevideo.com', 'www.primevideo.com'],
  'disney+': ['disneyplus.com', 'www.disneyplus.com'],
  discord: ['discord.com', 'www.discord.com'],
  'discord.exe': ['discord.com', 'www.discord.com'],
  whatsapp: ['web.whatsapp.com'],
  'whatsapp.exe': ['web.whatsapp.com'],
  telegram: ['web.telegram.org'],
  'telegram.exe': ['web.telegram.org'],
  steam: ['store.steampowered.com', 'steamcommunity.com'],
  'steam.exe': ['store.steampowered.com', 'steamcommunity.com'],
  epicgames: ['store.epicgames.com'],
  'epic games': ['store.epicgames.com'],
  'epicgameslauncher.exe': ['store.epicgames.com'],
  roblox: ['roblox.com', 'www.roblox.com'],
  'robloxplayerbeta.exe': ['roblox.com', 'www.roblox.com'],
  spotify: ['open.spotify.com'],
  'spotify.exe': ['open.spotify.com'],
};

const HOSTNAME_RE =
  /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

export function isProtectedProcess(proc: string): boolean {
  return PROTECTED_PROCESSES.has(normalizeProcess(proc));
}

export function isProtectedDomain(domain: string): boolean {
  const clean = normalizeEntry(domain);
  return !clean || PROTECTED_DOMAINS.has(clean) || clean.endsWith('.local') || clean.endsWith('.localhost');
}

export type IpValidationResult =
  | { ok: true; normalized: string; family: 'v4' | 'v6'; isCidr: boolean }
  | { ok: false; reason: 'invalid' | 'protected_local' | 'too_broad' };

function parseIpv4(addr: string): Ipv4 | null {
  const parts = addr.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    if (p.length > 1 && p.startsWith('0')) return null;
    const n = Number(p);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

type Ipv4 = [number, number, number, number];

/** IPv4 ranges the block must never touch: first address and prefix. Same list as in shield.rs. */
const RESERVED_IPV4: [Ipv4, number][] = [
  [[0, 0, 0, 0], 8], // unspecified
  [[10, 0, 0, 0], 8], // private LAN
  [[100, 64, 0, 0], 10], // carrier-grade NAT
  [[127, 0, 0, 0], 8], // loopback
  [[169, 254, 0, 0], 16], // link-local
  [[172, 16, 0, 0], 12], // private LAN
  [[192, 0, 0, 0], 24], // IETF protocols
  [[192, 0, 2, 0], 24], // documentation
  [[192, 168, 0, 0], 16], // private LAN
  [[198, 18, 0, 0], 15], // benchmarking
  [[198, 51, 100, 0], 24], // documentation
  [[203, 0, 113, 0], 24], // documentation
  [[224, 0, 0, 0], 3], // multicast, reserved, broadcast
];

/** First and last address of a range, whichever address inside it was typed. */
function ipv4Range([a, b, c, d]: Ipv4, prefix: number): [number, number] {
  const size = 2 ** (32 - prefix);
  const ip = a * 2 ** 24 + b * 2 ** 16 + c * 2 ** 8 + d;
  const first = ip - (ip % size);
  return [first, first + size - 1];
}

/**
 * Looks at the whole range, not only the typed address: 192.0.0.0/8 starts on a public address
 * but holds every 192.168.x.x home router.
 */
function touchesReservedIpv4(ip: Ipv4, prefix: number): boolean {
  const [first, last] = ipv4Range(ip, prefix);
  return RESERVED_IPV4.some(([base, basePrefix]) => {
    const [reservedFirst, reservedLast] = ipv4Range(base, basePrefix);
    return first <= reservedLast && reservedFirst <= last;
  });
}

function expandIpv6(addr: string): number[] | null {
  if (!addr || !addr.includes(':')) return null;
  const lower = addr.toLowerCase();
  if (/[^0-9a-f:]/.test(lower)) return null;
  const halves = lower.split('::');
  if (halves.length > 2) return null;

  const parseGroups = (seg: string): number[] | null => {
    if (!seg) return [];
    const parts = seg.split(':');
    const out: number[] = [];
    for (const p of parts) {
      if (!/^[0-9a-f]{1,4}$/.test(p)) return null;
      out.push(parseInt(p, 16));
    }
    return out;
  };

  const left = parseGroups(halves[0]);
  const right = halves.length === 2 ? parseGroups(halves[1]) : [];
  if (!left || !right) return null;

  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...Array<number>(missing).fill(0), ...right];
}

/**
 * The public IPv6 internet is 2000::/3. Loopback, private (fc00::/7), link-local, multicast and
 * IPv4-mapped addresses are all outside it; only the documentation ranges are inside. Ranges
 * wider than /32 are refused before this, so the first 32 bits decide for the whole range.
 */
function touchesReservedIpv6([a, b]: number[]): boolean {
  const isPublic = (a & 0xe000) === 0x2000;
  const isDocumentation = (a === 0x2001 && b === 0x0db8) || (a === 0x3fff && b < 0x1000);
  return !isPublic || isDocumentation;
}

/**
 * Validate a single IPv4, IPv6, or CIDR target (e.g. "9.9.9.9", "1.1.1.0/24", "2606:4700::1111").
 * Unconditionally rejects overly broad CIDR masks, and any range that holds even one localhost,
 * private LAN, multicast or other reserved address. The Rust helper applies the same rules.
 */
export function validateIpOrCidr(raw: string): IpValidationResult {
  // Saved lists come from a file: a damaged one can hold anything, not only text.
  if (typeof raw !== 'string') return { ok: false, reason: 'invalid' };
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || /\s/.test(trimmed)) return { ok: false, reason: 'invalid' };

  const slashIdx = trimmed.indexOf('/');
  const addrPart = slashIdx >= 0 ? trimmed.slice(0, slashIdx) : trimmed;
  const maskPart = slashIdx >= 0 ? trimmed.slice(slashIdx + 1) : null;
  if (maskPart !== null && !/^\d{1,3}$/.test(maskPart)) {
    return { ok: false, reason: 'invalid' };
  }
  const isCidr = maskPart !== null;

  const v4 = parseIpv4(addrPart);
  if (v4) {
    const prefix = isCidr ? Number(maskPart) : 32;
    if (prefix > 32) return { ok: false, reason: 'invalid' };
    if (prefix < 8) return { ok: false, reason: 'too_broad' };
    if (touchesReservedIpv4(v4, prefix)) return { ok: false, reason: 'protected_local' };
    const addr = v4.join('.');
    return { ok: true, normalized: isCidr ? `${addr}/${prefix}` : addr, family: 'v4', isCidr };
  }

  const v6 = expandIpv6(addrPart);
  if (v6) {
    const prefix = isCidr ? Number(maskPart) : 128;
    if (prefix > 128) return { ok: false, reason: 'invalid' };
    if (prefix < 32) return { ok: false, reason: 'too_broad' };
    if (touchesReservedIpv6(v6)) return { ok: false, reason: 'protected_local' };
    return { ok: true, normalized: isCidr ? `${addrPart}/${prefix}` : addrPart, family: 'v6', isCidr };
  }

  return { ok: false, reason: 'invalid' };
}

/** Expand a preset's blockedKeywords into safe, valid domains for Windows hosts-file blocking. */
export function extractBlockDomains(blockedKeywords: string[]): string[] {
  const out = new Set<string>();
  for (const raw of blockedKeywords) {
    const clean = normalizeEntry(raw);
    if (!clean) continue;

    const mapped = KEYWORD_DOMAIN_MAP[clean];
    if (mapped) {
      for (const d of mapped) {
        if (!isProtectedDomain(d) && HOSTNAME_RE.test(d)) out.add(d);
      }
      continue;
    }

    // Ignore Windows executables like "discord.exe" unless mapped above
    if (clean.endsWith('.exe')) continue;

    // Strip any path or port if user pasted "example.com/feed"
    const host = clean.split(/[/?#:]/)[0];
    if (HOSTNAME_RE.test(host) && !isProtectedDomain(host)) {
      out.add(host);
      // For apex domains like "marca.com", also cover "www.marca.com"
      if (host.split('.').length === 2 && !host.startsWith('www.')) {
        out.add(`www.${host}`);
      }
    }
  }
  return [...out].sort();
}

/** Build a validated, safe OS ShieldPlan from a Preset. */
export function buildShieldPlan(preset: Preset, expiresAtMs: number): ShieldPlan {
  const domains = extractBlockDomains(preset.blockedKeywords);
  const ipsSet = new Set<string>();

  for (const raw of preset.blockedIps ?? []) {
    const res = validateIpOrCidr(raw);
    if (res.ok) ipsSet.add(res.normalized);
  }
  // Also catch any valid public IP/CIDR the user typed inside blockedKeywords
  for (const raw of preset.blockedKeywords) {
    const res = validateIpOrCidr(raw);
    if (res.ok) ipsSet.add(res.normalized);
  }

  const appsSet = new Set<string>();
  for (const raw of preset.blockedKeywords) {
    const proc = normalizeProcess(raw);
    if (proc.endsWith('.exe') && !isProtectedProcess(proc)) {
      appsSet.add(proc);
    }
  }

  return {
    domains,
    ips: [...ipsSet].sort(),
    blockedApps: [...appsSet].sort(),
    expiresAtMs,
  };
}

/** Extra time a plan stays valid past the session's goal (breaks, a slow last check). */
export const SHIELD_PLAN_MARGIN_MS = 5 * 60_000;

/** The network block for a Strict session, or null when the preset has nothing to block. */
export function sessionShieldPlan(preset: Preset, now: number, leftMs: number): ShieldPlan | null {
  const plan = buildShieldPlan(preset, now + Math.max(0, leftMs) + SHIELD_PLAN_MARGIN_MS);
  return plan.domains.length > 0 || plan.ips.length > 0 ? plan : null;
}

/**
 * Quitting from the tray removes the network block, but a session quit less than an hour ago is
 * picked back up at the next launch. In Strict mode it needs its block again: the plan to turn
 * back on, or null when nothing is needed (block still on after a crash or restart, another mode,
 * no running session, goal already reached, nothing to block). Only when the block was on at the
 * last save: if the user declined Windows' prompt or removed the block, they aren't asked again.
 */
export function restoredSessionShieldPlan(
  session: Session | null,
  blockMode: BlockMode,
  osActive: boolean,
  preset: Preset | undefined,
  now: number,
): ShieldPlan | null {
  if (!session || session.done || blockMode !== 'strict' || osActive || !preset) return null;
  if (session.networkBlockOn !== true) return null;
  const leftMs = session.goalMin * 60_000 - session.focusedMs;
  return leftMs > 0 ? sessionShieldPlan(preset, now, leftMs) : null;
}

/**
 * One spelling per IP target, so the app's list and the one Windows reports can be compared
 * ("2001:0db8::1" and "2001:db8::1" are the same). Null when it can't be read.
 */
function ipKey(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  const slash = trimmed.indexOf('/');
  const addr = slash >= 0 ? trimmed.slice(0, slash) : trimmed;
  const mask = slash >= 0 ? `/${Number(trimmed.slice(slash + 1))}` : '';
  const v4 = parseIpv4(addr);
  if (v4) return `${v4.join('.')}${mask}`;
  const v6 = expandIpv6(addr);
  return v6 ? `${v6.map((g) => g.toString(16)).join(':')}${mask}` : null;
}

/**
 * The running Network Block session's preset was just taught to allow something ("Always
 * allow", "It's work"). The check of the window in front follows the preset at once, but the
 * network block was set up from the preset at the start, so a site it now allows would stay
 * unreachable. Returns the block to put in place of the installed one: the installed one minus
 * whatever the preset no longer blocks (an empty plan: remove the block), or null when nothing
 * installed is allowed now. Nothing is ever added here: a site taught as blocked is caught by
 * the window checks now and joins the network block at the next session, so no admin prompt is
 * needed for it. Anything installed that can't be compared stays blocked.
 */
export function shieldPlanAfterTeaching(
  installed: ShieldStatus,
  preset: Preset,
  fallbackExpiresAtMs: number,
): ShieldPlan | null {
  if (!installed.osActive) return null;
  const wanted = buildShieldPlan(preset, 0);
  const stillDomains = new Set(wanted.domains);
  const stillIps = new Set(wanted.ips.map(ipKey));
  const domains = installed.domains.filter((d) => stillDomains.has(d));
  const ips = installed.ips.filter((ip) => {
    const key = ipKey(ip);
    return key === null || stillIps.has(key);
  });
  if (domains.length === installed.domains.length && ips.length === installed.ips.length) return null;
  return {
    domains,
    ips,
    blockedApps: wanted.blockedApps,
    expiresAtMs: installed.expiresAtMs || fallbackExpiresAtMs,
  };
}
