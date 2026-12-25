// Writes rules/cases/*.json: the questions are made here, and the library answers them. The answers of
// new-cases.mjs are written by hand instead.
//
//   node rules/make-cases.mjs                 write the files
//   node rules/make-cases.mjs --check         only say whether the library still gives those answers
//   node rules/make-cases.mjs --show 12 34    what walk 12 looks like after step 34
//
// The first answers came from the TypeScript rules of the Windows app, before the library replaced
// them. So a line that changes in cases/ is a rule that changed: see README.md.
//
// Needs Node 24 or later, which runs .ts files directly. The same input always writes the same
// files: the random walks use a fixed seed.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { historyFile } from './histories.mjs';
import { callLibrary } from './library.mjs';
import { newRules } from './new-cases.mjs';
import { canonical, digest, fill, lineOf, play, walk } from './run-cases.mjs';
import { clockChanges, inZone } from './zones.mjs';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const at = (text) => Date.parse(text);
const folder = new URL('cases/', import.meta.url);

// ---------- chance, but always the same ----------

function chance(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const upTo = (n) => Math.floor(next() * n);
  return { next, upTo, between: (a, b) => a + upTo(b - a + 1), one: (list) => list[upTo(list.length)], often: (p) => next() < p };
}

// ---------- shared values ----------

const PRESETS = callLibrary('defaultPresets', ['en']);
const [project, work, study, writing] = PRESETS;
const odd = {
  id: 'odd', name: 'Odd', emoji: '🧪',
  apps: ['calculator', 'Obsidian.exe', 'steam.exe', '  VLC.exe ', '', 'whatsapp'],
  browserKeywords: ['https://www.wikipedia.org/', 'example.com', 'bbc.co.uk', 'r', '学习', 'rust', 'contoso', 'C++', 'x.com/home'],
  blockedKeywords: ['MARCA.com', 'x.com', 'news', '微博', 'as.com', 'chrome.exe', 'youtu.be', 'telegram', 'web.dev', 'notepad++.exe', 'مباراة', '9.9.9.9'],
  blockedIps: ['1.1.1.1', '10.0.0.1', '8.8.8.0/24', 'nonsense'],
  allowUnknownBrowsers: false,
};
const open = { ...odd, id: 'open', name: 'Open', allowUnknownBrowsers: true };
const empty = { id: 'empty', name: '', emoji: '', apps: [], browserKeywords: [], blockedKeywords: [], blockedIps: [], allowUnknownBrowsers: false };
// Small, because every step of a session carries a copy of it.
const small = { id: 'small', name: 'Small', emoji: '', apps: ['code.exe'], browserKeywords: ['github'], blockedKeywords: ['youtube', 'discord.exe'], allowUnknownBrowsers: false };
const presets = { project, work, study, writing, odd, open, empty };

const { tone: _, ...baseSettings } = { ...callLibrary('defaultSettings', ['en']), presets: [...PRESETS, open, small] };
const but = (fields) => ({ $: 'usual', with: fields });
const settings = {
  usual: baseSettings,
  nudge: but({ blockMode: 'nudge', graceSeconds: 5, nudgeRepeatSeconds: 15, idleMinutes: 1 }),
  strict: but({ blockMode: 'strict', graceSeconds: 90, nudgeRepeatSeconds: 40, idleMinutes: 12 }),
  // Out of range: a file edited by hand.
  zero: but({ graceSeconds: 0, nudgeRepeatSeconds: 0, idleMinutes: 0, motivationIntervalMin: 0 }),
  below: but({ graceSeconds: -30, nudgeRepeatSeconds: -1, idleMinutes: -5, desktopPetEnabled: false }),
  huge: but({ graceSeconds: 1e6, nudgeRepeatSeconds: 1e9, idleMinutes: 1e4 }),
  fraction: but({ graceSeconds: 12.5, nudgeRepeatSeconds: 33.3, idleMinutes: 2.5 }),
  noPresets: but({ presets: [] }),
};

const win = (processName, windowTitle, more = {}) => ({
  processName, windowTitle, exePath: '', isSelf: false, idleSeconds: 0, timestamp: 0, ...more,
});
const windows = [
  // On a list of the "project" preset, or neutral: the walks that must not notice the new rules use these.
  win('Code.exe', 'engine.ts - pop_OUT - Visual Studio Code'),
  win('chrome.exe', 'adnan/pop_OUT · GitHub - Google Chrome'),
  win('chrome.exe', 'lofi hip hop - YouTube - Google Chrome'),
  win('msedge.exe', '(3) Netflix - Work - Microsoft\u200b Edge'),
  win('Discord.exe', '#general - Discord'),
  win('steamwebhelper.exe', 'Steam'),
  win('explorer.exe', ''),
  win('pop_OUT.exe', 'pop_OUT', { isSelf: true }),
  win('msedge.exe', 'New tab - Lucía - Microsoft\u200b Edge'),
  win('msedge.exe', 'lofi hip hop - YouTube - Lucía - Microsoft\u200b Edge'),
  // On no list, or only once the Edge profile is known.
  win('msedge.exe', 'What is your hot take? : r/AskReddit - Lucía - Microsoft\u200b Edge'),
  win('vlc.exe', 'holiday.mp4 - VLC media player'),
  win('chrome.exe', 'Ten ideas for dinner | Tasty blog - Google Chrome'),
  win('firefox.exe', 'Última hora del Madrid | MARCA — Mozilla Firefox'),
  win('Spotify.exe', 'Focus - Spotify'),
  win('ApplicationFrameHost.exe', 'Calculator'),
  win('', ''),
];
const LISTED = 10;

// ---------- calls ----------

/** A group of calls in one zone. */
function group(name, calls, zone) {
  return { name, ...(zone ? { zone } : {}), calls };
}
const call = (fn, ...args) => ({ fn, args });

/** Asks the library. An answer longer than `long` is kept as its digest, or the files would be several MB. */
function answer(file, long = 1200) {
  for (const g of file.groups ?? []) {
    callLibrary('forgetLearnedBrowserProfiles', []);
    const shared = { ...file.shared };
    inZone(g.zone ?? 'UTC', () => {
      for (const c of g.calls) {
        const got = callLibrary(c.fn, fill(c.args, shared));
        for (const [name, path] of Object.entries(c.keep ?? {})) shared[name] = path ? got?.[path] : got;
        if (JSON.stringify(got).length > long) c.digest = digest(got);
        else c.want = got;
      }
    });
  }
  return file;
}

// ---------- time ----------

const ZONES = ['Europe/Madrid', 'America/New_York', 'America/St_Johns', 'Australia/Lord_Howe', 'Asia/Kathmandu', 'America/Santiago', 'America/Havana', 'Asia/Beirut', 'UTC'];
const FROM = at('2025-12-01T00:00:00Z');
const TO = at('2028-01-15T00:00:00Z');
const zones = Object.fromEntries(ZONES.map((zone) => [zone, clockChanges(zone, FROM, TO)]));

