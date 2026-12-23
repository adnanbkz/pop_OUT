// Pure Windows active-window matching engine.
// Evaluates a Windows process + window title against a Preset without any OS calls,
// making it 100% deterministic and unit-testable.
import type { ActiveWindow, Lang, Preset } from './types.ts';
import { t } from './i18n.ts';

const BROWSER_PROCS = new Set([
  'chrome.exe',
  'msedge.exe',
  'firefox.exe',
  'brave.exe',
  'opera.exe',
  'opera_gx.exe',
  'vivaldi.exe',
  'arc.exe',
  'zen.exe',
  'waterfox.exe',
  'floorp.exe',
  'librewolf.exe',
  'chromium.exe',
]);

const NEUTRAL_PROCS = new Set([
  'searchhost.exe',
  'searchapp.exe',
  'shellexperiencehost.exe',
  'startmenuexperiencehost.exe',
  'lockapp.exe',
  'logonui.exe',
  'screenclippinghost.exe',
  'snippingtool.exe',
  'taskmgr.exe',
  'systemsettings.exe',
  'dwm.exe',
  'textinputhost.exe',
  'pop-out-windows.exe',
  'pop_out.exe',
]);

/** Title of the Settings app when Windows hosts it in ApplicationFrameHost.exe (older builds). */
const SETTINGS_TITLES = new Set(['settings', 'configuración', 'paramètres', '设置', 'الإعدادات']);

/**
 * Edge's own New Tab page in our 5 languages. Unlike "Settings" or "Extensions", sites hardly ever
 * use these as a page title, so the part after them is taken for the Edge profile. Hardly ever is
 * not never (a YouTube search for "new tab" is "new tab - YouTube"): see stripEdgeProfile.
 */
const NEW_TAB_TITLE_PATTERNS = [
  /^new tab$/i,
  /^new inprivate tab$/i,
  /^nueva pestaña$/i,
  /^新标签页$/i,
  /^新建标签页$/i,
  /^nouvel onglet$/i,
  /^علامة تبويب جديدة$/i,
  /^inprivate$/i,
];

const NEUTRAL_BROWSER_TITLE_PATTERNS = [
  ...NEW_TAB_TITLE_PATTERNS,
  /^incognito$/i,
  /^settings$/i,
  /^configuración$/i,
  /^extensions$/i,
  /^about:/i,
  /^chrome:\/\//i,
  /^edge:\/\//i,
];

const FRIENDLY_APP_NAMES: Record<string, string> = {
  'code.exe': 'VS Code',
  'code - insiders.exe': 'VS Code Insiders',
  'cursor.exe': 'Cursor',
  'devenv.exe': 'Visual Studio',
  'windowsterminal.exe': 'Windows Terminal',
  'wt.exe': 'Windows Terminal',
  'powershell.exe': 'PowerShell',
  'pwsh.exe': 'PowerShell',
  'cmd.exe': 'Command Prompt',
  'winword.exe': 'Word',
  'excel.exe': 'Excel',
  'powerpnt.exe': 'PowerPoint',
  'onenote.exe': 'OneNote',
  'outlook.exe': 'Outlook',
  'olk.exe': 'Outlook',
  'ms-teams.exe': 'Teams',
  'teams.exe': 'Teams',
  'obsidian.exe': 'Obsidian',
  'notion.exe': 'Notion',
  'figma.exe': 'Figma',
  'slack.exe': 'Slack',
  'discord.exe': 'Discord',
  'steam.exe': 'Steam',
  'steamwebhelper.exe': 'Steam',
  'epicgameslauncher.exe': 'Epic Games',
  'spotify.exe': 'Spotify',
  'whatsapp.exe': 'WhatsApp',
  'telegram.exe': 'Telegram',
  'idea64.exe': 'IntelliJ IDEA',
  'pycharm64.exe': 'PyCharm',
  'webstorm64.exe': 'WebStorm',
  'clion64.exe': 'CLion',
  'rider64.exe': 'Rider',
  'androidstudio64.exe': 'Android Studio',
  'studio64.exe': 'Android Studio',
  'notepad.exe': 'Notepad',
  'notepad++.exe': 'Notepad++',
  'sublime_text.exe': 'Sublime Text',
  'zed.exe': 'Zed',
  'anki.exe': 'Anki',
  'acrobat.exe': 'Acrobat',
  'acrord32.exe': 'Acrobat Reader',
  'sumatrapdf.exe': 'SumatraPDF',
  'blender.exe': 'Blender',
  'photoshop.exe': 'Photoshop',
  'chrome.exe': 'Chrome',
  'msedge.exe': 'Edge',
  'firefox.exe': 'Firefox',
  'brave.exe': 'Brave',
  'opera.exe': 'Opera',
  'opera_gx.exe': 'Opera GX',
  'vivaldi.exe': 'Vivaldi',
  'arc.exe': 'Arc',
  'zen.exe': 'Zen Browser',
};

/** A well-known site, recognized from how it names itself in tab titles. */
interface KnownSite {
  /** Readable name for nudges and stats. */
  label: string;
  /** How the site names itself in a tab title, lowercase ("Video - YouTube", "GitHub - owner/repo"). */
  names: string[];
  /** Its domains, for preset entries like "youtube.com" and tabs whose title is just the address. */
  domains: string[];
  /** A trailing title part that names the site by itself (Reddit's "Post : r/rust"). */
  lastPart?: RegExp;
  /** Rare: text that identifies the site wherever it appears in the title. */
  anywhere?: RegExp;
  /** A well-known distraction: nobody names an Edge profile after it (see namesDistraction). */
  distraction?: true;
}

