// Offline visual icon catalog for popular Windows apps & websites.
// 100% local inline SVG paths (zero external CDNs, zero network calls).
// Every known app/site gets a crisp custom brand-colored squircle icon;
// unknown custom entries get a deterministic tinted glyph + monogram.

export type CatalogKind = 'app' | 'site' | 'distraction';
export type CatalogCategory = 'code' | 'work' | 'study' | 'media';

export interface CatalogItem {
  /** Stored value inside Preset.apps / browserKeywords / blockedKeywords. */
  value: string;
  /** Human-readable display label (e.g. "VS Code", "YouTube"). */
  label: string;
  /** Subtle subtitle shown in list & modal (e.g. "code.exe", "youtube.com"). */
  subtitle: string;
  /** Primary target section where this item typically belongs. */
  kind: CatalogKind;
  category: CatalogCategory;
  /** Accent hex color used for the tinted squircle icon badge. */
  color: string;
  /** Inner SVG markup rendered inside a 24x24 viewBox. */
  svg: string;
  /** Additional lowercase aliases matched when resolving an existing preset entry. */
  aliases?: string[];
}

export const CATALOG: CatalogItem[] = [
  // ==================== CODE & DEV ====================
  {
    value: 'code.exe',
    label: 'VS Code',
    subtitle: 'code.exe',
    kind: 'app',
    category: 'code',
    color: '#007ACC',
    aliases: ['code', 'code - insiders.exe', 'vscode'],
    svg: '<path d="M17.5 3.8 20 5v14l-2.5 1.2L9.6 13.6 5.5 17 4 15.8V8.2L5.5 7l4.1 3.4L17.5 3.8Zm-.5 4.1-4.8 4.1 4.8 4.1V7.9Z" fill="currentColor"/>',
  },
  {
    value: 'cursor.exe',
    label: 'Cursor',
    subtitle: 'cursor.exe',
    kind: 'app',
    category: 'code',
    color: '#38BDF8',
    aliases: ['cursor'],
    svg: '<path d="M12 2.8 20 7.4v9.2L12 21.2 4 16.6V7.4L12 2.8Zm0 2.5L6.5 8.5v7L12 18.7l5.5-3.2v-7L12 5.3Zm-1.2 3.2 4.8 3.5-4.8 3.5v-7Z" fill="currentColor"/>',
  },
  {
    value: 'windowsterminal.exe',
    label: 'Windows Terminal',
    subtitle: 'windowsterminal.exe',
    kind: 'app',
    category: 'code',
    color: '#94A3B8',
    aliases: ['wt.exe', 'wt', 'cmd.exe', 'terminal'],
    svg: '<rect x="3" y="4.5" width="18" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="m7.5 9.5 3 2.5-3 2.5M12.5 14.5h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'powershell.exe',
    label: 'PowerShell',
    subtitle: 'powershell.exe',
    kind: 'app',
    category: 'code',
    color: '#3B82F6',
    aliases: ['pwsh.exe', 'pwsh', 'powershell'],
    svg: '<rect x="3" y="4.5" width="18" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="m7 9.5 3.2 2.5L7 14.5M12 14.5h4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'devenv.exe',
    label: 'Visual Studio',
    subtitle: 'devenv.exe',
    kind: 'app',
    category: 'code',
    color: '#A855F7',
    aliases: ['devenv', 'visual studio'],
    svg: '<path d="M16.8 3.5 20.5 5.4v13.2l-3.7 1.9L9.8 14l-4.2 3.4L3.5 16V8l2.1-1.4L9.8 10l7-6.5Zm-.3 4.6L12 12l4.5 3.9V8.1Z" fill="currentColor"/>',
  },
  {
    value: 'idea64.exe',
    label: 'IntelliJ IDEA',
    subtitle: 'idea64.exe',
    kind: 'app',
    category: 'code',
    color: '#F43F5E',
    aliases: ['idea64', 'rider64.exe', 'clion64.exe', 'jetbrains'],
    svg: '<rect x="4" y="4" width="16" height="16" rx="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.5 8.5v5M12 8.5h3v3.8a1.7 1.7 0 0 1-3 1.1M8.5 16.5h6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'pycharm64.exe',
    label: 'PyCharm',
    subtitle: 'pycharm64.exe',
    kind: 'app',
    category: 'code',
    color: '#22C55E',
    aliases: ['pycharm', 'pycharm64'],
    svg: '<rect x="4" y="4" width="16" height="16" rx="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 14V8.5h2.2a1.8 1.8 0 0 1 0 3.6H8M16 9.3a2.4 2.4 0 1 0 0 3.9M8 16.5h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'webstorm64.exe',
    label: 'WebStorm',
    subtitle: 'webstorm64.exe',
    kind: 'app',
    category: 'code',
    color: '#06B6D4',
    aliases: ['webstorm', 'webstorm64'],
    svg: '<rect x="4" y="4" width="16" height="16" rx="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="m7.2 8.5 1.3 5 1.4-3.3 1.4 3.3 1.3-5M15.8 9.2c-1.3-.6-2.3.1-1.9 1.1.3.7 2 .8 2.1 1.9.1 1.2-1.2 1.7-2.4 1.1M8 16.5h5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'zed.exe',
    label: 'Zed',
    subtitle: 'zed.exe',
    kind: 'app',
    category: 'code',
    color: '#60A5FA',
    aliases: ['zed'],
    svg: '<path d="M5 6h14l-9.5 12H19M5 10h6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'github',
    label: 'GitHub',
    subtitle: 'github.com',
    kind: 'site',
    category: 'code',
    color: '#E2E8F0',
    aliases: ['github.com'],
    svg: '<path d="M12 3a9 9 0 0 0-2.85 17.54c.45.08.62-.2.62-.43v-1.5c-2.52.55-3.05-1.2-3.05-1.2-.41-1.05-1-1.33-1-1.33-.82-.56.06-.55.06-.55.9.06 1.38.93 1.38.93.8 1.38 2.11.98 2.62.75.08-.58.31-.98.57-1.2-2.01-.23-4.12-1-4.12-4.47 0-.99.35-1.8.93-2.43-.09-.23-.4-1.15.09-2.4 0 0 .76-.24 2.48.93a8.6 8.6 0 0 1 4.52 0c1.72-1.17 2.48-.93 2.48-.93.49 1.25.18 2.17.09 2.4.58.63.93 1.44.93 2.43 0 3.48-2.12 4.24-4.14 4.46.33.28.62.84.62 1.69v2.5c0 .24.16.52.62.43A9 9 0 0 0 12 3Z" fill="currentColor"/>',
  },
  {
    value: 'gitlab',
    label: 'GitLab',
    subtitle: 'gitlab.com',
    kind: 'site',
    category: 'code',
    color: '#FC6D26',
    aliases: ['gitlab.com'],
    svg: '<path d="m12 19.6 3.2-9.8H8.8L12 19.6Zm0 0-7.5-5.5a.9.9 0 0 1-.3-1l2.1-6.5c.2-.6 1-.6 1.2 0L8.8 9.8H15.2l1.3-3.2c.2-.6 1-.6 1.2 0l2.1 6.5a.9.9 0 0 1-.3 1L12 19.6Z" fill="currentColor"/>',
  },
  {
    value: 'stackoverflow',
    label: 'Stack Overflow',
    subtitle: 'stackoverflow.com',
    kind: 'site',
    category: 'code',
    color: '#F48024',
    aliases: ['stack overflow', 'stackoverflow.com'],
    svg: '<path d="M5.5 14.5v5h13v-5M8.2 16.5h7.6M8.5 13.6l7.4 1.6M9.5 10.6l6.9 3.2M11.3 7.8l5.8 4.8M14 5.3l4.2 6.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    value: 'mdn',
    label: 'MDN Docs',
    subtitle: 'developer.mozilla.org',
    kind: 'site',
    category: 'code',
    color: '#38BDF8',
    aliases: ['developer.mozilla.org', 'docs'],
    svg: '<path d="M4.5 6.5h5.2a2.8 2.8 0 0 1 2.3 1.2 2.8 2.8 0 0 1 2.3-1.2h5.2v11h-5.5a2.2 2.2 0 0 0-2 1.2 2.2 2.2 0 0 0-2-1.2H4.5v-11Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M12 7.7v11" stroke="currentColor" stroke-width="1.7"/>',
  },
  {
    value: 'rust',
    label: 'Rust & Cargo',
    subtitle: 'doc.rust-lang.org',
    kind: 'site',
    category: 'code',
    color: '#FB923C',
    aliases: ['rust-lang.org', 'docs.rs', 'tauri'],
    svg: '<circle cx="12" cy="12" r="5.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3.5v2.5M12 18v2.5M3.5 12H6M18 12h2.5M5.8 5.8l1.8 1.8M16.4 16.4l1.8 1.8M18.2 5.8l-1.8 1.8M7.6 16.4l-1.8 1.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    value: 'localhost',
    label: 'Localhost',
    subtitle: 'localhost / 127.0.0.1',
    kind: 'site',
    category: 'code',
    color: '#34D399',
    aliases: ['127.0.0.1'],
    svg: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.8 9.2 6.2 12l2.6 2.8M15.2 9.2 17.8 12l-2.6 2.8M13 8.5l-2 7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'claude',
    label: 'Claude',
    subtitle: 'claude.ai',
    kind: 'site',
    category: 'code',
    color: '#F59E0B',
    aliases: ['claude.ai'],
    svg: '<path d="M12 3.5v17M3.5 12h17M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  },
  {
    value: 'chatgpt',
    label: 'ChatGPT',
    subtitle: 'chatgpt.com',
    kind: 'site',
    category: 'code',
    color: '#10B981',
    aliases: ['openai', 'chatgpt.com'],
    svg: '<circle cx="12" cy="12" r="7.8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 7.2v9.6M7.8 9.6l8.4 4.8M16.2 9.6l-8.4 4.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  },

  // ==================== WORK & DESIGN ====================
  {
    value: 'figma.exe',
    label: 'Figma',
    subtitle: 'figma.exe',
    kind: 'app',
    category: 'work',
    color: '#A259FF',
    aliases: ['figma', 'figma.com'],
    svg: '<path d="M9.5 4h2.5v5H9.5a2.5 2.5 0 1 1 0-5Zm2.5 0h2.5a2.5 2.5 0 1 1 0 5H12V4ZM9.5 9h2.5v5H9.5a2.5 2.5 0 1 1 0-5Zm0 5H12v2.5a2.5 2.5 0 1 1-2.5-2.5Zm5-5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  },
  {
    value: 'notion.exe',
    label: 'Notion',
    subtitle: 'notion.exe',
    kind: 'app',
    category: 'work',
    color: '#E2E8F0',
    aliases: ['notion', 'notion.so'],
    svg: '<rect x="4.5" y="4" width="15" height="16" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M8.5 15.8V8.2l7 7.6V8.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'slack.exe',
    label: 'Slack',
    subtitle: 'slack.exe',
    kind: 'app',
    category: 'work',
    color: '#E01E5A',
    aliases: ['slack', 'slack.com'],
    svg: '<path d="M9.5 4.5v15M14.5 4.5v15M4.5 9.5h15M4.5 14.5h15" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
  },
  {
    value: 'winword.exe',
    label: 'Microsoft Word',
    subtitle: 'winword.exe',
    kind: 'app',
    category: 'work',
    color: '#2B579A',
    aliases: ['winword', 'word'],
    svg: '<rect x="4" y="4" width="16" height="16" rx="2.8" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="m7.3 8.6 1.7 6.8 2-4.6 2 4.6 1.7-6.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'excel.exe',
    label: 'Microsoft Excel',
    subtitle: 'excel.exe',
    kind: 'app',
    category: 'work',
    color: '#217346',
    aliases: ['excel'],
    svg: '<rect x="4" y="4" width="16" height="16" rx="2.8" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="m8.8 8.5 6.4 7M15.2 8.5l-6.4 7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  },
  {
    value: 'powerpnt.exe',
    label: 'PowerPoint',
    subtitle: 'powerpnt.exe',
    kind: 'app',
    category: 'work',
    color: '#D24726',
    aliases: ['powerpnt', 'powerpoint'],
    svg: '<rect x="4" y="4" width="16" height="16" rx="2.8" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M9.5 16V8.5h3.2a2.4 2.4 0 0 1 0 4.8H9.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'outlook.exe',
    label: 'Outlook',
    subtitle: 'outlook.exe',
    kind: 'app',
    category: 'work',
    color: '#0078D4',
    aliases: ['outlook', 'olk.exe', 'olk'],
    svg: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="m4.5 7 7.5 5.5L19.5 7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'ms-teams.exe',
    label: 'Microsoft Teams',
    subtitle: 'ms-teams.exe',
    kind: 'app',
    category: 'work',
    color: '#6264A7',
    aliases: ['teams.exe', 'teams', 'ms-teams'],
    svg: '<circle cx="15.5" cy="7.5" r="2.2" fill="currentColor"/><rect x="4" y="7" width="9" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M6.5 10h4M8.5 10v3.5M14.5 12h4a1.5 1.5 0 0 1 1.5 1.5V16a3 3 0 0 1-3 3h-1.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    value: 'msedge.exe',
    label: 'Microsoft Edge',
    subtitle: 'msedge.exe',
    kind: 'app',
    category: 'work',
    color: '#0EA5E9',
    aliases: ['msedge', 'edge'],
    svg: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M5.2 13.5c1.5-2.6 5.2-3.3 8.2-1.8 2 1 3.5.7 4.4-.5M8.5 19.2c-1.8-2.4-.5-6.2 2.8-7.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    value: 'chrome.exe',
    label: 'Google Chrome',
    subtitle: 'chrome.exe',
    kind: 'app',
    category: 'work',
    color: '#FBBF24',
    aliases: ['chrome'],
    svg: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12 8.8h7.4M9.2 13.6 5.6 7.4M14.8 13.6l-3.6 6.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  },
  {
    value: 'firefox.exe',
    label: 'Firefox',
    subtitle: 'firefox.exe',
    kind: 'app',
    category: 'work',
    color: '#FB923C',
    aliases: ['firefox'],
    svg: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M15.8 7.5c-2.6.2-4.6 2-4.8 4.6-.2 2.4 1.6 4.2 4 4.1 1.8-.1 3.2-1.2 3.8-2.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  },
  {
    value: 'brave.exe',
    label: 'Brave',
    subtitle: 'brave.exe',
    kind: 'app',
    category: 'work',
    color: '#F97316',
    aliases: ['brave'],
    svg: '<path d="M6.5 5h11l1.5 5-7 10-7-10L6.5 5Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="m9.5 10.5 2.5 2.5 2.5-2.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'gmail',
    label: 'Gmail',
    subtitle: 'mail.google.com',
    kind: 'site',
    category: 'work',
    color: '#EA4335',
    aliases: ['mail.google', 'mail.google.com'],
    svg: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="m4.5 7 7.5 5.4L19.5 7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'google docs',
    label: 'Google Docs',
    subtitle: 'docs.google.com',
    kind: 'site',
    category: 'work',
    color: '#4285F4',
    aliases: ['docs.google', 'docs.google.com'],
    svg: '<path d="M6.5 3.5h7.5L18.5 8v12.5h-12V3.5Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9 11h6M9 14.2h6M9 17.4h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    value: 'google sheets',
    label: 'Google Sheets',
    subtitle: 'sheets.google.com',
    kind: 'site',
    category: 'work',
    color: '#22C55E',
    aliases: ['sheets.google.com', 'sheets'],
    svg: '<rect x="5" y="4" width="14" height="16" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M5 9.5h14M5 14.5h14M10.5 9.5V20" stroke="currentColor" stroke-width="1.7"/>',
  },
  {
    value: 'calendar',
    label: 'Google Calendar',
    subtitle: 'calendar.google.com',
    kind: 'site',
    category: 'work',
    color: '#3B82F6',
    aliases: ['calendar.google.com', 'google calendar'],
    svg: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M8 3.5v3.5M16 3.5v3.5M4 10h16M9.5 14.5h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    value: 'linear',
    label: 'Linear',
    subtitle: 'linear.app',
    kind: 'site',
    category: 'work',
    color: '#818CF8',
    aliases: ['linear.app'],
    svg: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="m7 12.5 4.5 4.5M6.5 9.2 14.8 17.5M9.2 6.5l8.3 8.3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    value: 'jira',
    label: 'Jira',
    subtitle: 'atlassian.net',
    kind: 'site',
    category: 'work',
    color: '#2684FF',
    aliases: ['atlassian'],
    svg: '<path d="M12 4 19 11l-7 9-7-9 7-7Zm0 4.5L8.8 11.7 12 15.5l3.2-3.8L12 8.5Z" fill="currentColor"/>',
  },

  // ==================== STUDY & WRITING ====================
  {
    value: 'obsidian.exe',
    label: 'Obsidian',
    subtitle: 'obsidian.exe',
    kind: 'app',
    category: 'study',
    color: '#A78BFA',
    aliases: ['obsidian'],
    svg: '<path d="M12.5 3 18.5 8l-2 9.5L11 21l-5.5-5.5L7.8 7.5 12.5 3Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M12.5 3 11 11.5l5.5 6M11 11.5l-5.5 4" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  },
  {
    value: 'onenote.exe',
    label: 'OneNote',
    subtitle: 'onenote.exe',
    kind: 'app',
    category: 'study',
    color: '#9333EA',
    aliases: ['onenote'],
    svg: '<rect x="4" y="4" width="16" height="16" rx="2.8" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M8.5 15.8V8.2l7 7.6V8.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'anki.exe',
    label: 'Anki',
    subtitle: 'anki.exe',
    kind: 'app',
    category: 'study',
    color: '#38BDF8',
    aliases: ['anki'],
    svg: '<path d="m12 3.8 2.4 5.1 5.6.7-4.1 3.9 1.1 5.6L12 16.4 7 19.1l1.1-5.6-4.1-3.9 5.6-.7L12 3.8Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>',
  },
  {
    value: 'acrobat.exe',
    label: 'PDF Reader',
    subtitle: 'acrobat.exe',
    kind: 'app',
    category: 'study',
    color: '#EF4444',
    aliases: ['acrord32.exe', 'sumatrapdf.exe', 'pdf'],
    svg: '<path d="M6.5 3.5h7.5L18.5 8v12.5h-12V3.5Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9 14.5h6M9 11.5h3.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    value: 'notepad.exe',
    label: 'Notepad',
    subtitle: 'notepad.exe',
    kind: 'app',
    category: 'study',
    color: '#60A5FA',
    aliases: ['notepad++.exe', 'typora.exe', 'sublime_text.exe'],
    svg: '<rect x="5" y="3.8" width="14" height="16.4" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    value: 'wikipedia',
    label: 'Wikipedia',
    subtitle: 'wikipedia.org',
    kind: 'site',
    category: 'study',
    color: '#CBD5E1',
    aliases: ['wikipedia.org'],
    svg: '<path d="m4.5 7 3.7 10 3.8-8.2 3.8 8.2L19.5 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'khan academy',
    label: 'Khan Academy',
    subtitle: 'khanacademy.org',
    kind: 'site',
    category: 'study',
    color: '#14BF96',
    aliases: ['khanacademy.org'],
    svg: '<path d="m12 4.5 8.5 4.2L12 13 3.5 8.7 12 4.5Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M6.5 10.6v4.6c0 1.4 2.5 2.8 5.5 2.8s5.5-1.4 5.5-2.8v-4.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  },
  {
    value: 'coursera',
    label: 'Coursera',
    subtitle: 'coursera.org',
    kind: 'site',
    category: 'study',
    color: '#3B82F6',
    aliases: ['coursera.org', 'classroom', 'scholar', 'overleaf'],
    svg: '<path d="M16.5 8.5A5.5 5.5 0 1 0 16.5 15.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  },
  {
    value: 'deepl',
    label: 'DeepL',
    subtitle: 'deepl.com',
    kind: 'site',
    category: 'study',
    color: '#0F2B46',
    aliases: ['deepl.com', 'wordreference', 'thesaurus'],
    svg: '<path d="M5 7h7M8.5 5v2c0 3.2-1.5 5.8-3.8 7.5M6.8 10.2c1 1.6 2.5 3.1 4.4 4.1M13 18l3.2-8.5L19.5 18M14.1 15.3h4.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  },

  // ==================== DISTRACTIONS, SOCIAL, MEDIA & GAMING ====================
  {
    value: 'youtube',
    label: 'YouTube',
    subtitle: 'youtube.com',
    kind: 'distraction',
    category: 'media',
    color: '#FF0033',
    aliases: ['youtube.com', 'youtu.be'],
    svg: '<rect x="3" y="6" width="18" height="12" rx="3.8" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="m10.2 9.4 5 2.6-5 2.6V9.4Z" fill="currentColor"/>',
  },
  {
    value: 'discord.exe',
    label: 'Discord',
    subtitle: 'discord.exe',
    kind: 'distraction',
    category: 'media',
    color: '#5865F2',
    aliases: ['discord'],
    svg: '<path d="M18.6 6.2a13.7 13.7 0 0 0-3.4-1.1l-.4.9a12 12 0 0 0-5.6 0l-.4-.9a13.7 13.7 0 0 0-3.4 1.1C3.3 9.4 2.7 12.6 3 15.7a13.8 13.8 0 0 0 4.2 2.1l.9-1.4a8.8 8.8 0 0 1-1.4-.7l.3-.2a9.8 9.8 0 0 0 10 0l.3.2a8.8 8.8 0 0 1-1.4.7l.9 1.4a13.8 13.8 0 0 0 4.2-2.1c.4-3.6-.6-6.7-2.4-9.5ZM9.2 13.8a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6Zm5.6 0a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6Z" fill="currentColor"/>',
  },
  {
    value: 'steam.exe',
    label: 'Steam',
    subtitle: 'steam.exe',
    kind: 'distraction',
    category: 'media',
    color: '#38BDF8',
    aliases: ['steam', 'steamwebhelper.exe'],
    svg: '<circle cx="15" cy="9" r="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8.5" cy="15.5" r="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m12.5 10.8-2.6 2.7M4 13.5l2.5 1.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  },
  {
    value: 'epicgameslauncher.exe',
    label: 'Epic Games',
    subtitle: 'epicgameslauncher.exe',
    kind: 'distraction',
    category: 'media',
    color: '#CBD5E1',
    aliases: ['epic games', 'epicgames'],
    svg: '<path d="M6 4.5h12v11.5L12 20l-6-4V4.5Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9.5 8.5h5M9.5 11.5h4M9.5 14.5h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    value: 'tiktok',
    label: 'TikTok',
    subtitle: 'tiktok.com',
    kind: 'distraction',
    category: 'media',
    color: '#FE2C55',
    aliases: ['tiktok.com'],
    svg: '<path d="M14 4.5v10.2a3.5 3.5 0 1 1-2.5-3.3M14 4.5c.8 2.1 2.4 3.4 4.5 3.6" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'instagram',
    label: 'Instagram',
    subtitle: 'instagram.com',
    kind: 'distraction',
    category: 'media',
    color: '#E1306C',
    aliases: ['instagram.com'],
    svg: '<rect x="4" y="4" width="16" height="16" rx="4.5" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="12" cy="12" r="3.4" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="16.5" cy="7.5" r="1.1" fill="currentColor"/>',
  },
  {
    value: 'reddit',
    label: 'Reddit',
    subtitle: 'reddit.com',
    kind: 'distraction',
    category: 'media',
    color: '#FF4500',
    aliases: ['reddit.com'],
    svg: '<ellipse cx="12" cy="14" rx="7.5" ry="5" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="9.3" cy="13.5" r="1.1" fill="currentColor"/><circle cx="14.7" cy="13.5" r="1.1" fill="currentColor"/><path d="M12 9 13.5 4.8l3.5.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="17.8" cy="5.8" r="1.2" fill="currentColor"/>',
  },
  {
    value: 'netflix',
    label: 'Netflix',
    subtitle: 'netflix.com',
    kind: 'distraction',
    category: 'media',
    color: '#E50914',
    aliases: ['netflix.com', 'prime video', 'disney+'],
    svg: '<path d="M7.5 19.5V4.5l9 15V4.5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    value: 'twitch',
    label: 'Twitch',
    subtitle: 'twitch.tv',
    kind: 'distraction',
    category: 'media',
    color: '#9146FF',
    aliases: ['twitch.tv'],
    svg: '<path d="M5 4h15v10.5L16 18.5h-3.5L9.5 21v-2.5H5V4Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M10.5 8.5v4M15 8.5v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  },
  {
    value: 'x.com',
    label: 'X / Twitter',
    subtitle: 'x.com',
    kind: 'distraction',
    category: 'media',
    color: '#E2E8F0',
    aliases: ['twitter', 'twitter.com', 'x'],
    svg: '<path d="m5 5 14 14M19 5 5 19" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>',
  },
  {
    value: 'facebook',
    label: 'Facebook',
    subtitle: 'facebook.com',
    kind: 'distraction',
    category: 'media',
    color: '#1877F2',
    aliases: ['facebook.com'],
    svg: '<path d="M14.5 20v-7h2.4l.4-2.8h-2.8V8.4c0-.8.3-1.4 1.5-1.4h1.4V4.5c-.3 0-1.1-.1-2.1-.1-2.2 0-3.6 1.3-3.6 3.7v2.1H9.3V13h2.4v7h2.8Z" fill="currentColor"/>',
  },
  {
    value: 'spotify.exe',
    label: 'Spotify',
    subtitle: 'spotify.exe',
    kind: 'app',
    category: 'media',
    color: '#1DB954',
    aliases: ['spotify'],
    svg: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 9.8c2.6-.7 5.6-.5 8 .6M8.6 12.7c2.1-.5 4.5-.3 6.5.6M9.3 15.4c1.6-.4 3.4-.2 4.9.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  },
  {
    value: 'whatsapp.exe',
    label: 'WhatsApp',
    subtitle: 'whatsapp.exe',
    kind: 'distraction',
    category: 'media',
    color: '#25D366',
    aliases: ['whatsapp'],
    svg: '<path d="M12 4a8 8 0 0 0-6.9 12l-1 3.7 3.8-1A8 8 0 1 0 12 4Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9.4 9.5c.3-.4.6-.3.9.2l.6 1.2c.2.3.1.6-.1.8l-.4.4c.5 1 1.4 1.8 2.4 2.3l.4-.4c.2-.2.6-.3.9-.1l1.2.6c.4.2.5.6.2.9-.5.6-1.4.9-2.2.7-2.2-.6-4.5-2.8-5-5-.2-.8.1-1.7.7-2.2Z" fill="currentColor"/>',
  },
  {
    value: 'telegram.exe',
    label: 'Telegram',
    subtitle: 'telegram.exe',
    kind: 'distraction',
    category: 'media',
    color: '#26A5E4',
    aliases: ['telegram'],
    svg: '<path d="m20 5-3 14.2c-.2 1-.8 1.2-1.6.7l-4.4-3.3-2.1 2c-.2.2-.4.4-.9.4l.3-4.5L16.5 7c.3-.3-.1-.5-.5-.2L6 13.1 1.7 11.7c-.9-.3-.9-.9.2-1.4L18.7 4c.8-.3 1.5.2 1.3 1Z" fill="currentColor"/>',
  },
];

const FALLBACK_COLORS = ['#5EEAD4', '#38BDF8', '#A78BFA', '#F472B6', '#FBBF24', '#34D399', '#FB923C'];

export interface ResolvedItemVisual {
  value: string;
  label: string;
  subtitle: string;
  color: string;
  svg: string;
  known: boolean;
}

function hashColor(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return FALLBACK_COLORS[h % FALLBACK_COLORS.length];
}

const APP_FALLBACK_SVG =
  '<rect x="4" y="4.5" width="16" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M4 9h16" stroke="currentColor" stroke-width="1.8"/><circle cx="7.2" cy="6.8" r=".8" fill="currentColor"/><circle cx="9.8" cy="6.8" r=".8" fill="currentColor"/>';

const SITE_FALLBACK_SVG =
  '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M4.5 12h15M12 4a11 11 0 0 1 0 16M12 4a11 11 0 0 0 0 16" fill="none" stroke="currentColor" stroke-width="1.6"/>';

/** Resolve any preset entry (e.g. "code.exe", "youtube", "my-custom.exe") to a crisp visual badge. */
export function resolveVisualItem(rawValue: string, isSite = false): ResolvedItemVisual {
  const clean = rawValue.trim().toLowerCase();
  const bare = clean.replace(/\.exe$/, '');

  const match = CATALOG.find((item) => {
    const iv = item.value.toLowerCase();
    const ib = iv.replace(/\.exe$/, '');
    if (iv === clean || ib === bare) return true;
    return item.aliases?.some((a) => a.toLowerCase() === clean || a.toLowerCase() === bare);
  });

  if (match) {
    const exact =
      match.value.toLowerCase() === clean ||
      match.value.toLowerCase().replace(/\.exe$/, '') === bare ||
      match.subtitle.toLowerCase() === clean;
    const prettyRaw = bare ? bare.charAt(0).toUpperCase() + bare.slice(1) : rawValue;
    return {
      value: rawValue,
      label: exact ? match.label : prettyRaw,
      subtitle: exact ? match.subtitle : rawValue,
      color: match.color,
      svg: match.svg,
      known: true,
    };
  }

  const pretty = bare ? bare.charAt(0).toUpperCase() + bare.slice(1) : rawValue;
  const looksApp = clean.endsWith('.exe') || !isSite;
  return {
    value: rawValue,
    label: pretty,
    subtitle: rawValue,
    color: hashColor(clean || 'item'),
    svg: looksApp ? APP_FALLBACK_SVG : SITE_FALLBACK_SVG,
    known: false,
  };
}

export function createIconElement(svgInner: string, color: string): HTMLElement {
  const badge = document.createElement('span');
  badge.className = 'item-icon-badge';
  badge.style.setProperty('--ic', color);
  // Safe static inline SVG icons from CATALOG / fallback constants
  badge.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${svgInner}</svg>`;
  return badge;
}