function calendar() {
  const groups = ZONES.map((zone) => {
    const [, ...changes] = zones[zone];
    const calls = [];
    const look = (now) => {
      calls.push(call('localDateKey', now));
      for (const days of [1, 7, 59, -1]) calls.push(call('localDateKeyDaysAgo', now, days));
    };
    // Every moment around a change of hour, and around the midnights next to it.
    for (const [change] of changes) {
      for (const off of [-DAY, -HOUR, -1, 0, 1, HOUR, DAY]) look(change + off);
      for (const [before, ms] of [[90 * MINUTE, 3 * HOUR], [2 * HOUR, 30 * HOUR], [26 * HOUR, 60 * HOUR], [1, 2], [0, DAY]]) {
        calls.push(call('splitAcrossDays', change - before, ms));
      }
    }
    for (const now of [at('2026-12-31T23:59:59.999Z'), at('2027-01-01T00:00:00Z'), at('2028-01-01T05:44:59Z'), at('2027-03-01T12:00:00.5Z')]) {
      look(now);
      calls.push(call('splitAcrossDays', now, 25 * HOUR + 0.5));
    }
    calls.push(call('splitAcrossDays', at('2027-06-01T10:00:00Z'), 0), call('splitAcrossDays', at('2027-06-01T10:00:00Z'), -5));
    return group(zone, calls, zone);
  });
  return answer({ about: 'Local days: midnight, and the days the clock changes.', zones, groups });
}

// ---------- windows ----------

const PAGES = ['lofi hip hop beats', 'New tab', 'Settings', 'YouTube', 'Home', 'youtube-dl tutorial', 'owner/repo: a tool', 'Trust the process', 'The Rust Book', 'r/rust', 'Inbox (4) - me@example.com', 'www.youtube.com/watch?v=abc', 'https://example.com/a b', 'example.com:8080/x', '学习 Rust 编程', 'مباراة اليوم', 'Última hora', 'X', '', '😀 party', 'C++ reference', 'Extensions', 'about:blank', 'chrome://flags', 'a : b / c', 'C# in depth_2'];
const SITES = ['YouTube', 'Netflix', 'GitHub', 'Reddit', 'r/AskReddit', 'X', 'Google Docs', 'Documentos de Google', 'Google Search', 'MARCA', 'Contoso', 'Wikipedia', 'Instagram photos and videos', 'Stack Overflow', 'bbc.co.uk', '微博', 'Some Dev Blog with quite a long name', 'Claude', 'localhost', 'MDN Web Docs', 'ＹｏｕＴｕｂｅ', 'Disney+', 'news', 'web', ''];
const PROFILES = ['Work', 'Personal', 'Perfil 2', '[InPrivate]', 'Lucía', 'Claude', 'Contoso', 'YouTube', 'j.doe', '配置文件 1', 'ملف التعريف 2', 'A profile name that is far too long to be one', '😀', 'K', 'İstanbul'];
const MORE = [' and 3 more pages', ' and 1 more page', ' y 2 páginas más', ' et 4 autres pages', ' 和另外 5 个页面', ' و 3 صفحات أخرى', ' AND 12 MORE PAGES'];
const SPACED = [' - ', ' – ', ' — ', ' | ', ' • ', ' · ', ' : ', ' / ', '  -  ', '-', '\u00a0-\u00a0'];
const ENDINGS = {
  'chrome.exe': [' - Google Chrome', ' - Google Chrome - Work', ' – Google Chrome – My – profile', ''],
  'msedge.exe': [' - Microsoft\u200b Edge', ' - Microsoft Edge', ' - MicrosoftEdge', ' — microsoft edge '],
  'firefox.exe': [' — Mozilla Firefox', ' - Mozilla Firefox', ' Mozilla Firefox'],
  'brave.exe': [' - Brave'],
  'opera_gx.exe': [' - Opera GX', ' - Opera'],
  'vivaldi.exe': [' - Vivaldi'],
  'arc.exe': [' - Arc'],
  'zen.exe': [' - Zen Browser', ' — Zen Browser'],
  'waterfox.exe': [''],
};
const PROGRAMS = ['Code.exe', 'C:\\Program Files\\Microsoft VS Code\\Code.exe', 'steamwebhelper.exe', 'vlc.exe', 'ApplicationFrameHost.exe', 'explorer.exe', 'SearchHost.exe', 'notepad++.exe', 'WhatsApp.exe', 'Telegram.exe', 'EXCEL.EXE', 'über.exe', 'noext', '', ' Teams.exe ', '/usr/bin/zed', 'olk.exe', 'studio64.exe', 'ﬁle.exe', 'taskmgr.exe', 'system'];

/** A title as browsers and sites build them, with every piece taken by chance. */
function randomTitle(r, process) {
  let title = r.one(PAGES);
  if (r.often(0.75)) title += r.one(SPACED) + r.one(SITES);
  if (r.often(0.15)) title += r.one(SPACED) + r.one(SITES);
  if (r.often(0.2)) title = `(${r.upTo(120)}${r.often(0.3) ? '+' : ''}) ${title}`;
  if (r.often(0.2)) title += r.one(MORE);
  if (process === 'msedge.exe' && r.often(0.6)) title += r.one([' - ', ' - ', ' – ']) + r.one(PROFILES);
  if (r.often(0.05)) title += r.one(MORE);
  return title + r.one(ENDINGS[process]);
}

function looks() {
  const r = chance(20261223);
  const groups = [];
  const browsers = Object.keys(ENDINGS);
  for (const [name, preset] of Object.entries(presets)) {
    for (const tempAllowed of [[], ['YouTube', 'vlc.exe', 'lofi hip hop beats', ' ', 'https://www.Example.com/']]) {
      // Edge learns profile names as it goes, so half of these are Edge, fifty in a row.
      for (let part = 0; part < 3; part++) {
        const rows = Array.from({ length: 50 }, () => {
          if (r.often(0.15)) return [r.one(PROGRAMS), r.one([...PAGES, 'Calculator', 'Settings', 'Configuración', 'WhatsApp', 'A window title that goes on and on until nobody reads it'])];
          const process = r.often(0.55) ? 'msedge.exe' : r.one(browsers);
          return [process, randomTitle(r, process)];
        });
        groups.push({ name: `${name} ${tempAllowed.length ? 'with things allowed ' : ''}${part + 1}`, preset: { $: name }, tempAllowed, rows });
      }
    }
  }
  for (const g of groups) {
    callLibrary('forgetLearnedBrowserProfiles', []);
    for (const row of g.rows) {
      const seen = callLibrary('evaluateActiveWindow', [win(...row), presets[g.preset.$], g.tempAllowed]);
      row.push(lineOf(seen, callLibrary('cleanBrowserTitle', [row[1]])));
    }
  }
  return { about: 'What a window is: verdict, blocked, name, name in the statistics and page title.', shared: presets, looks: groups };
}