/** Well-known sites extracted cleanly from browser window titles for readable nudges & stats. */
const KNOWN_SITES: KnownSite[] = [
  { label: 'YouTube', names: ['youtube'], domains: ['youtube.com', 'youtu.be'], distraction: true },
  { label: 'Netflix', names: ['netflix'], domains: ['netflix.com'], distraction: true },
  { label: 'Twitch', names: ['twitch'], domains: ['twitch.tv'], distraction: true },
  {
    label: 'Reddit',
    names: ['reddit'],
    domains: ['reddit.com', 'redd.it'],
    lastPart: /^r\/[a-z0-9_]+$/,
    distraction: true,
  },
  { label: 'Instagram', names: ['instagram'], domains: ['instagram.com'], distraction: true },
  { label: 'TikTok', names: ['tiktok'], domains: ['tiktok.com'], distraction: true },
  { label: 'Facebook', names: ['facebook'], domains: ['facebook.com', 'fb.com'], distraction: true },
  // Not marked as a distraction: X titles its pages "… / X", never "… - X", and "X" is a plausible
  // profile name (an initial).
  { label: 'X', names: ['x', 'twitter'], domains: ['x.com', 'twitter.com'] },
  { label: 'Disney+', names: ['disney+'], domains: ['disneyplus.com'], distraction: true },
  {
    label: 'Prime Video',
    names: ['prime video', 'amazon prime video'],
    domains: ['primevideo.com'],
    distraction: true,
  },
  { label: 'GitHub', names: ['github'], domains: ['github.com'] },
  { label: 'GitLab', names: ['gitlab'], domains: ['gitlab.com'] },
  { label: 'Stack Overflow', names: ['stack overflow'], domains: ['stackoverflow.com'] },
  { label: 'MDN', names: ['mdn', 'mdn web docs'], domains: ['developer.mozilla.org'] },
  // Google's apps end their titles in the user's language ("Notes - Documentos de Google").
  {
    label: 'Google Docs',
    names: ['google docs', 'documentos de google', 'google 文档', 'مستندات google'],
    domains: ['docs.google.com'],
  },
  {
    label: 'Google Sheets',
    names: ['google sheets', 'hojas de cálculo de google', 'google 表格', 'جداول بيانات google'],
    domains: [],
  },
  {
    label: 'Google Slides',
    names: ['google slides', 'presentaciones de google', 'google 幻灯片', 'العروض التقديمية من google'],
    domains: [],
  },
  {
    label: 'Google Forms',
    names: ['google forms', 'formularios de google', 'google 表单', 'نماذج google'],
    domains: [],
  },
  { label: 'Google Drive', names: ['google drive'], domains: ['drive.google.com'] },
  { label: 'Google Meet', names: ['google meet'], domains: ['meet.google.com'] },
  { label: 'Google Calendar', names: ['google calendar'], domains: ['calendar.google.com'] },
  { label: 'Gmail', names: ['gmail'], domains: ['mail.google.com'] },
  { label: 'Notion', names: ['notion'], domains: ['notion.so', 'notion.site'] },
  { label: 'Figma', names: ['figma'], domains: ['figma.com'] },
  { label: 'Linear', names: ['linear'], domains: ['linear.app'] },
  { label: 'Jira', names: ['jira'], domains: [] },
  { label: 'Canva', names: ['canva'], domains: ['canva.com'] },
  { label: 'LinkedIn', names: ['linkedin'], domains: ['linkedin.com'] },
  { label: 'Wikipedia', names: ['wikipedia'], domains: ['wikipedia.org'] },
  { label: 'Khan Academy', names: ['khan academy'], domains: ['khanacademy.org'] },
  { label: 'Coursera', names: ['coursera'], domains: ['coursera.org'] },
  { label: 'Duolingo', names: ['duolingo'], domains: ['duolingo.com'] },
  { label: 'Claude', names: ['claude'], domains: ['claude.ai'] },
  { label: 'ChatGPT', names: ['chatgpt'], domains: ['chatgpt.com', 'chat.openai.com'] },
  { label: 'Gemini', names: ['gemini', 'google gemini'], domains: ['gemini.google.com'] },
  { label: 'DeepL', names: ['deepl', 'deepl translate', 'deepl translator'], domains: ['deepl.com'] },
  { label: 'localhost', names: ['localhost'], domains: [], anywhere: /\blocalhost\b|\b127\.0\.0\.1\b/ },
];

/**
 * Edge puts the profile name before " - Microsoft Edge" once there is more than one profile:
 * "Page - Work - Microsoft Edge". These are Edge's default names in our 5 languages.
 */
const EDGE_DEFAULT_PROFILE =
  /^(?:personal|personnel|work|trabajo|travail|professionnel|个人|工作|شخصي|عمل|العمل|(?:profile|perfil|profil|配置文件|个人资料|ملف التعريف)\s*\d+|guest|invitado|invité|访客|ضيف|\[?inprivate\]?)$/i;

/**
 * Custom Edge profile names seen next to a New Tab page ("New tab - Adnan - Microsoft Edge"),
 * oldest first. Memory only.
 */
const learnedEdgeProfiles = new Set<string>();
const MAX_LEARNED_PROFILES = 8;
/** Longer than this, a title part is a page's own text, not a profile name. */
const MAX_PROFILE_NAME = 40;

/** Test hook: forget the Edge profile names learned so far. */
export function forgetLearnedBrowserProfiles(): void {
  learnedEdgeProfiles.clear();
}

/**
 * How search engines end a results page's title in our 5 languages ("lofi - Google Search", Bing's
 * "lofi - Search"), compacted. Not sites pop_OUT names in stats, but a search can be for anything
 * ("lofi - YouTube"), so such an ending is never an Edge profile.
 */
const SEARCH_TITLE_ENDINGS = new Set(
  [
    'google search',
    'buscar con google',
    'recherche google',
    'google 搜索',
    'بحث google',
    'bing',
    'search',
    'buscar',
    'recherche',
    '搜索',
    'بحث',
  ].map(compact),
);

/** Separators sites put between the page and their own name. */
const SITE_SPLIT = /\s+[-–—|•·:/]\s+/;
/** Separators used to pick a short label for an unknown site. */
const LABEL_SPLIT = /\s+[|–—\-·•]\s+/;
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/;

