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
  'dwm.exe',
  'textinputhost.exe',
  'pop-out-windows.exe',
  'pop_out.exe',
]);

const NEUTRAL_EXPLORER_TITLES = new Set([
  '',
  'program manager',
  'task switching',
  'start',
  'inicio',
  'search',
  'búsqueda',
  'rechercher',
  '搜索',
  'بحث',
  'windows shell experience host',
]);

const NEUTRAL_BROWSER_TITLE_PATTERNS = [
  /^new tab$/i,
  /^nueva pestaña$/i,
  /^新标签页$/i,
  /^nouvel onglet$/i,
  /^علامة تبويب جديدة$/i,
  /^inprivate$/i,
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

/** Well-known sites extracted cleanly from browser window titles for readable nudges & stats. */
const KNOWN_SITES: Array<[RegExp, string]> = [
  [/\byoutube\b/i, 'YouTube'],
  [/\bnetflix\b/i, 'Netflix'],
  [/\btwitch\b/i, 'Twitch'],
  [/\breddit\b/i, 'Reddit'],
  [/\binstagram\b/i, 'Instagram'],
  [/\btiktok\b/i, 'TikTok'],
  [/\bfacebook\b/i, 'Facebook'],
  [/\b(?:twitter|x\.com|home \/ x|\/ x)\b/i, 'X'],
  [/\bdisney\+/i, 'Disney+'],
  [/\bprime video\b/i, 'Prime Video'],
  [/\bgithub\b/i, 'GitHub'],
  [/\bgitlab\b/i, 'GitLab'],
  [/\bstack overflow\b/i, 'Stack Overflow'],
  [/\bmdn\b|developer\.mozilla/i, 'MDN'],
  [/\bgoogle docs\b|docs\.google/i, 'Google Docs'],
  [/\bgoogle sheets\b/i, 'Google Sheets'],
  [/\bgoogle slides\b/i, 'Google Slides'],
  [/\bgoogle calendar\b/i, 'Google Calendar'],
  [/\bgmail\b|mail\.google/i, 'Gmail'],
  [/\bnotion\b/i, 'Notion'],
  [/\bfigma\b/i, 'Figma'],
  [/\blinear\b/i, 'Linear'],
  [/\bwikipedia\b/i, 'Wikipedia'],
  [/\bkhan academy\b/i, 'Khan Academy'],
  [/\bcoursera\b/i, 'Coursera'],
  [/\bclaude\b/i, 'Claude'],
  [/\bchatgpt\b/i, 'ChatGPT'],
  [/\bdeepl\b/i, 'DeepL'],
  [/\blocalhost\b|127\.0\.0\.1/i, 'localhost'],
];

export function normalizeEntry(raw: string): string {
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

/** Strip browser suffix (including Edge's U+200B zero-width space) to get the clean page title. */
export function cleanBrowserTitle(title: string): string {
  let clean = title.replace(/\u200b/g, '').trim();
  const suffixes = [
    /\s+[-–—]\s+google chrome$/i,
    /\s+[-–—]\s+microsoft\s*edge$/i,
    /\s+[-–—]\s+mozilla firefox$/i,
    /\s+[-–—]\s+brave$/i,
    /\s+[-–—]\s+opera(?:\s+gx)?$/i,
    /\s+[-–—]\s+vivaldi$/i,
    /\s+[-–—]\s+arc$/i,
    /\s+[-–—]\s+zen browser$/i,
    /\s+[-–—]\s+personal\s+[-–—]\s+microsoft\s*edge$/i,
    /\s+[-–—]\s+work\s+[-–—]\s+microsoft\s*edge$/i,
  ];
  for (const re of suffixes) {
    clean = clean.replace(re, '').trim();
  }
  // Edge sometimes shows "Page - Profile - Microsoft Edge" or "and 5 more pages"
  clean = clean.replace(/\s+and\s+\d+\s+more\s+pages?$/i, '').trim();
  clean = clean.replace(/\s+y\s+\d+\s+páginas?\s+más$/i, '').trim();
  // Remove leading notification counts like "(3) YouTube"
  clean = clean.replace(/^\(\d+\+?\)\s*/, '').trim();
  return clean;
}

export function isNeutralWindow(win: ActiveWindow): boolean {
  if (win.isSelf) return true;
  const proc = normalizeProcess(win.processName);
  if (!proc) return true;
  if (NEUTRAL_PROCS.has(proc)) return true;

  const titleLower = win.windowTitle.replace(/\u200b/g, '').trim().toLowerCase();
  if (proc === 'explorer.exe' && NEUTRAL_EXPLORER_TITLES.has(titleLower)) {
    return true;
  }
  if (proc === 'applicationframehost.exe' && !titleLower) {
    return true;
  }
  if (isBrowserProcess(proc)) {
    const clean = cleanBrowserTitle(win.windowTitle);
    if (!clean) return true;
    if (NEUTRAL_BROWSER_TITLE_PATTERNS.some((re) => re.test(clean))) return true;
  }
  return false;
}

/** Produce a concise, readable label for what the user is currently looking at. */
export function friendlyTarget(win: ActiveWindow): string {
  const proc = normalizeProcess(win.processName);
  if (isBrowserProcess(proc)) {
    const clean = cleanBrowserTitle(win.windowTitle);
    for (const [re, name] of KNOWN_SITES) {
      if (re.test(clean)) return name;
    }
    if (clean) {
      // Take the last segment after " - " or " | " if short, else truncate nicely
      const segments = clean.split(/\s+[|–—-]\s+/).filter(Boolean);
      const best = segments.length > 1 && segments[segments.length - 1].length <= 28
        ? segments[segments.length - 1]
        : clean;
      return best.length > 32 ? best.slice(0, 31).trimEnd() + '…' : best;
    }
    return FRIENDLY_APP_NAMES[proc] ?? proc.replace(/\.exe$/i, '');
  }

  // UWP apps hosted inside ApplicationFrameHost.exe use their window title as app name
  if (proc === 'applicationframehost.exe' && win.windowTitle.trim()) {
    const t = win.windowTitle.trim();
    return t.length > 32 ? t.slice(0, 31).trimEnd() + '…' : t;
  }

  if (FRIENDLY_APP_NAMES[proc]) return FRIENDLY_APP_NAMES[proc];
  if (proc) {
    const bare = proc.replace(/\.exe$/i, '');
    return bare.charAt(0).toUpperCase() + bare.slice(1);
  }
  return win.windowTitle.trim() || 'Windows';
}

function matchesAppRule(proc: string, titleLower: string, rawRule: string): boolean {
  const rule = normalizeEntry(rawRule);
  if (!rule) return false;
  const procNoExt = proc.replace(/\.exe$/, '');
  const ruleNoExt = rule.replace(/\.exe$/, '');
  if (proc === rule || procNoExt === ruleNoExt) return true;
  // Also allow matching UWP apps or friendly names via window title
  if (titleLower && ruleNoExt.length >= 2 && titleLower.includes(ruleNoExt)) return true;
  return false;
}

function matchesKeyword(haystackLower: string, rawRule: string): boolean {
  const rule = normalizeEntry(rawRule);
  if (!rule) return false;
  if (haystackLower.includes(rule)) return true;
  // Also match domain root if user typed "github.com" and browser title says "GitHub"
  const dotIdx = rule.indexOf('.');
  if (dotIdx > 2) {
    const root = rule.slice(0, dotIdx);
    if (root !== 'docs' && root !== 'mail' && root !== 'app' && haystackLower.includes(root)) {
      return true;
    }
  }
  return false;
}

export type WindowVerdict = 'focus' | 'distracted' | 'neutral';

export function evaluateActiveWindow(
  win: ActiveWindow,
  preset: Preset,
  tempAllowed: string[] = [],
): { verdict: WindowVerdict; target: string; explicitlyBlocked: boolean } {
  const target = friendlyTarget(win);
  if (isNeutralWindow(win)) {
    return { verdict: 'neutral', target, explicitlyBlocked: false };
  }

  const proc = normalizeProcess(win.processName);
  const titleLower = win.windowTitle.replace(/\u200b/g, '').toLowerCase();
  const targetLower = target.toLowerCase();

  // 1. User clicked "Allow this session" for this target/app
  if (
    tempAllowed.some((allowed) => {
      const a = normalizeEntry(allowed);
      return a && (a === targetLower || a === proc || matchesAppRule(proc, titleLower, a));
    })
  ) {
    return { verdict: 'focus', target, explicitlyBlocked: false };
  }

  // 2. Explicit "Always distracting" blocklist takes priority
  for (const blocked of preset.blockedKeywords) {
    if (matchesAppRule(proc, titleLower, blocked) || matchesKeyword(`${titleLower} ${targetLower}`, blocked)) {
      return { verdict: 'distracted', target, explicitlyBlocked: true };
    }
  }

  // 3. Browser window: match tab title against browserKeywords
  if (isBrowserProcess(proc)) {
    const cleanLower = cleanBrowserTitle(win.windowTitle).toLowerCase();
    const combined = `${cleanLower} ${targetLower}`;
    if (preset.browserKeywords.some((kw) => matchesKeyword(combined, kw))) {
      return { verdict: 'focus', target, explicitlyBlocked: false };
    }
    return { verdict: preset.allowUnknownBrowsers ? 'focus' : 'distracted', target, explicitlyBlocked: false };
  }

  // 4. Desktop app: match process name or title against preset.apps
  if (preset.apps.some((appRule) => matchesAppRule(proc, titleLower, appRule))) {
    return { verdict: 'focus', target, explicitlyBlocked: false };
  }

  return { verdict: 'distracted', target, explicitlyBlocked: false };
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