const ENTRIES = ['youtube', 'YouTube.com', 'https://www.youtube.com/', 'youtu.be', 'discord.exe', 'Discord', 'steam.exe', 'steamwebhelper.exe', 'x.com', 'twitter', 'X', 'chatgpt', 'openai.com', 'chat.openai.com', 'google', 'google.com', 'docs.google.com/document', 'Vlc', 'vlc.exe', 'VLC', '@other', '@other-site', '@other-app', 'Chrome', 'Edge', 'Notion', 'VS Code', 'code', 'visual studio', 'Word', 'winword', '', '   ', 'www.', 'http://', '...', '微博', 'Über', 'Calculator', 'My-App_2', 'Foo.Bar', 'marca.com', 'C++', '.exe', 'Teams', 'ms-teams.exe', 'teams', 'MDN', 'developer.mozilla.org', 'r/rust', 'İ.com', 'localhost', 'Google Docs'];

function lists() {
  const calls = [];
  for (const entry of [...ENTRIES, 42, null, {}, 'https://http://a', 'WWW.www.a.com//', '\ufeff a \u3000']) calls.push(call('normalizeEntry', entry));
  for (const process of [...PROGRAMS, 'a\\b/c.exe', 'a/', 'C:\\x\ny.exe', ...Object.keys(ENDINGS)]) {
    calls.push(call('normalizeProcess', process), call('isBrowserProcess', process), call('isProtectedProcess', process));
  }
  for (const name of ENTRIES) calls.push(call('isSafeDetourLabel', name), call('entriesForDetour', name));
  for (const a of ENTRIES) for (const b of ENTRIES) if (a <= b && callLibrary('sameEntry', [a, b])) calls.push(call('sameEntry', a, b), call('sameEntry', b, a));
  for (const [a, b] of [['youtube', 'netflix'], ['vlc.exe', 'steam.exe'], ['vlc.exe', 'vlcx'], ['', ''], ['x', 'y']]) calls.push(call('sameEntry', a, b));
  for (const w of windows) {
    calls.push(call('friendlyTarget', w), call('isNeutralWindow', w));
    for (const preset of ['project', 'odd']) calls.push(call('entriesForWindow', w.processName, w.windowTitle, { $: preset }));
    calls.push(call('entriesForWindow', w.processName, w.windowTitle));
  }
  const taught = [{ apps: [], sites: [] }];
  for (const name of ENTRIES) {
    const entries = callLibrary('entriesForDetour', [name]);
    if (entries) taught.push(entries);
  }
  taught.push({ apps: ['discord.exe', 'new.exe', 'new.exe'], sites: ['youtube.com', 'new.com'] });
  const teaching = [];
  // Allowing a site takes its blocks away, also those of one page, and leaves the apps blocked.
  const blocked = ['https://example.com/games', 'www.example.com', 'blog.example.com', 'example.company/x', 'discord.exe', 'discord', 'Steam.exe'];
  for (const sites of [['example.com'], ['https://example.com/news'], ['blog.example.com'], ['discord'], ['steam'], ['']]) {
    teaching.push(call('teachPreset', { ...callLibrary('defaultPresets', ['en'])[0], blockedKeywords: blocked }, { apps: [], sites }, 'allow'));
  }
  for (const preset of ['small', 'odd', 'empty']) {
    for (const entries of taught) {
      teaching.push(call('presetTreats', { $: preset }, entries));
      for (const as of ['allow', 'block']) {
        teaching.push({ ...call('teachPreset', { $: preset }, entries, as), keep: { taught: '' } });
        teaching.push(call('presetTreats', { $: 'taught' }, entries));
      }
    }
  }
  return answer({
    about: 'Entries of the lists: how they are compared, named, taught and undone.',
    shared: { ...presets, small },
    groups: [
      group('entries', calls),
      group('teaching a preset', teaching),
      group('default presets', ['en', 'es', 'fr', 'zh', 'ar'].map((lang) => call('defaultPresets', lang))),
    ],
  });
}

// ---------- shield ----------

function shield() {
  const ips = ['1.1.1.1', ' 8.8.8.8 ', '8.8.8.0/24', '8.8.8.8/33', '8.8.8.8/7', '8.0.0.0/8', '192.0.0.0/8', '192.168.1.1', '10.1.2.3', '127.0.0.1', '172.16.0.1', '172.32.0.1', '100.64.0.1', '169.254.1.1', '224.0.0.1', '255.255.255.255', '198.18.0.0/15', '203.0.113.7', '0.0.0.0/0', '01.2.3.4', '1.2.3', '1.2.3.4.5', '1.2.3.256', '1.2.3.4/', '1.2.3.4/ab', '1.2.3.4/0024', '1.2.3.4/024', '1.2.3.4/24/8', '1 .1.1.1', '', '   ', 'example.com', '2606:4700::1111', '2606:4700::/32', '2606:4700::/31', '2606:4700::/129', '::1', '::', 'fe80::1', 'fc00::1', '2001:db8::1', '3fff::1', '3fff:1000::1', '2001:0DB8::1', '2606:4700:0:0:0:0:0:1111', '1:2:3:4:5:6:7:8:9', '2606::4700::1', '2606:4700:::1', '12345::', 'g::1', '::ffff:1.2.3.4', '2606:4700:1:2:3:4:5::', '٣.1.1.1', '1.1.1.1\u200b'];
  const domains = ['localhost', 'printer.local', 'a.localhost', 'windowsupdate.com', 'download.windowsupdate.com', 'example.com', '', 'https://www.msftconnecttest.com/', 'update.microsoft.com', 'microsoft.com', 'fe2.update.microsoft.com', 'notwindowsupdate.com'];
  const words = [['youtube'], ['YouTube.com', 'youtu.be'], ['x.com', 'twitter', 'facebook'], ['marca.com', 'www.as.com', 'news.bbc.co.uk/sport?x=1'], ['steam.exe', 'epic games', 'vlc.exe'], ['localhost', 'router.local', 'windowsupdate.com'], ['-bad.com', 'bad-.com', 'a..com', 'a.c', 'a.toolongendingtoolongendingx', 'exa mple.com', 'ñ.com', 'xn--a.com', 'a.b1', '1.1.1.1', 'EXAMPLE.org:8080', `${'a'.repeat(63)}.com`, `${'a'.repeat(64)}.com`, `${'a.'.repeat(126)}com`], ['disney+', 'prime video', 'whatsapp', 'telegram.exe', 'roblox', 'spotify', 'tiktok', 'instagram', 'reddit', 'netflix', 'twitch', 'discord'], [], ['', ' ', '#', 'google']];
  const now = at('2026-12-23T10:00:00Z');
  const running = { ...callLibrary('createSession', ['project', 'a', 50, now, project]), networkBlockOn: true, focusedMs: 10 * MINUTE };
  const calls = [
    ...ips.map((ip) => call('validateIpOrCidr', ip)),
    ...domains.map((domain) => call('isProtectedDomain', domain)),
    ...words.map((list) => call('extractBlockDomains', list)),
    ...Object.keys(presets).flatMap((name) => [call('buildShieldPlan', { $: name }, now), call('sessionShieldPlan', { $: name }, now, 5 * MINUTE), call('sessionShieldPlan', { $: name }, now, -1)]),
  ];
  const restored = [];
  for (const session of [running, { ...running, done: true }, { ...running, networkBlockOn: false }, { ...running, focusedMs: 50 * MINUTE }, null]) {
    for (const [mode, active] of [['strict', false], ['strict', true], ['shield', false]]) {
      restored.push(call('restoredSessionShieldPlan', session, mode, active, { $: 'project' }, now));
    }
  }
  restored.push(call('restoredSessionShieldPlan', running, 'strict', false, { $: 'empty' }, now));
  const plan = callLibrary('buildShieldPlan', [odd, now]);
  const installed = { osActive: true, domains: [...plan.domains, 'left-over.com'], ips: [...plan.ips, 'strange', '8.8.8.0/24'], expiresAtMs: now + HOUR };
  const teaching = [];
  for (const status of [installed, { ...installed, osActive: false }, { ...installed, expiresAtMs: 0 }, { osActive: true, ...plan }, { osActive: true, domains: [], ips: ['2606:4700:0::1111'], expiresAtMs: null }]) {
    for (const preset of ['odd', 'project', 'empty']) teaching.push(call('shieldPlanAfterTeaching', status, { $: preset }, now + 5));
  }
  teaching.push(call('shieldPlanAfterTeaching', installed, { ...odd, blockedIps: [], blockedKeywords: ['marca.com', '2606:4700::1111'] }, 5));
  return answer({
    about: 'What the Focus Shield may block.',
    shared: presets,
    groups: [group('addresses and plans', calls), group('after a restart', restored), group('after teaching the preset', teaching)],
  });
}