/** Lowercase letters and digits only, so "Stack Overflow", "stack-overflow" and "stackoverflow" compare equal. */
function compact(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[\p{L}\p{N}_]/u.test(ch);
}

/** True when `needle` appears in `haystack` as whole words ("rust" is in "The Rust Book", not in "trust"). */
function containsWord(haystack: string, needle: string): boolean {
  if (!needle) return false;
  // Chinese and Japanese don't put spaces between words, so any occurrence counts.
  if (CJK.test(needle)) return haystack.includes(needle);
  const needStart = isWordChar(needle[0]);
  const needEnd = isWordChar(needle[needle.length - 1]);
  for (let i = haystack.indexOf(needle); i >= 0; i = haystack.indexOf(needle, i + 1)) {
    const okStart = !needStart || !isWordChar(haystack[i - 1]);
    const okEnd = !needEnd || !isWordChar(haystack[i + needle.length]);
    if (okStart && okEnd) return true;
  }
  return false;
}

export function normalizeEntry(raw: string): string {
  // A damaged saved list can hold something that is not text; it then matches nothing.
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/+$/, '');
}

export function normalizeProcess(proc: string): string {
  const base = proc.trim().replace(/^.*[\\/]/, '').toLowerCase();
  return base;
}

export function isBrowserProcess(proc: string): boolean {
  return BROWSER_PROCS.has(normalizeProcess(proc));
}

const BROWSER_SUFFIXES = [
  // Chrome may add the profile after its name: "Page - Google Chrome - Work".
  /\s+[-–—]\s+google chrome(?:\s+[-–—]\s+[^-–—]{1,40})?$/i,
  /\s+[-–—]\s+microsoft\s*edge$/i,
  /\s+[-–—]\s+mozilla firefox$/i,
  /\s+[-–—]\s+brave$/i,
  /\s+[-–—]\s+opera(?:\s+gx)?$/i,
  /\s+[-–—]\s+vivaldi$/i,
  /\s+[-–—]\s+arc$/i,
  /\s+[-–—]\s+zen browser$/i,
];

const EDGE_SUFFIX = /\s+[-–—]\s+microsoft\s*edge$/i;

/** Edge's "Page and 3 more pages" (window with several tabs), in our 5 languages. */
const MORE_PAGES = [
  /\s+and\s+\d+\s+more\s+pages?$/i,
  /\s+y\s+\d+\s+páginas?\s+más$/i,
  /\s+et\s+\d+\s+autres?\s+pages?$/i,
  /\s*和另外\s*\d+\s*个页面$/,
  /\s+و\s*\d+\s+صفحات?\s+أخرى$/,
];

function isNeutralTabTitle(text: string): boolean {
  return NEUTRAL_BROWSER_TITLE_PATTERNS.some((re) => re.test(text));
}

function withoutMorePages(text: string): string {
  return MORE_PAGES.reduce((acc, re) => acc.replace(re, ''), text).trim();
}

function hasMorePages(text: string): boolean {
  return MORE_PAGES.some((re) => re.test(text.trim()));
}

/** Names (compacted) from the preset's site lists: a title part like these is a site, never a profile. */
export interface ReservedNames {
  /** Every site name on the preset's lists. */
  readonly all: ReadonlySet<string>;
  /** Only the ones on its Blocked list. */
  readonly blocked: ReadonlySet<string>;
}
const NO_RESERVED_NAMES: ReservedNames = { all: new Set(), blocked: new Set() };

