// Decides whether a URL belongs to a preset. Pure functions, easy to test.

/** Turn whatever the user typed ("https://www.GitHub.com/") into "github.com". */
export function normalizePattern(raw: string): string {
  let p = raw.trim().toLowerCase();
  if (!p) return '';
  p = p.replace(/^[a-z]+:\/\//, ''); // drop scheme
  // "*.google.com" means google.com and its subdomains, which plain "google.com" already does.
  p = p.replace(/^\*\./, '');
  p = p.replace(/^www\./, '');
  p = p.replace(/[?#].*$/, ''); // drop query/hash
  p = p.replace(/\/+$/, ''); // drop trailing slash
  return p;
}

/** Pages that should never count as "distracted": new tab, settings, our own pages. */
export function isNeutralUrl(url: string): boolean {
  if (!url) return true;
  return !/^https?:\/\//i.test(url) && !isFileUrl(url);
}

/** A file opened from the computer (a PDF, a saved page): it has no site name. */
export function isFileUrl(url: string): boolean {
  return /^file:\/\//i.test(url);
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

/** Split "localhost:3000" into host and port. Handles IPv6 like "[::1]:8080". */
function splitPort(hostPart: string): { host: string; port: string } {
  const m = /^(\[[^\]]*\]|[^:]*)(?::(\d+))?$/.exec(hostPart);
  return m ? { host: m[1], port: m[2] ?? '' } : { host: hostPart, port: '' };
}

/** The address form the browser uses ("münchen.de" becomes "xn--mnchen-3ya.de"). */
function asciiHost(host: string): string {
  if (!host) return '';
  try {
    return new URL(`http://${host}/`).hostname;
  } catch {
    return host;
  }
}

/** "My%20Notes" → "My Notes", so typed and copied paths compare the same way. */
function decodePath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path; // badly encoded: compare it as it is
  }
}

/** The port a URL really uses: browsers leave the default one (80, 443) out of url.port. */
function portOf(u: URL): string {
  if (u.port) return u.port;
  if (u.protocol === 'https:') return '443';
  if (u.protocol === 'http:') return '80';
  return '';
}

/**
 * "github.com" matches github.com and any subdomain (gist.github.com), on any port.
 * "localhost:3000" only matches that port.
 * "docs.google.com/document" also requires the path to be /document or something inside it.
 * "file:///Users/me/Study" (stored as "/users/me/study") matches local files in that folder.
 */
export function matchesPattern(url: string, pattern: string): boolean {
  const p = normalizePattern(pattern);
  if (!p) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const host = u.hostname.replace(/^www\./, '').toLowerCase();
  const slash = p.indexOf('/');
  const split = splitPort(slash === -1 ? p : p.slice(0, slash));
  const pHost = asciiHost(split.host);
  const pPath = slash === -1 ? '' : decodePath(p.slice(slash));
  const hostOk = host === pHost || (pHost !== '' && host.endsWith('.' + pHost));
  if (!hostOk) return false;
  if (split.port && Number(split.port) !== Number(portOf(u))) return false;
  if (!pPath) return true;
  // The whole of each part has to match: "/@mycourse" is not "/@mycourse2".
  const path = decodePath(u.pathname).toLowerCase();
  return path === pPath || path.startsWith(`${pPath}/`);
}

export function matchesAny(url: string, patterns: string[]): boolean {
  return patterns.some((p) => matchesPattern(url, p));
}

/**
 * How exact the best entry of a list is for this page: its length, or 0 when none matches. When a
 * page is on both lists the more exact entry wins, so "youtube.com" can distract while
 * "youtube.com/@mycourse" goes with the task.
 */
export function bestMatch(url: string, patterns: string[]): number {
  return Math.max(0, ...patterns.filter((p) => matchesPattern(url, p)).map((p) => normalizePattern(p).length));
}

/** "youtube.com" covers "youtube.com/shorts" and "m.youtube.com": every page of the second is of the first. */
export function covers(pattern: string, other: string): boolean {
  const p = normalizePattern(other);
  return matchesPattern(p.startsWith('/') ? `file://${p}` : `https://${p}`, pattern);
}

/**
 * True when a pattern can never match anything, so Settings can warn about it:
 * a "*" left in the middle ("docs.*.com"), spaces, or a port that isn't a number.
 */
export function isBrokenPattern(raw: string): boolean {
  const p = normalizePattern(raw);
  const hostPart = p.split('/', 1)[0];
  if (!hostPart) return false; // empty, or a local folder (file:///…)
  if (/[\s*]/.test(hostPart)) return true;
  try {
    new URL(`http://${hostPart}/`);
    return false;
  } catch {
    return true;
  }
}