// ---------- small things ----------

function bubbles() {
  const now = at('2026-12-23T10:00:00Z');
  const calls = [];
  const segments = [[], [['focus', 60000]], [['focus', 600000], ['neutral', 1000], ['focus', 600000], ['distracted', 300000], ['idle', 5], ['paused', 60000]], [['neutral', 10], ['distracted', 5], ['focus', 100000]], [['focus', 1], ['distracted', 1], ['paused', 1]], [['focus', 2], ['distracted', 1]], [['idle', 0], ['focus', -5]]];
  const statuses = ['focus', 'distracted', 'neutral', 'idle', 'paused'];
  for (const list of segments) {
    calls.push(call('recapOf', list), call('cleanTimeline', list));
    for (const status of statuses) calls.push(call('addToTimeline', list, status, 1500));
  }
  calls.push(call('addToTimeline', segments[1], 'focus', 0), call('addToTimeline', segments[1], 'idle', -4), ...statuses.map((s) => call('recapKind', s)));
  for (const raw of [null, 5, 'x', {}, [['focus', 5], ['nope', 5], ['idle'], 'idle', ['focus', '5'], ['focus', -5], ['focus', 7], [], null]]) calls.push(call('cleanTimeline', raw));
  // Past 200 stretches the bar joins them two by two.
  const long = [];
  let list = [];
  const r = chance(7);
  for (let i = 0; i < 420; i++) list = callLibrary('addToTimeline', [list, statuses[(i + r.upTo(4)) % 5], r.between(1, 100000)]);
  for (const status of statuses) long.push(call('addToTimeline', list, status, 777));
  long.push(call('recapOf', list), call('cleanTimeline', Array.from({ length: 450 }, (_, i) => [statuses[i % 5], (i % 7) * 100 + 1])));
  for (const counts of [{}, { a: 1 }, { a: 1, b: 2, c: 2 }, { 7: 3, a: 3, 1: 3 }, { a: 0 }]) calls.push(call('topDetour', counts));

  const recent = [];
  const one = (task, presetId = 'project', goalMin = 25) => ({ task, presetId, goalMin });
  const saved = [one('Write'), one('read', 'gone', 50), one('ÉCOLE'), one('d'), one('e')];
  for (const next of [one('new'), one(' WRITE '), one(''), one('  '), one('école'), one('😀')]) recent.push(call('rememberTask', saved, next), call('rememberTask', [], next));
  for (const raw of [saved, [...saved, ...saved, one('f'), one('g')], null, 'x', {}, [null, 5, {}, one('ok'), { task: 5, presetId: 'a', goalMin: 5 }, { task: 'no goal', presetId: 'a' }, one('t'.repeat(300)), one('   ')]]) recent.push(call('cleanRecentTasks', raw));
  for (const task of [one('a'), one('b', 'gone', 0), one('c', 'work', 1000), one('d', 'work', -5), one('e', 'work', 24.5), one('f', 'work', 0.4), one('  ')]) recent.push(call('recentToStart', task, PRESETS), call('recentToStart', task, []));
  for (const list of [PRESETS, [], [work]]) recent.push(call('withoutMissingPresets', { lastPresetId: 'gone', recentTasks: saved }, list), call('withoutMissingPresets', { lastPresetId: 'work' }, list));
  // The tasks of the day forget a deleted preset instead of moving to another.
  const planned = ['work', 'gone', '', undefined].map((presetId, i) => ({ id: `t${i}`, text: 'T', day: '2026-12-23', status: 'open', focusedMs: 0, sessions: 0, presetId }));
  for (const tasks of [planned, []]) for (const list of [PRESETS, []]) recent.push(call('withoutMissingPresets', { lastPresetId: 'work', recentTasks: [], tasks }, list));
  for (const text of ['short', '  a   b\n\tc  ', 'x'.repeat(33), 'x'.repeat(32), 'word '.repeat(20), '']) recent.push(call('shortTask', text), call('shortTask', text, 10));

  const kinds = ['distracted', 'blocked', 'back', 'breakOver', 'pauseReminder', 'milestone', 'done', 'motivate', 'test', 'trayHello'];
  const quiet = kinds.flatMap((kind) => [false, true].flatMap((a) => [call('needsBusyCheck', kind, a), call('planBubble', kind, a, false), call('planBubble', kind, a, true)]));
  const session = callLibrary('createSession', ['project', 'a', 25, now, project]);
  const sessions = [...statuses.map((status) => ({ ...session, status, focusedMs: 6.2 * MINUTE })), { ...session, done: true, status: 'focus' }, { ...session, status: 'focus', focusedMs: 30 * MINUTE }, null];
  const held = [{ kind: 'milestone', percent: 25, leftMin: 19, task: 'a' }, { kind: 'motivate' }, { kind: 'motivate', customPhrases: ['go', ''] }, { kind: 'pauseReminder', task: 'a', minutes: 15 }, null];
  const mirror = { text: 'hey', offerBreak: true, allowTarget: null, alwaysAllowLabel: 'x' };
  const shared = { usual: settings.usual, zero: settings.zero, below: settings.below };
  for (const [i, value] of sessions.entries()) {
    shared[`session ${i + 1}`] = value;
    const s = { $: `session ${i + 1}` };
    quiet.push(call('keepNudgeMirror', mirror, s), call('keepNudgeMirror', null, s));
    for (const event of held) quiet.push(call('releaseHeld', event, s));
    for (const name of ['usual', 'zero', 'below']) quiet.push(call('wantsMotivationTimer', { $: name }, s), call('mayShowScheduledMotivation', { $: name }, s));
  }
  return answer({
    about: 'The bar at the end, recent tasks, and when a bubble may show.',
    shared,
    groups: [group('timeline', calls), group('a long timeline', long), group('recent tasks', recent), group('bubbles', quiet)],
  });
}