function siteNames(entries: string[]): Set<string> {
  const names = new Set<string>();
  for (const raw of entries) {
    const rule = normalizeEntry(raw);
    if (!rule || rule.endsWith('.exe')) continue;
    names.add(compact(rule));
    const host = rule.split(/[/?#]/)[0];
    // "marca.com" shows up in titles as "… - MARCA".
    if (host.includes('.')) names.add(compact(domainName(host)));
  }
  names.delete('');
  return names;
}

function listNames(preset: Preset): ReservedNames {
  const blocked = siteNames(preset.blockedKeywords);
  return { all: new Set([...siteNames(preset.browserKeywords), ...blocked]), blocked };
}

/**
 * True when a title part names a site: a well-known one ("YouTube", "Documentos de Google"), a
 * search engine, or one on the preset's lists.
 */
function namesSite(part: string, reserved: ReservedNames): boolean {
  const lower = part.toLowerCase();
  const c = compact(lower);
  return siteForEntry(normalizeEntry(lower)) !== null || SEARCH_TITLE_ENDINGS.has(c) || reserved.all.has(c);
}

/**
 * Could the last part of "Settings - X" be an Edge profile name? Not when it names a site or is an
 * address: sites title pages "Settings" too, and taking the site's name for a profile would let a
 * blocked site slip through.
 */
function couldBeEdgeProfile(name: string, reserved: ReservedNames): boolean {
  const lower = name.toLowerCase();
  if (!compact(lower) || lower.length > MAX_PROFILE_NAME) return false;
  return !hostOfTitlePart(lower) && !namesSite(lower, reserved);
}

/**
 * True when a title part names a blocked or well-known distraction site by itself ("YouTube",
 * "(3) Netflix", "r/rust", "youtube.com/watch?v=…", or a name on the preset's Blocked list).
 * Nobody names an Edge profile that, but sites end their page titles with it all the time: a
 * YouTube search for "new tab" is "new tab - YouTube". So such a part is never a profile.
 */
function namesDistraction(part: string, reserved: ReservedNames): boolean {
  const lower = withoutMorePages(part.replace(/^\(\d+\+?\)\s*/, '').trim()).toLowerCase();
  if (!lower) return false;
  if (reserved.blocked.has(compact(lower))) return true;
  const host = hostOfTitlePart(lower);
  if (host) {
    if (reserved.blocked.has(compact(host)) || reserved.blocked.has(compact(domainName(host)))) return true;
    return KNOWN_SITES.some((s) => s.distraction && s.domains.some((d) => hostMatches(host, d)));
  }
  return KNOWN_SITES.some(
    (s) => s.distraction && (s.names.some((n) => sameName(lower, n)) || s.lastPart?.test(lower) === true),
  );
}

function learnEdgeProfile(name: string): void {
  // Most recent last; past the limit the oldest goes, so stray names can't crowd out real ones.
  learnedEdgeProfiles.delete(name);
  learnedEdgeProfiles.add(name);
  if (learnedEdgeProfiles.size > MAX_LEARNED_PROFILES) {
    const oldest = learnedEdgeProfiles.values().next().value;
    if (oldest !== undefined) learnedEdgeProfiles.delete(oldest);
  }
}

/**
 * True when a page's title, on its own, names a site the way sites title their pages ("YouTube",
 * "(3) YouTube", "Home / X", "youtube.com/watch?v=…") or is a name on the preset's lists. A video
 * or article title ("lofi", or a long one) does not.
 */
function pageTitleNamesSite(page: string, reserved: ReservedNames): boolean {
  const lower = page.replace(/^\(\d+\+?\)\s*/, '').trim().toLowerCase();
  if (!lower) return false;
  return detectSite(lower) !== null || reserved.all.has(compact(lower));
}

/** Drop Edge's profile segment ("Page - Work"), learning custom names from New Tab pages. */
function stripEdgeProfile(rest: string, reserved: ReservedNames): string {
  const parts = rest.split(/\s+[-–—]\s+/);
  if (parts.length < 2) return rest;
  const last = parts[parts.length - 1].trim();
  const page = parts.slice(0, -1).join(' - ');
  // Edge writes "Page and 2 more pages - Profile": its "and N more pages" always comes before the
  // profile name. So a last part that ends with it is the page's own site, not a profile:
  // "Video script - YouTube - Google Docs and 2 more pages" is a document in a single-profile Edge.
  if (hasMorePages(last)) return rest;
  if (EDGE_DEFAULT_PROFILE.test(last)) return page;
  // The page's own title, without Edge's "and 3 more pages".
  const inner = withoutMorePages(page);
  // A blocked or well-known distraction site is never a profile, learned or not: "new tab - YouTube"
  // is a YouTube search, and "Video - GitHub - YouTube" a YouTube video.
  if (namesDistraction(last, reserved)) return rest;
  // For the same reason, whatever follows "and N more pages" is the profile, even one named after a
  // site: "lofi - YouTube and 2 more pages - Claude" is YouTube in the "Claude" profile. That is as
  // sure as a New Tab page, so the name is learned for this window's single-tab titles too.
  if (hasMorePages(page) && last.length <= MAX_PROFILE_NAME) {
    learnEdgeProfile(last.toLowerCase());
    return page;
  }
  if (parts.length === 2) {
    // "New tab - Adnan": Edge's own New Tab page names no site, so the last part is the profile,
    // whatever else it is ("Claude", "Contoso", "j.doe"). Trusted as is.
    if (NEW_TAB_TITLE_PATTERNS.some((re) => re.test(inner))) {
      if (last && last.length <= MAX_PROFILE_NAME) learnEdgeProfile(last.toLowerCase());
      return page;
    }
    // "Settings - Adnan" is most likely Edge's own page, but sites use that title too
    // ("Settings - Twitch"): it never teaches a name, and a known or listed site keeps its name.
    if (isNeutralTabTitle(inner) && couldBeEdgeProfile(last, reserved)) return page;
  }
  if (!learnedEdgeProfiles.has(last.toLowerCase())) {
    // Not learned yet: pop_OUT learns a name from a New Tab page, and none may have been in front
    // since it started. "lofi - YouTube - Adnan": a blocked or distraction site right before the
    // last part means the last part is the profile. Left on, it hid YouTube: no block, no Instant
    // Shield. But Edge adds no profile name when there is only one profile, which is most people's,
    // so a last part that names a site is that site: "Video script - YouTube - Google Docs" is a
    // document. A profile named after a site ("lofi - YouTube - Claude") waits for a New Tab page,
    // like "YouTube - Claude" does. Two parts stay as they are: "YouTube - Wikipedia" is Wikipedia.
    if (
      parts.length > 2 &&
      last.length <= MAX_PROFILE_NAME &&
      !namesSite(last, reserved) &&
      namesDistraction(parts[parts.length - 2], reserved)
    ) {
      return page;
    }
    return rest;
  }
  // A learned name is stripped, even one that is also a site's name: otherwise every page in that
  // profile's windows ("lofi - YouTube - Claude") would be read as that site. But an allowed site
  // can title its own page "New tab" too ("New tab - Contoso", in a window with no profile name),
  // so a name that could be a site (a well-known one, a listed one, an address) only goes when two
  // or more parts are left before it (a page and its site, as in "lofi - YouTube - Claude"). A
  // two-part "Team calendar - Contoso" keeps its site.
  if (parts.length > 2 || couldBeEdgeProfile(last, reserved)) return page;
  // Except when the page part names a site by itself: "YouTube - Claude" is YouTube's home page in
  // the "Claude" profile, not a Claude page called "YouTube". Read as Claude, it would count as
  // focus time with no nudge and no Shield.
  if (pageTitleNamesSite(inner, reserved)) return page;
  return rest;
}

/**
 * Strip browser suffix (including Edge's U+200B zero-width space and profile name) to get the
 * clean page title. `reserved`: the preset's site names; "Settings - X" never takes them for an
 * Edge profile.
 */
export function cleanBrowserTitle(title: string, reserved: ReservedNames = NO_RESERVED_NAMES): string {
  let clean = title.replace(/\u200b/g, '').trim();
  const isEdge = EDGE_SUFFIX.test(clean);
  for (const re of BROWSER_SUFFIXES) {
    clean = clean.replace(re, '').trim();
  }
  // The profile comes right before " - Microsoft Edge", so strip it before "and N more pages".
  if (isEdge) clean = stripEdgeProfile(clean, reserved).trim();
  for (const re of MORE_PAGES) {
    clean = clean.replace(re, '').trim();
  }
  // Remove leading notification counts like "(3) YouTube"
  clean = clean.replace(/^\(\d+\+?\)\s*/, '').trim();
  return clean;
}

export function isNeutralWindow(win: ActiveWindow, reserved: ReservedNames = NO_RESERVED_NAMES): boolean {
  if (win.isSelf) return true;
  const proc = normalizeProcess(win.processName);
  if (!proc) return true;
  if (NEUTRAL_PROCS.has(proc)) return true;

  // File Explorer (folders, the desktop, the taskbar, Alt-Tab) is a tool, not a distraction.
  if (proc === 'explorer.exe') return true;
  const titleLower = win.windowTitle.replace(/\u200b/g, '').trim().toLowerCase();
  if (proc === 'applicationframehost.exe' && (!titleLower || SETTINGS_TITLES.has(titleLower))) {
    return true;
  }
  if (isBrowserProcess(proc)) {
    const clean = cleanBrowserTitle(win.windowTitle, reserved);
    if (!clean) return true;
    if (isNeutralTabTitle(clean)) return true;
  }
  return false;
}

/** The parts of a tab title that can name the site: the first and the last. */
interface TitleParts {
  first: string;
  last: string;
  multi: boolean;
}

function titleParts(cleanLower: string): TitleParts {
  const segs = cleanLower.split(SITE_SPLIT).map((x) => x.trim()).filter(Boolean);
  if (segs.length === 0) return { first: '', last: '', multi: false };
  return { first: segs[0], last: segs[segs.length - 1], multi: segs.length > 1 };
}

function sameName(part: string, name: string): boolean {
  return part === name || (compact(name).length > 0 && compact(part) === compact(name));
}

/** "Instagram photos and videos", "Netflix Official Site": a site's own tagline at the end. */
function startsWithSiteName(parts: TitleParts, name: string): boolean {
  // Short names like "x" would match too much ("X Corp blog").
  return parts.multi && name.length >= 4 && parts.last.startsWith(`${name} `);
}

/**
 * True when the title names this site where sites put their name: at the end ("Video - YouTube",
 * "Name • Instagram photos and videos"), alone ("Netflix"), or first ("GitHub - owner/repo").
 * A page that only mentions the name elsewhere ("ytdl-org/youtube-dl - GitHub") does not count.
 */
function titleNamesSite(parts: TitleParts, name: string): boolean {
  if (!name || !parts.last) return false;
  if (sameName(parts.last, name) || startsWithSiteName(parts, name)) return true;
  if (sameName(parts.first, name)) return true;
  // A one-part title that starts with the site: "DeepL Translate: The world's most accurate translator".
  if (!parts.multi && parts.first.startsWith(`${name}:`)) return true;
  return false;
}

/** Host name when a title part is just an address ("youtube.com/watch?v=…", shown for pages without a title). */
function hostOfTitlePart(part: string): string | null {
  const m = /^(?:https?:\/\/)?([a-z0-9.-]+\.[a-z]{2,})(?::\d+)?(?:[/?#]\S*)?$/.exec(part);
  return m ? m[1].replace(/^www\./, '') : null;
}

function hostMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function detectSite(cleanLower: string): KnownSite | null {
  const parts = titleParts(cleanLower);
  if (!parts.last) return null;
  // The site part at the end wins: "ytdl-org/youtube-dl - GitHub" is GitHub, not YouTube.
  for (const site of KNOWN_SITES) {
    if (site.names.some((n) => sameName(parts.last, n) || startsWithSiteName(parts, n))) return site;
    if (site.lastPart?.test(parts.last)) return site;
  }
  for (const part of [parts.last, parts.first]) {
    const host = hostOfTitlePart(part);
    if (!host) continue;
    const site = KNOWN_SITES.find((s) => s.domains.some((d) => hostMatches(host, d)));
    if (site) return site;
  }
  for (const site of KNOWN_SITES) {
    if (site.names.some((n) => titleNamesSite(parts, n))) return site;
  }
  return KNOWN_SITES.find((s) => s.anywhere?.test(cleanLower)) ?? null;
}

/** The known site a preset entry stands for ("youtube", "youtube.com", "stackoverflow", "twitter"), if any. */
function siteForEntry(rule: string): KnownSite | null {
  if (!rule || rule.endsWith('.exe')) return null;
  const host = rule.split(/[/?#]/)[0];
  if (host.includes('.')) {
    const byDomain = KNOWN_SITES.find((s) =>
      s.domains.some((d) => hostMatches(host, d) || d.startsWith(`${host}.`)),
    );
    if (byDomain) return byDomain;
  }
  const c = compact(rule);
  if (!c) return null;
  return KNOWN_SITES.find((s) => s.names.some((n) => compact(n) === c)) ?? null;
}

/** "marca.com" → "marca", "bbc.co.uk" → "bbc": the part of a domain that names the site. */
function domainName(host: string): string {
  const labels = host.split('.').filter(Boolean);
  labels.pop();
  if (labels.length > 1 && ['co', 'com', 'org', 'net', 'gov', 'ac', 'edu'].includes(labels[labels.length - 1])) {
    labels.pop();
  }
  const name = labels[labels.length - 1] ?? '';
  return name.length >= 3 && !['www', 'app', 'web', 'docs', 'mail'].includes(name) ? name : '';
}

/**
 * Does a browser tab match a preset site entry?
 * - Allowed entries are generous: the site itself, or the words anywhere in the title.
 * - Blocked entries are strict, because they minimize the window: only the site itself
 *   (its name where sites put it, or its address), never a page that merely mentions it.
 */
function browserEntryMatches(
  cleanLower: string,
  site: KnownSite | null,
  rawRule: string,
  mode: 'allow' | 'block',
): boolean {
  const rule = normalizeEntry(rawRule);
  if (!rule || rule.endsWith('.exe')) return false;
  const known = siteForEntry(rule);
  if (known) {
    if (site === known) return true;
    if (mode === 'block') return false;
  }
  const host = rule.split(/[/?#]/)[0];
  const isDomain = host.includes('.') && !/\s/.test(host);
  const name = isDomain ? domainName(host) : rule;
  if (mode === 'allow') {
    return containsWord(cleanLower, rule) || (isDomain && containsWord(cleanLower, name));
  }
  const parts = titleParts(cleanLower);
  for (const part of [parts.last, parts.first]) {
    const titleHost = hostOfTitlePart(part);
    if (titleHost && isDomain && hostMatches(titleHost, host)) return true;
  }
  return titleNamesSite(parts, name) || (parts.multi && containsWord(parts.last, name));
}

/** Readable app name for a desktop window ("VS Code", a Store app's title, or "Spotify"). */
function desktopAppName(proc: string, title: string): string {
  // UWP apps hosted inside ApplicationFrameHost.exe use their window title as app name
  if (proc === 'applicationframehost.exe' && title.trim()) {
    const t = title.trim();
    return t.length > 32 ? t.slice(0, 31).trimEnd() + '…' : t;
  }
  if (FRIENDLY_APP_NAMES[proc]) return FRIENDLY_APP_NAMES[proc];
  if (proc) {
    const bare = proc.replace(/\.exe$/i, '');
    return bare.charAt(0).toUpperCase() + bare.slice(1);
  }
  return title.trim() || 'Windows';
}

/** Produce a concise, readable label for what the user is currently looking at. */
export function friendlyTarget(win: ActiveWindow, reserved: ReservedNames = NO_RESERVED_NAMES): string {
  const proc = normalizeProcess(win.processName);
  if (isBrowserProcess(proc)) {
    const clean = cleanBrowserTitle(win.windowTitle, reserved);
    const site = detectSite(clean.toLowerCase());
    if (site) return site.label;
    if (clean) {
      // Take the last segment after " - " or " | " if short, else truncate nicely
      const segments = clean.split(LABEL_SPLIT).filter(Boolean);
      const best = segments.length > 1 && segments[segments.length - 1].length <= 28
        ? segments[segments.length - 1]
        : clean;
      return best.length > 32 ? best.slice(0, 31).trimEnd() + '…' : best;
    }
    return FRIENDLY_APP_NAMES[proc] ?? proc.replace(/\.exe$/i, '');
  }
  return desktopAppName(proc, win.windowTitle);
}

/**
 * Does a desktop window match an app entry? "steam.exe" matches the process (or another exe of
 * the same app, like steamwebhelper.exe); a name like "discord" or "Calculator" matches the app's
 * name. Window titles are never searched: "youtube_api.py - Visual Studio Code" is VS Code.
 */
function desktopEntryMatches(proc: string, appName: string, rawRule: string): boolean {
  const rule = normalizeEntry(rawRule);
  if (!rule) return false;
  if (rule.endsWith('.exe')) {
    if (proc === rule) return true;
    const sameApp = FRIENDLY_APP_NAMES[rule];
    return sameApp !== undefined && sameApp === FRIENDLY_APP_NAMES[proc];
  }
  const c = compact(rule);
  return c.length > 0 && (c === compact(proc.replace(/\.exe$/, '')) || c === compact(appName));
}

export type WindowVerdict = 'focus' | 'distracted' | 'neutral';

/**
 * History buckets for detours that are neither on the user's lists nor a well-known site or app.
 * Stats are saved for 60 days, so they must never hold a window title (a page, a document or an
 * email subject): an unknown tab is counted as "other website", never by its title.
 */
export const OTHER_SITE_KEY = '@other-site';
export const OTHER_APP_KEY = '@other-app';
/** Older history whose detours could not be checked is folded into this one (see engine). */
export const OTHER_LEGACY_KEY = '@other';

/** Names that are safe to keep on disk: fixed labels from this file, never taken from a title. */
const SAFE_LABELS = new Set<string>([
  ...KNOWN_SITES.map((s) => s.label),
  ...Object.values(FRIENDLY_APP_NAMES),
  OTHER_SITE_KEY,
  OTHER_APP_KEY,
  OTHER_LEGACY_KEY,
]);

/** True for a well-known site or app name, or one of the "other" buckets. */
export function isSafeDetourLabel(name: string): boolean {
  return SAFE_LABELS.has(name);
}

export interface WindowEvaluation {
  verdict: WindowVerdict;
  /** What to call it in a nudge, live (may come from the window title; memory only). */
  target: string;
  /** What to count it under in saved stats: a list entry, a known site or app, or a bucket. */
  statsKey: string;
  explicitlyBlocked: boolean;
}

/** Saved-stats name for a desktop app: from its .exe name, never its title. */
function desktopStatsKey(proc: string, matchedRule: string | null): string {
  // Store apps (ApplicationFrameHost) are only known by their title.
  if (proc === 'applicationframehost.exe') return matchedRule ? normalizeEntry(matchedRule) : OTHER_APP_KEY;
  return desktopAppName(proc, '');
}

export function evaluateActiveWindow(
  win: ActiveWindow,
  preset: Preset,
  tempAllowed: string[] = [],
): WindowEvaluation {
  const reserved = listNames(preset);
  const target = friendlyTarget(win, reserved);
  if (isNeutralWindow(win, reserved)) {
    return { verdict: 'neutral', target, statsKey: '', explicitlyBlocked: false };
  }

  const proc = normalizeProcess(win.processName);
  const targetLower = target.toLowerCase();

  // 1. User clicked "Allow this session" for this target (a site, a page or an app).
  if (
    tempAllowed.some((allowed) => {
      const a = normalizeEntry(allowed);
      return a !== '' && (a === targetLower || a === proc);
    })
  ) {
    return { verdict: 'focus', target, statsKey: '', explicitlyBlocked: false };
  }

  // 2. Browser tab: blocked sites first (an allowed word like "rust" must not let a YouTube video
  //    through), then allowed sites, then the preset's rule for everything else.
  if (isBrowserProcess(proc)) {
    const cleanLower = cleanBrowserTitle(win.windowTitle, reserved).toLowerCase();
    const site = detectSite(cleanLower);
    for (const blocked of preset.blockedKeywords) {
      const rule = normalizeEntry(blocked);
      if (rule === proc || browserEntryMatches(cleanLower, site, blocked, 'block')) {
        const statsKey = site?.label ?? (rule === proc ? desktopAppName(proc, '') : rule);
        return { verdict: 'distracted', target, statsKey, explicitlyBlocked: true };
      }
    }
    if (preset.browserKeywords.some((kw) => browserEntryMatches(cleanLower, site, kw, 'allow'))) {
      return { verdict: 'focus', target, statsKey: '', explicitlyBlocked: false };
    }
    return {
      verdict: preset.allowUnknownBrowsers ? 'focus' : 'distracted',
      target,
      statsKey: site?.label ?? OTHER_SITE_KEY,
      explicitlyBlocked: false,
    };
  }

  // 3. Desktop app: an app the user allowed wins, even if it is also on the blocked list.
  if (preset.apps.some((appRule) => desktopEntryMatches(proc, target, appRule))) {
    return { verdict: 'focus', target, statsKey: '', explicitlyBlocked: false };
  }
  const blockedRule = preset.blockedKeywords.find((blocked) => desktopEntryMatches(proc, target, blocked));
  if (blockedRule !== undefined) {
    return { verdict: 'distracted', target, statsKey: desktopStatsKey(proc, blockedRule), explicitlyBlocked: true };
  }
  return { verdict: 'distracted', target, statsKey: desktopStatsKey(proc, null), explicitlyBlocked: false };
}

export function defaultPresets(lang: Lang): Preset[] {
  const commonBlocked = ['youtube', 'tiktok', 'instagram', 'reddit', 'netflix', 'twitch', 'discord.exe', 'steam.exe', 'epicgameslauncher.exe'];
  return [
    {
      id: 'project',
      name: t(lang, 'presetProject'),
      emoji: '🚀',
      apps: [
        'code.exe',
        'cursor.exe',
        'devenv.exe',
        'windowsterminal.exe',
        'powershell.exe',
        'idea64.exe',
        'pycharm64.exe',
        'webstorm64.exe',
        'zed.exe',
        'figma.exe',
        'obsidian.exe',
      ],
      browserKeywords: ['github', 'gitlab', 'stackoverflow', 'mdn', 'localhost', 'claude', 'chatgpt', 'rust'],
      blockedKeywords: [...commonBlocked],
      blockedIps: [],
      allowUnknownBrowsers: false,
    },
    {
      id: 'work',
      name: t(lang, 'presetWork'),
      emoji: '💼',
      apps: [
        'winword.exe',
        'excel.exe',
        'powerpnt.exe',
        'outlook.exe',
        'ms-teams.exe',
        'slack.exe',
        'notion.exe',
        'figma.exe',
        'acrobat.exe',
      ],
      browserKeywords: ['gmail', 'calendar', 'google docs', 'google sheets', 'notion', 'slack', 'linear', 'figma', 'jira'],
      blockedKeywords: [...commonBlocked],
      blockedIps: [],
      allowUnknownBrowsers: false,
    },
    {
      id: 'study',
      name: t(lang, 'presetStudy'),
      emoji: '📚',
      apps: [
        'winword.exe',
        'onenote.exe',
        'obsidian.exe',
        'notion.exe',
        'anki.exe',
        'acrobat.exe',
        'acrord32.exe',
        'sumatrapdf.exe',
      ],
      browserKeywords: ['wikipedia', 'khan academy', 'coursera', 'google docs', 'classroom', 'claude', 'deepl', 'scholar', 'pdf', 'overleaf'],
      blockedKeywords: [...commonBlocked],
      blockedIps: [],
      allowUnknownBrowsers: false,
    },
    {
      id: 'writing',
      name: t(lang, 'presetWriting'),
      emoji: '✍️',
      apps: ['winword.exe', 'obsidian.exe', 'notion.exe', 'notepad.exe', 'notepad++.exe', 'typora.exe'],
      browserKeywords: ['google docs', 'notion', 'deepl', 'wordreference', 'thesaurus'],
      blockedKeywords: [...commonBlocked, 'x.com', 'twitter', 'facebook'],
      blockedIps: [],
      allowUnknownBrowsers: false,
    },
  ];
}

// ==================== TEACHING A PRESET ====================
// "Allow this session" lasts until the session ends, so the same false alarm came back every
// day. These helpers turn a nudge (or a row in Insights) into a lasting change to the preset:
// "always allow" adds the app or site to the allowed lists, "always distracting" to the blocked
// list, and each takes it off the other side so the two never fight.

/** Preset entries that stand for one app or site. */
export interface PresetEntries {
  /** Windows apps, as .exe names ("discord.exe"). */
  apps: string[];
  /** Sites or keywords, the way the preset lists write them ("youtube", "x.com"). */
  sites: string[];
}

/** How preset lists name a known site: its name ("youtube"), or its domain when the name is too short ("x.com"). */
function siteEntry(site: KnownSite): string {
  const name = site.names[0];
  return name.length >= 3 ? name : (site.domains[0] ?? name);
}

/**
 * The entries for the window in front, or null when it can't be named safely. An unknown page
 * or a Store app is only known by its window title (a document, an email subject), which must
 * not end up in the saved preset: those stay "allow this session" only. `preset`: the one being
 * taught, so its site names are never taken for an Edge profile name.
 */
export function entriesForWindow(processName: string, windowTitle: string, preset?: Preset): PresetEntries | null {
  const proc = normalizeProcess(processName);
  const reserved = preset ? listNames(preset) : NO_RESERVED_NAMES;
  const probe: ActiveWindow = { processName, windowTitle, exePath: '', isSelf: false, idleSeconds: 0, timestamp: 0 };
  if (isNeutralWindow(probe, reserved)) return null;
  if (isBrowserProcess(proc)) {
    const site = detectSite(cleanBrowserTitle(windowTitle, reserved).toLowerCase());
    return site ? { apps: [], sites: [siteEntry(site)] } : null;
  }
  if (proc === 'applicationframehost.exe' || !proc.endsWith('.exe')) return null;
  return { apps: [proc], sites: [] };
}

/**
 * The entries behind a name in the saved stats (Insights). Those names never come from a title:
 * a well-known site or app, an .exe-based app name ("Vlc"), an entry from the user's own lists,
 * or an "other" bucket (which can't be taught: null).
 */
export function entriesForDetour(name: string): PresetEntries | null {
  if (!name || name === OTHER_SITE_KEY || name === OTHER_APP_KEY || name === OTHER_LEGACY_KEY) return null;
  const site = KNOWN_SITES.find((s) => s.label === name);
  const exe = Object.keys(FRIENDLY_APP_NAMES).find((p) => FRIENDLY_APP_NAMES[p] === name && !BROWSER_PROCS.has(p));
  if (site || exe) return { apps: exe ? [exe] : [], sites: site ? [siteEntry(site)] : [] };
  // A browser counted as itself (its .exe was on the blocked list): not something to allow or block from here.
  if (Object.entries(FRIENDLY_APP_NAMES).some(([p, n]) => n === name && BROWSER_PROCS.has(p))) return null;
  // Another app, named after its .exe ("Vlc" for vlc.exe; see desktopAppName).
  if (/^[A-Z][\p{L}\p{N}_.+-]*$/u.test(name) && !name.includes('.')) {
    return { apps: [`${name.toLowerCase()}.exe`], sites: [] };
  }
  const entry = normalizeEntry(name);
  if (!entry) return null;
  if (entry.endsWith('.exe')) return { apps: [entry], sites: [] };
  // An entry from the user's own lists: a site keyword, or a Store app's name. Both lists, since
  // an app rule only ever matches an app's name and a site rule only a browser tab.
  return { apps: entry.includes('.') ? [] : [entry], sites: [entry] };
}

/** Do two list entries stand for the same app or site ("discord.exe" and "discord", "youtube" and "youtube.com")? */
export function sameEntry(a: string, b: string): boolean {
  const x = normalizeEntry(a);
  const y = normalizeEntry(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const xExe = x.endsWith('.exe');
  const yExe = y.endsWith('.exe');
  if (xExe && yExe) return FRIENDLY_APP_NAMES[x] !== undefined && FRIENDLY_APP_NAMES[x] === FRIENDLY_APP_NAMES[y];
  if (xExe !== yExe) {
    const [exe, other] = xExe ? [x, y] : [y, x];
    const c = compact(other);
    return c === compact(exe.replace(/\.exe$/, '')) || c === compact(FRIENDLY_APP_NAMES[exe] ?? '');
  }
  const sx = siteForEntry(x);
  return sx !== null && sx === siteForEntry(y);
}

function withAdded(list: string[], add: string[]): string[] {
  const out = [...list];
  for (const entry of add) if (!out.some((e) => sameEntry(e, entry))) out.push(entry);
  return out;
}

function without(list: string[], drop: string[]): string[] {
  return list.filter((e) => !drop.some((d) => sameEntry(e, d)));
}

/** The address in an entry ("example.com/games" is on "example.com"), or '' for a word or an app. */
function hostOf(entry: string): string {
  const e = normalizeEntry(entry);
  const host = e.split(/[/?#]/)[0];
  return host.includes('.') && !e.endsWith('.exe') ? host : '';
}

/** The preset with these entries always allowed ('allow') or always counted as a distraction ('block'). */
export function teachPreset(preset: Preset, entries: PresetEntries, as: 'allow' | 'block'): Preset {
  const all = [...entries.apps, ...entries.sites];
  if (as === 'allow') {
    // Blocked sites are checked first, so a leftover block would win over the new allow. A title
    // never tells the page, so blocking example.com/games blocks all of example.com. A blocked
    // .exe never stops a site: it stays unless the app itself is allowed.
    const hosts = entries.sites.map(hostOf).filter(Boolean);
    const inTheWay = (x: string) =>
      (normalizeEntry(x).endsWith('.exe') ? entries.apps : all).some((e) => sameEntry(x, e)) || hosts.includes(hostOf(x));
    return {
      ...preset,
      apps: withAdded(preset.apps, entries.apps),
      browserKeywords: withAdded(preset.browserKeywords, entries.sites),
      blockedKeywords: preset.blockedKeywords.filter((x) => !inTheWay(x)),
    };
  }
  return {
    ...preset,
    // An allowed app wins over a blocked one, so it has to leave the allowed list.
    apps: without(preset.apps, entries.apps),
    browserKeywords: without(preset.browserKeywords, entries.sites),
    blockedKeywords: withAdded(preset.blockedKeywords, all),
  };
}

/** How the preset treats these entries already: all allowed, all blocked, or neither. */
export function presetTreats(preset: Preset, entries: PresetEntries): 'allow' | 'block' | null {
  const all = [...entries.apps, ...entries.sites];
  if (all.length === 0) return null;
  const has = (list: string[], e: string) => list.some((x) => sameEntry(x, e));
  if (all.every((e) => has(preset.blockedKeywords, e))) return 'block';
  const allowed =
    entries.apps.every((e) => has(preset.apps, e)) && entries.sites.every((e) => has(preset.browserKeywords, e));
  return allowed ? 'allow' : null;
}
