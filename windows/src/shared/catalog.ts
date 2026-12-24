// Well-known apps and websites, to add them to a profile without typing their file names. The apps go by
// the file name they have on Windows, on the other systems too.
import { onWindows } from './platform.ts';

export type CatalogKind = 'app' | 'site' | 'distraction';
export type CatalogCategory = 'code' | 'work' | 'study' | 'media';

export interface CatalogItem {
  /** What a profile saves: the .exe of an app or the name of a site. */
  value: string;
  label: string;
  /** Where it usually belongs. */
  kind: CatalogKind;
  category: CatalogCategory;
  /** Other names for it, in lower case. */
  aliases?: string[];
}

export const CATALOG: CatalogItem[] = [
  { value: 'code.exe', label: 'VS Code', kind: 'app', category: 'code', aliases: ['code', 'code - insiders.exe', 'vscode'] },
  { value: 'cursor.exe', label: 'Cursor', kind: 'app', category: 'code', aliases: ['cursor'] },
  { value: 'windowsterminal.exe', label: 'Windows Terminal', kind: 'app', category: 'code', aliases: ['wt.exe', 'wt', 'cmd.exe', 'terminal', 'system-terminal.exe'] },
  { value: 'powershell.exe', label: 'PowerShell', kind: 'app', category: 'code', aliases: ['pwsh.exe', 'pwsh', 'powershell'] },
  { value: 'devenv.exe', label: 'Visual Studio', kind: 'app', category: 'code', aliases: ['devenv', 'visual studio'] },
  { value: 'idea64.exe', label: 'IntelliJ IDEA', kind: 'app', category: 'code', aliases: ['idea64', 'rider64.exe', 'clion64.exe', 'jetbrains'] },
  { value: 'pycharm64.exe', label: 'PyCharm', kind: 'app', category: 'code', aliases: ['pycharm', 'pycharm64'] },
  { value: 'webstorm64.exe', label: 'WebStorm', kind: 'app', category: 'code', aliases: ['webstorm', 'webstorm64'] },
  { value: 'zed.exe', label: 'Zed', kind: 'app', category: 'code', aliases: ['zed'] },
  { value: 'github', label: 'GitHub', kind: 'site', category: 'code', aliases: ['github.com'] },
  { value: 'gitlab', label: 'GitLab', kind: 'site', category: 'code', aliases: ['gitlab.com'] },
  { value: 'stackoverflow', label: 'Stack Overflow', kind: 'site', category: 'code', aliases: ['stack overflow', 'stackoverflow.com'] },
  { value: 'mdn', label: 'MDN Docs', kind: 'site', category: 'code', aliases: ['developer.mozilla.org', 'docs'] },
  { value: 'rust', label: 'Rust & Cargo', kind: 'site', category: 'code', aliases: ['rust-lang.org', 'docs.rs', 'tauri'] },
  { value: 'localhost', label: 'Localhost', kind: 'site', category: 'code', aliases: ['127.0.0.1'] },
  { value: 'claude', label: 'Claude', kind: 'site', category: 'code', aliases: ['claude.ai'] },
  { value: 'chatgpt', label: 'ChatGPT', kind: 'site', category: 'code', aliases: ['openai', 'chatgpt.com'] },
  { value: 'gemini', label: 'Gemini', kind: 'site', category: 'code', aliases: ['gemini.google.com', 'aistudio'] },
  { value: 'figma.exe', label: 'Figma', kind: 'app', category: 'work', aliases: ['figma', 'figma.com'] },
  { value: 'notion.exe', label: 'Notion', kind: 'app', category: 'work', aliases: ['notion', 'notion.so'] },
  { value: 'slack.exe', label: 'Slack', kind: 'app', category: 'work', aliases: ['slack', 'slack.com'] },
  { value: 'winword.exe', label: 'Microsoft Word', kind: 'app', category: 'work', aliases: ['winword', 'word'] },
  { value: 'excel.exe', label: 'Microsoft Excel', kind: 'app', category: 'work', aliases: ['excel'] },
  { value: 'powerpnt.exe', label: 'PowerPoint', kind: 'app', category: 'work', aliases: ['powerpnt', 'powerpoint'] },
  { value: 'outlook.exe', label: 'Outlook', kind: 'app', category: 'work', aliases: ['outlook', 'olk.exe', 'olk'] },
  { value: 'ms-teams.exe', label: 'Microsoft Teams', kind: 'app', category: 'work', aliases: ['teams.exe', 'teams', 'ms-teams'] },
  { value: 'zoom.exe', label: 'Zoom', kind: 'app', category: 'work', aliases: ['zoom', 'zoom.us'] },
  { value: 'blender.exe', label: 'Blender', kind: 'app', category: 'work', aliases: ['blender'] },
  { value: 'photoshop.exe', label: 'Photoshop', kind: 'app', category: 'work', aliases: ['photoshop', 'adobe photoshop'] },
  { value: 'msedge.exe', label: 'Microsoft Edge', kind: 'app', category: 'work', aliases: ['msedge', 'edge'] },
  { value: 'chrome.exe', label: 'Google Chrome', kind: 'app', category: 'work', aliases: ['chrome'] },
  { value: 'firefox.exe', label: 'Firefox', kind: 'app', category: 'work', aliases: ['firefox'] },
  { value: 'brave.exe', label: 'Brave', kind: 'app', category: 'work', aliases: ['brave'] },
  { value: 'opera.exe', label: 'Opera', kind: 'app', category: 'work', aliases: ['opera', 'operagx', 'opera gx'] },
  { value: 'gmail', label: 'Gmail', kind: 'site', category: 'work', aliases: ['mail.google', 'mail.google.com'] },
  { value: 'google docs', label: 'Google Docs', kind: 'site', category: 'work', aliases: ['docs.google', 'docs.google.com'] },
  { value: 'google sheets', label: 'Google Sheets', kind: 'site', category: 'work', aliases: ['sheets.google.com', 'sheets'] },
  { value: 'google drive', label: 'Google Drive', kind: 'site', category: 'work', aliases: ['drive.google.com'] },
  { value: 'google meet', label: 'Google Meet', kind: 'site', category: 'work', aliases: ['meet.google.com'] },
  { value: 'calendar', label: 'Google Calendar', kind: 'site', category: 'work', aliases: ['calendar.google.com', 'google calendar'] },
  { value: 'canva', label: 'Canva', kind: 'site', category: 'work', aliases: ['canva.com'] },
  { value: 'linear', label: 'Linear', kind: 'site', category: 'work', aliases: ['linear.app'] },
  { value: 'jira', label: 'Jira', kind: 'site', category: 'work', aliases: ['atlassian'] },
  { value: 'linkedin', label: 'LinkedIn', kind: 'site', category: 'work', aliases: ['linkedin.com'] },
  { value: 'obsidian.exe', label: 'Obsidian', kind: 'app', category: 'study', aliases: ['obsidian'] },
  { value: 'onenote.exe', label: 'OneNote', kind: 'app', category: 'study', aliases: ['onenote'] },
  { value: 'anki.exe', label: 'Anki', kind: 'app', category: 'study', aliases: ['anki'] },
  { value: 'acrobat.exe', label: 'Adobe PDF', kind: 'app', category: 'study', aliases: ['acrord32.exe', 'sumatrapdf.exe', 'pdf'] },
  { value: 'notepad.exe', label: 'Notepad', kind: 'app', category: 'study', aliases: ['notepad++.exe', 'typora.exe', 'sublime_text.exe'] },
  { value: 'wikipedia', label: 'Wikipedia', kind: 'site', category: 'study', aliases: ['wikipedia.org'] },
  { value: 'khan academy', label: 'Khan Academy', kind: 'site', category: 'study', aliases: ['khanacademy.org'] },
  { value: 'coursera', label: 'Coursera', kind: 'site', category: 'study', aliases: ['coursera.org', 'classroom', 'scholar', 'overleaf'] },
  { value: 'deepl', label: 'DeepL', kind: 'site', category: 'study', aliases: ['deepl.com', 'wordreference', 'thesaurus'] },
  { value: 'duolingo', label: 'Duolingo', kind: 'site', category: 'study', aliases: ['duolingo.com'] },
  { value: 'youtube', label: 'YouTube', kind: 'distraction', category: 'media', aliases: ['youtube.com', 'youtu.be'] },
  { value: 'discord.exe', label: 'Discord', kind: 'distraction', category: 'media', aliases: ['discord'] },
  { value: 'steam.exe', label: 'Steam', kind: 'distraction', category: 'media', aliases: ['steam', 'steamwebhelper.exe'] },
  { value: 'epicgameslauncher.exe', label: 'Epic Games', kind: 'distraction', category: 'media', aliases: ['epic games', 'epicgames'] },
  { value: 'minecraft.exe', label: 'Minecraft', kind: 'distraction', category: 'media', aliases: ['minecraft', 'javaw.exe'] },
  { value: 'robloxplayerbeta.exe', label: 'Roblox', kind: 'distraction', category: 'media', aliases: ['roblox'] },
  { value: 'tiktok', label: 'TikTok', kind: 'distraction', category: 'media', aliases: ['tiktok.com'] },
  { value: 'instagram', label: 'Instagram', kind: 'distraction', category: 'media', aliases: ['instagram.com'] },
  { value: 'reddit', label: 'Reddit', kind: 'distraction', category: 'media', aliases: ['reddit.com'] },
  { value: 'netflix', label: 'Netflix', kind: 'distraction', category: 'media', aliases: ['netflix.com', 'prime video', 'disney+'] },
  { value: 'twitch', label: 'Twitch', kind: 'distraction', category: 'media', aliases: ['twitch.tv'] },
  { value: 'x.com', label: 'X / Twitter', kind: 'distraction', category: 'media', aliases: ['twitter', 'twitter.com', 'x'] },
  { value: 'facebook', label: 'Facebook', kind: 'distraction', category: 'media', aliases: ['facebook.com'] },
  { value: 'spotify.exe', label: 'Spotify', kind: 'app', category: 'media', aliases: ['spotify'] },
  { value: 'whatsapp.exe', label: 'WhatsApp', kind: 'distraction', category: 'media', aliases: ['whatsapp'] },
  { value: 'telegram.exe', label: 'Telegram', kind: 'distraction', category: 'media', aliases: ['telegram'] },
];

const bare = (entry: string) => entry.trim().toLowerCase().replace(/\.exe$/, '');

/** The well-known app or site an entry of a profile stands for, whatever name it was saved under. */
export function catalogItem(entry: string): CatalogItem | null {
  const name = bare(entry);
  return CATALOG.find((c) => bare(c.value) === name || c.aliases?.some((a) => bare(a) === name)) ?? null;
}

/** How to call an entry of a profile on screen: "code.exe" is VS Code, "vlc.exe" is Vlc. */
export function entryLabel(entry: string): string {
  const known = catalogItem(entry);
  // Elsewhere it stands for whichever terminal they use.
  if (known?.value === 'windowsterminal.exe' && !onWindows()) return 'Terminal';
  if (known) return known.label;
  if (!/\.exe$/i.test(entry)) return entry;
  const name = bare(entry);
  return name.charAt(0).toUpperCase() + name.slice(1);
}