// ---------- statistics ----------

function statistics() {
  const r = chance(99);
  const names = ['YouTube', '@other-site', 'Reddit', 'VLC', '7', 'marca.com', 'My secret page - Bank', 'Steam', 'Slack'];
  /** Days of history ending at `now`, some of them missing. */
  const historyOf = (zone, now, days, missing) => inZone(zone, () => {
    const list = [];
    for (let ago = days; ago >= 0; ago--) {
      if (r.often(missing)) continue;
      list.push({
        date: callLibrary('localDateKeyDaysAgo', [now, ago]),
        focusedMs: r.one([0, 20_000, 9 * MINUTE, 10 * MINUTE, r.upTo(5 * HOUR)]),
        sessionsCompleted: r.one([0, 0, 1, 3]),
        nudges: r.upTo(9),
        distractions: Object.fromEntries(Array.from({ length: r.upTo(5) }, () => [r.one(names), r.between(1, 6)])),
      });
    }
    return list;
  });
  const groups = [];
  const shared = {};
  const share = (history) => {
    const name = `history ${Object.keys(shared).length + 1}`;
    shared[name] = history;
    return { $: name };
  };
  for (const [zone, now] of [['Europe/Madrid', at('2027-03-28T10:00:00Z')], ['America/New_York', at('2026-11-02T04:30:00Z')], ['America/Havana', at('2027-03-14T05:30:00Z')], ['Asia/Kathmandu', at('2027-01-01T00:00:00Z')], ['UTC', at('2027-01-03T23:59:59Z')]]) {
    const calls = [];
    for (const [days, missing] of [[0, 1], [3, 0], [12, 0.3], [62, 0.05], ...(zone === 'UTC' ? [[0, 0], [30, 0.1], [62, 0.5], [62, 0]] : [])]) {
      const history = share(historyOf(zone, now, days, missing));
      calls.push(call('computeInsights', history, now), call('daysInARow', history, now));
      for (const [weeks, first] of [[0, 1], [0, 0], [1, 6], [8, 1]]) calls.push(call('weekOf', history, now, weeks, first));
    }
    // The same day twice in a damaged file.
    const twice = share([...historyOf(zone, now, 5, 0), ...historyOf(zone, now, 5, 0)]);
    calls.push(call('computeInsights', twice, now), call('daysInARow', twice, now), call('weekOf', twice, now, 0, 1));
    groups.push(group(`a look at ${zone}`, calls, zone));

    const merging = [];
    const before = [[], share(historyOf(zone, now, 2, 0.4)), share(historyOf(zone, now, 64, 0))];
    shared[`session ${zone}`] = { ...callLibrary('createSession', ['small', 'a', 50, now - HOUR, small]), focusedMs: 40 * MINUTE, totalNudges: 3, distractions: { YouTube: 2, 7: 1 } };
    const s = (fields) => ({ $: `session ${zone}`, with: fields });
    const yesterday = inZone(zone, () => callLibrary('localDateKeyDaysAgo', [now, 1]));
    const today = inZone(zone, () => callLibrary('localDateKey', [now]));
    const sessions = [
      s({}),
      s({ focusByDay: { [yesterday]: 30 * MINUTE, [today]: 10 * MINUTE } }),
      s({ focusByDay: { [yesterday]: 5 * MINUTE } }),
      s({ focusByDay: { [yesterday]: 50 * MINUTE, [today]: 0 } }),
      s({ focusedMs: 14_999 }), s({ focusedMs: 15_000 }), s({ focusedMs: 0 }),
      s({ forgottenFocusMs: 39 * MINUTE, forgottenNudges: 2, focusByDay: { [today]: MINUTE } }),
      s({ forgottenFocusMs: 1e12, forgottenNudges: 99 }), s({ forgottenFocusMs: -5, forgottenNudges: -5 }),
    ];
    for (const session of sessions) {
      for (const done of [false, true]) {
        merging.push(call('focusForHistoryMs', session, done), ...[yesterday, today].map((d) => call('focusOnDayMs', session, done, d)));
        for (const history of before) merging.push(call('mergeSessionIntoHistory', history, session, done, now));
      }
    }
    groups.push(group(`adding a session in ${zone}`, merging, zone));
  }
  const old = historyOf('UTC', at('2027-01-03'), 6, 0);
  groups.push(group('old names', [call('scrubLegacyDistractions', old, PRESETS), call('scrubLegacyDistractions', old, [odd]), call('scrubLegacyDistractions', old, []), call('scrubLegacyDistractions', [], PRESETS)]));
  return answer({ about: 'The 60 days of statistics.', shared, zones, groups });
}

// ---------- tasks ----------

function tasks() {
  const now = at('2026-12-23T22:30:00Z');
  const day = '2026-12-23';
  const task = (id, text, more = {}) => ({ id, text, day, status: 'open', focusedMs: 0, sessions: 0, ...more });
  const list = [
    task('a', 'Write the report'), task('b', 'Read', { day: '2026-12-20', focusedMs: 5000, sessions: 2, workedOn: '2026-12-22', workedMs: 3000, presetId: 'study', goalMin: 50 }),
    task('c', 'Tomorrow', { day: '2026-12-24' }), task('d', 'Done today', { status: 'done', doneAt: now - HOUR }),
    task('e', 'Done earlier today', { status: 'done', doneAt: now - 5 * HOUR }), task('f', 'Done yesterday', { status: 'done', doneAt: now - DAY }),
    task('g', 'Done, no time', { status: 'done' }), task('h', 'Same time', { status: 'done', doneAt: now - HOUR }),
  ];
  const full = Array.from({ length: 20 }, (_, i) => task(`t${i}`, `Task ${i}`));
  const L = { $: 'list' };
  const texts = ['New one', '  write   THE\treport ', '', ' \n ', 'x'.repeat(500), '😀'.repeat(91), `${'a'.repeat(89)} b`, 'ÉCOLE', 'line one\nline two', '\ufeffodd\u3000spaces\u200b'];
  const calls = [
    ...['2026-12-23', '2026-12-22', '2026-12-24', '', 'zzz'].map((d) => call('todayList', L, d)),
    ...texts.flatMap((text, i) => [call('addTask', L, { id: `n${i}`, text }, day), call('renameTask', L, 'a', text)]),
    call('addTask', { $: 'full' }, { id: 'n', text: 'One more' }, day), call('addTask', { $: 'full' }, { id: 'n', text: 'task 3' }, day),
    call('addTask', [], { id: 'n', text: 'First' }, day),
    ...['a', 'd', 'nobody'].flatMap((id) => [call('setTaskDone', L, id, true, now), call('setTaskDone', L, id, false, now), call('removeTask', L, id), call('creditTask', L, id, 90_000, 'work', 25, day), call('creditTask', L, id, -5, 'work', 25, day)]),
    // The same day adds up; another day, before or after, starts again.
    ...['2026-12-22', '2026-12-23', '2026-12-21', ''].flatMap((d) => [call('creditTask', L, 'b', 1000, 'work', 25, d), call('creditTask', L, 'b', -5, 'work', 25, d), call('creditTask', L, 'b', 1000, 'work', 25, d, 400), call('creditTask', L, 'b', 1000, 'work', 25, d, -1), call('workedOnDay', list[1], d), call('workedOnDay', list[0], d)]),
    call('workedOnDay', task('x', 'No minutes', { workedOn: day }), day), call('workedOnDay', task('x', 'No day', { workedMs: 5 }), day),
    ...[0, 3, 7, 8, 99, -1, 2.5].flatMap((to) => [call('moveTask', L, 'b', to), call('moveTask', L, 'h', to)]), call('moveTask', L, 'nobody', 0), call('forgetPast', L),
  ];
  const damaged = [null, 5, {}, [], 'x', { id: 5, text: 'a', day }, { id: '', text: 'a', day }, { id: 'a', text: 5, day }, { id: 'a', text: '  ', day }, { id: 'a', text: 'a', day: 'soon' }, { id: 'a', text: 'a', day: '2026-99-99' }, { id: 'a', text: 'again', day }, { id: 'b', text: 'done, no time', day, status: 'done' }, { id: 'c', text: 'done', day, status: 'done', doneAt: '5' }, { id: 'd', text: 'old', day, status: 'done', doneAt: now - 8 * DAY }, { id: 'd', text: 'kept', day, status: 'done', doneAt: now - 7 * DAY }, { id: 'e', text: 'y'.repeat(200), day, status: 'nope', focusedMs: -5, sessions: 2.7, goalMin: 0.5, presetId: '' }, { id: 'f', text: 'f', day, goalMin: 601, sessions: '3', focusedMs: null, doneAt: 5, extra: true }, { id: 'g', text: 'g', day, goalMin: 600.4, presetId: 7 }, { id: 'h', text: 'h', day, goalMin: 0.4 },
    ...[[day, 5], [day, 0], [day, -5], [day, '5'], [day], [undefined, 5], ['soon', 5], ['2026-99-99', 5], [5, 5], [day, 1.5]].map(([workedOn, workedMs], i) => ({ id: `w${i}`, text: 'w', day, workedOn, workedMs }))];
  const cleaning = [null, undefined, 5, 'x', {}, [], damaged, [...damaged].reverse(), L, Array.from({ length: 230 }, (_, i) => task(`t${i}`, `T${i}`)), Array.from({ length: 260 }, (_, i) => task(`t${i}`, `T${i}`, i % 13 ? { status: 'done', doneAt: now - i } : {}))].map((raw) => call('cleanTasks', raw ?? null, now));
  return answer({
    about: 'The tasks of the day.',
    shared: { list, full },
    zones,
    groups: [group('in Madrid, almost midnight', calls, 'Europe/Madrid'), group('in New York', calls.slice(0, 5).map((c) => ({ ...c })), 'America/New_York'), group('as saved', cleaning)],
  });
}

// ---------- sessions ----------

function sessions() {
  const now = at('2026-12-23T22:58:00Z');
  const zone = 'Europe/Madrid';
  const calls = [];
  for (const goal of [0, -5, 1, 25, 600, 601, 1e9, 24.5, 0.4]) calls.push(call('createSession', 'project', '  a task ', goal, now, { $: 'project' }));
  calls.push(call('createSession', 'gone', '', 25, now), call('createSession', 'odd', '   ', 25, now, { $: 'odd' }), call('createSession', 'project', 'long '.repeat(2000), 25, now));

  // One session after another, each step from the answer before it.
  const S = { $: 's' };
  const look = (w, after, name = 'usual', more) => ({ ...call('evaluateTick', S, { $: name }, w && more ? { ...w, with: more } : w, now + after), keep: { s: 'session' } });
  const story = (name, goal, steps) => group(name, [{ ...call('createSession', 'small', name, goal, now, { $: 'small' }), keep: { s: '' } }, ...steps], zone);
  const names = ['code', 'github', 'youtube', 'netflix', 'discord', 'steam', 'desktop', 'self', 'newTab', 'profile', 'hotTake', 'vlc', 'dinner'];
  const front = Object.fromEntries(names.map((name, i) => [name, windows[i]]));
  const [code, github, youtube, , discord, , desktop, self, , , , vlc, dinner] = names.map(($) => ({ $ }));
  const ask = (after, w = code, name = 'usual') => [call('nextDeadlineMs', S, { $: name }, w, now + after), call('secondsUntilNudge', S, { $: name }, now + after), call('liveFocusedMs', S, now + after, 5), call('focusScorePercent', S)];
  const second = 1000;
  const stories = [
    story('one minute, all of it focus', 1, [look(code, 0), ...ask(0), look(code, 20 * second), look(github, 50 * second), ...ask(55 * second), look(code, 60 * second), ...ask(61 * second), look(code, 90 * second)]),
    story('ten hours', 600, [look(code, 0), ...Array.from({ length: 12 }, (_, i) => look(code, (i + 1) * 5 * MINUTE)), ...ask(61 * MINUTE)]),
    story('a detour with every nudge', 25, [look(youtube, 0), ...ask(0, youtube), ...[10, 30, 31, 100, 150, 151, 270, 400, 900].flatMap((t) => [look(youtube, t * second), ...ask(t * second, youtube)]), look(code, 901 * second), look(code, 925 * second), look(youtube, 926 * second), ...ask(926 * second, youtube)]),
    story('two hops in the same moment', 25, [look(youtube, 0), look(discord, 0), look(vlc, 0), look(youtube, 0), look(code, 0), look(vlc, 0), look(dinner, 1), look(dinner, 30 * second), look(youtube, 30 * second), look(youtube, 35 * second)]),
    story('the clock goes back', 25, [look(code, MINUTE), look(code, 30 * second), ...ask(0), look(youtube, 10 * second), look(youtube, 50 * second), ...ask(0, youtube), look(youtube, -HOUR), look(code, 2 * MINUTE)]),
    story('sleep, with and without notice', 25, [look(code, 0), look(code, MINUTE), look(code, 8 * MINUTE), ...ask(20 * MINUTE), { ...call('checkpointSession', S, { $: 'usual' }, now + 9 * MINUTE), keep: { s: '' } }, { ...call('skipUnobservedTime', S, now + 3 * HOUR), keep: { s: '' } }, look(code, 3 * HOUR), look(code, 10 * HOUR), { ...call('skipUnobservedTime', S, now), keep: { s: '' } }]),
    story('away from the PC', 25, [look(code, 0), look(code, 4 * MINUTE, 'usual', { idleSeconds: 200 }), look(code, 6 * MINUTE, 'usual', { idleSeconds: 320 }), ...ask(6 * MINUTE, { ...code, with: { idleSeconds: 320 } }), look(code, 7 * MINUTE, 'usual', { idleSeconds: 380 }), look(code, 8 * MINUTE, 'usual', { idleSeconds: 440 }), look(code, 12 * MINUTE, 'usual', { idleSeconds: 700 }), look(code, 13 * MINUTE, 'usual', { idleSeconds: 12.5 }), look(null, 14 * MINUTE), ...ask(14 * MINUTE, null)]),
    story('breaks', 25, [look(code, 0), { ...call('pauseSession', S, 5, now + MINUTE, 5), keep: { s: '' } }, ...ask(MINUTE), look(youtube, 2 * MINUTE), ...ask(2 * MINUTE), look(code, 6 * MINUTE), look(code, 7 * MINUTE), { ...call('pauseSession', S, null, now + 8 * MINUTE, 5), keep: { s: '' } }, ...ask(8 * MINUTE), look(code, 40 * MINUTE), { ...call('resumeSession', S, now + 41 * MINUTE), keep: { s: '' } }, look(desktop, 41 * MINUTE), look(self, 42 * MINUTE), look(youtube, 43 * MINUTE), { ...call('pauseSession', S, 0, now + 44 * MINUTE, 5), keep: { s: '' } }, { ...call('pauseSession', S, 1, now + 45 * MINUTE, 5), keep: { s: '' } }, look(code, 60 * MINUTE)]),
    story('allowed for this session', 25, [look(vlc, 0), { ...call('allowTargetInSession', S, 'Vlc'), keep: { s: '' } }, { ...call('allowTargetInSession', S, ' vlc '), keep: { s: '' } }, { ...call('allowTargetInSession', S, '  '), keep: { s: '' } }, look(vlc, MINUTE), look(vlc, 2 * MINUTE), { ...call('allowTargetInSession', S, 'YouTube'), keep: { s: '' } }, look(youtube, 3 * MINUTE)]),
    ...['nudge', 'strict', 'zero', 'below', 'huge', 'fraction', 'noPresets'].map((name) => story(`settings: ${name}`, 10, [look(youtube, 0, name), ...ask(0, youtube, name), ...[3, 6, 13, 40, 95, 200, 1000].flatMap((t) => [look(youtube, t * second, name), ...ask(t * second, youtube, name)]), look(code, 1001 * second, name), look(code, 1100 * second, name), ...ask(1100 * second, code, name), call('idleThresholdMs', S, { $: name })])),
  ];

  // Saved and picked up again.
  const base = { ...callLibrary('createSession', ['small', 'a', 25, now - 2 * MINUTE, small]), status: 'focus', focusedMs: 60_000, lastTick: now - MINUTE, currentTarget: 'x', currentTitle: 'secret', currentProcess: 'y.exe', tempAllowed: ['vlc.exe', 'YouTube', 'A page title', 'Code.EXE '], targetVisits: { 'A page': 2 }, lastDetour: 'A page', timeline: [['focus', 60_000]], pendingBack: true, driftMs: 5, onTaskMs: 60_000, streakNudges: 2, lastNudgeAt: now - 90_000 };
  const saved = [base, { ...base, status: 'paused', pausedUntil: now + HOUR }, { ...base, done: true }, { ...base, lastTick: now - HOUR }, { ...base, lastTick: now - HOUR - 1 }, { ...base, lastTick: now + HOUR + 1 }, { ...base, timeline: undefined }];
  const { task: _task, ...noTask } = base;
  const broken = [{ ...base, timeline: [['focus', 60_000], ['nope', 5], ['focus', 1]] }, { ...base, timeline: 'x' }, null, 5, 'text', [], {}, noTask, { ...base, goalMin: '25' }, { ...base, tempAllowed: {} }, { ...base, distractions: null }, { ...base, status: 5 }, { ...base, lastTick: null }];
  const disk = [
    ...saved.flatMap((s) => [call('sessionForDisk', s, true), call('sessionForDisk', s), call('restoreSession', s, now), call('restoreSession', s, now, s.startedAt), call('forgetSessionHistory', s, { $: 'usual' }, now), call('focusScorePercent', s)]),
    ...broken.map((s) => call('restoreSession', s, now)),
    ...[0, -5, 1, 5, 12.5, 1e6].map((minutes) => call('maxObservedGapMs', minutes)),
  ];
  return answer({
    about: 'Sessions, one step at a time.',
    shared: { ...settings, project, odd, small, ...front },
    zones: { [zone]: zones[zone] },
    groups: [group('new sessions', calls, zone), ...stories, group('saved and picked up', disk, zone)],
  });
}

// ---------- short whole sessions ----------

function histories() {
  const file = historyFile();
  for (const h of file.histories) h.want = inZone(h.zone, () => play(callLibrary, file.shared, h));
  return file;
}

// ---------- long random sessions ----------

const WALKS = 200;
const STEPS = 200;

function walks() {
  const file = { about: `${WALKS} random sessions of ${STEPS} steps. See README.md for the steps.`, zones, shared: { ...settings, windows }, walks: [] };
  for (let i = 0; i < WALKS; i++) {
    const r = chance(1000 + i);
    const zone = r.one(ZONES);
    const listedOnly = i % 3 === 0;
    const changes = zones[zone].slice(1);
    const anyDay = at('2026-01-05T00:00:00Z') + r.upTo(700) * DAY;
    const change = changes.length ? r.one(changes)[0] : anyDay;
    // A third of them cross a change of hour and a third a midnight; the rest start at any time.
    const start = [change - r.upTo(3 * HOUR), anyDay + DAY - zones[zone][0][1] * MINUTE - r.upTo(2 * HOUR), anyDay + r.upTo(DAY)][i % 5 === 0 ? 2 : i % 2];
    const w = {
      name: `walk ${i}`, zone, ...(listedOnly ? { listedOnly } : {}), settings: r.one(Object.keys(settings)),
      start: [listedOnly ? 'project' : r.one(['project', 'work', 'study', 'open', 'gone']), r.one([1, 5, 10, 25, 25, 50, 90, 600]), start],
      steps: [],
    };
    let idle = 0;
    for (let n = 0; n < STEPS; n++) {
      const dt = r.one([0, 0, 1, 400, r.upTo(5000), r.upTo(5000), r.upTo(30_000), r.upTo(30_000), r.upTo(90_000), r.upTo(90_000), r.upTo(5 * MINUTE)]);
      const special = r.next();
      if (special < 0.02) w.steps.push(['pause', dt, listedOnly ? r.one([1, 5, 10]) : r.one([1, 5, 10, null, null, 0])]);
      else if (special < 0.04) w.steps.push(['resume', dt]);
      else if (special < 0.05 && !listedOnly) w.steps.push(['allow', dt]);
      else if (special < 0.06) w.steps.push(['sleep', dt]);
      else if (special < 0.065) w.steps.push(['restart', r.one([dt, HOUR - 1000, 2 * HOUR]), r.often(0.5)]);
      else if (special < 0.07) w.steps.push(['forget', dt]);
      else if (special < 0.085) w.steps.push(['settings', dt, r.one(Object.keys(settings))]);
      else if (special < 0.095) w.steps.push(['next', dt, [w.start[0], r.one([1, 10, 25, 50])]]);
      else {
        // Time without input grows by itself until the person comes back.
        idle = r.often(0.12) ? idle + dt / 1000 + r.upTo(400) : r.often(0.7) ? 0 : r.upTo(50) / 4;
        const gap = r.often(0.015) ? r.upTo(9 * HOUR) : r.often(0.01) ? -r.upTo(2 * HOUR) : dt;
        const seen = r.often(0.02) ? -1 : r.often(0.4) ? r.upTo(2) : r.upTo(listedOnly ? LISTED : windows.length);
        w.steps.push(idle ? [gap, seen, idle] : [gap, seen]);
      }
    }
    const digests = [];
    callLibrary('forgetLearnedBrowserProfiles', []);
    const run = (onStep) => inZone(zone, () => walk(callLibrary, file, w, null, onStep));
    w.end = digest(run((_, seen) => digests.push(digest(seen).slice(0, 4))));
    w.digests = digests.join('');
    if (process.argv[2] === '--show' && Number(process.argv[3]) === i) {
      callLibrary('forgetLearnedBrowserProfiles', []);
      const end = run((n, seen) => {
        if (n + 1 === Number(process.argv[4])) console.log(JSON.stringify({ step: w.steps[n], ...seen }, null, 1));
      });
      if (!process.argv[4]) console.log(JSON.stringify(end, null, 1));
    }
    file.walks.push(w);
  }
  return file;
}

// ---------- the tests of the Windows app ----------

/** What they asked when the app had the rules: recorded once, so the questions are only in the file. */
function windowsTests() {
  const file = JSON.parse(readFileSync(new URL('windows-tests.json', folder), 'utf8'));
  for (const { calls } of file.groups) {
    for (const c of calls) {
      delete c.want;
      delete c.digest;
    }
  }
  return answer(file, 400);
}

// ---------- writing ----------

/** The same answer with its fields in the order they were saved in, so that git shows only what changed. */
function inOrder(made, saved) {
  if (made === null || saved === null || typeof made !== 'object' || typeof saved !== 'object') return made;
  if (Array.isArray(made)) return made.map((v, i) => inOrder(v, saved[i] ?? null));
  const names = [...Object.keys(saved).filter((n) => n in made), ...Object.keys(made).filter((n) => !(n in saved))];
  return Object.fromEntries(names.map((n) => [n, inOrder(made[n], saved[n] ?? null)]));
}

/** One case per line, so a change shows up as a small difference. Invisible characters are written out. */
function format(file) {
  const flat = (value) => JSON.stringify(value).replace(/[\u007f-\u00a0\u200b-\u200f\u2028-\u202f\u3000\ufeff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  const lines = (list, indent) => `[\n${list.map((v) => indent + flat(v)).join(',\n')}\n${indent.slice(1)}]`;
  const parts = Object.entries(file).map(([name, value]) => {
    if (name === 'groups' || name === 'looks') {
      const key = name === 'groups' ? 'calls' : 'rows';
      const groups = value.map(({ [key]: list, ...rest }) => ` ${flat(rest).slice(0, -1)},"${key}":${lines(list, '  ')}}`);
      return `"${name}":[\n${groups.join(',\n')}\n]`;
    }
    if (name === 'walks' || name === 'histories') return `"${name}":${lines(value, ' ')}`;
    if (name === 'shared' || name === 'zones') return `"${name}":{\n${Object.entries(value).map(([n, v]) => ` ${flat(n)}:${flat(v)}`).join(',\n')}\n}`;
    return `${flat(name)}:${flat(value)}`;
  });
  return `{${parts.join(',\n')}}\n`;
}

const files = { calendar, looks, lists, shield, bubbles, statistics, tasks, sessions, histories, walks, 'windows-tests': windowsTests, 'new-rules': newRules };
mkdirSync(folder, { recursive: true });
let total = 0;
let old = 0;
for (const [name, make] of Object.entries(files)) {
  const text = format(make());
  const path = new URL(`${name}.json`, folder);
  total += Buffer.byteLength(text);
  let saved = null;
  try {
    saved = JSON.parse(readFileSync(path, 'utf8'));
  } catch {}
  // By what they say: the order of the fields of an answer means nothing.
  if (canonical(saved) === canonical(JSON.parse(text))) continue;
  if (process.argv[2] === '--check') {
    old += 1;
    console.log(`${name}.json is not up to date`);
  } else if (process.argv[2] !== '--show') {
    writeFileSync(path, saved ? format(inOrder(JSON.parse(text), saved)) : text);
    console.log(`${name}.json  ${(Buffer.byteLength(text) / 1024).toFixed(0)} KB`);
  }
}
if (process.argv[2] !== '--show') console.log(`${(total / 1024).toFixed(0)} KB in all`);
if (old) process.exitCode = 1;
