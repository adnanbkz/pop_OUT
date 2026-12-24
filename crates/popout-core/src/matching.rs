//! Is the window in front part of the task? Same input, same answer: no system calls here.
use crate::js::{compare, cut, is_letter_or_number, length, trim, trim_end};
use crate::raw::Raw;
use crate::sites::{
    app_name, Site, APPS, BROWSERS, NEUTRAL_APPS, SITES, SYSTEM_TERMINAL, WINDOWS_TERMINAL,
};
use crate::title::{
    clean_browser_title, compact, contains_word, detect_site, domain_name, host_of,
    is_neutral_tab_title, label_parts, normalize_entry, normalize_process, shares_its_address,
    site_for_entry, title_is_blocked_by, EdgeProfiles, Reserved,
};
use crate::types::{ActiveWindow, Lang, Preset, Sees};
use serde::Serialize;

/// Buckets for detours on no list. Statistics are saved for 60 days, so they never hold a window
/// title: an unknown page is counted as "other website".
pub const OTHER_SITE_KEY: &str = "@other-site";
pub const OTHER_APP_KEY: &str = "@other-app";
pub const OTHER_LEGACY_KEY: &str = "@other";

/// Store apps and, on older systems, Windows' Settings run inside this program.
const STORE_APP_HOST: &str = "applicationframehost.exe";
const SETTINGS_TITLES: [&str; 5] = [
    "settings",
    "configuración",
    "paramètres",
    "设置",
    "الإعدادات",
];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Verdict {
    Focus,
    Distracted,
    Neutral,
}

/// Why a window got its verdict. `Unlisted` can come with either one: on no list, the preset's
/// "allow unknown" switches decide.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Reason {
    Allowed,
    Blocked,
    Unlisted,
    Neutral,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowEvaluation {
    pub verdict: Verdict,
    /// Its name in a nudge. It may come from the window title, so it stays in memory.
    pub target: String,
    /// What it is counted under in the saved statistics.
    pub stats_key: String,
    pub explicitly_blocked: bool,
    pub reason: Reason,
}

impl WindowEvaluation {
    pub fn from_raw(raw: &Raw) -> Option<WindowEvaluation> {
        let reason = raw.get("reason").text();
        let blocked = raw.get("explicitlyBlocked").is_truthy() || reason == Some("blocked");
        let verdict = match raw.get("verdict").text()? {
            "focus" => Verdict::Focus,
            "distracted" => Verdict::Distracted,
            _ => Verdict::Neutral,
        };
        Some(WindowEvaluation {
            verdict,
            target: raw.get("target").text_or(""),
            stats_key: raw.get("statsKey").text_or(""),
            explicitly_blocked: blocked,
            reason: match (blocked, reason, verdict) {
                (true, ..) => Reason::Blocked,
                (_, _, Verdict::Neutral) => Reason::Neutral,
                (_, Some("unlisted"), _) | (_, _, Verdict::Distracted) => Reason::Unlisted,
                _ => Reason::Allowed,
            },
        })
    }
}

pub fn is_browser_process(process: &str) -> bool {
    BROWSERS.contains(&normalize_process(process).as_str())
}

/// A window with its program and page worked out once.
struct Look<'a> {
    win: &'a ActiveWindow,
    process: String,
    /// The page of a browser tab; None for other programs, and for a browser on a system that does
    /// not tell titles: there it is an app like any other.
    page: Option<String>,
}

impl<'a> Look<'a> {
    fn at(win: &'a ActiveWindow, reserved: &Reserved, profiles: &mut EdgeProfiles) -> Look<'a> {
        let process = normalize_process(&win.process_name);
        let tells_page = win.sees == Sees::Titles && BROWSERS.contains(&process.as_str());
        let page = tells_page.then(|| clean_browser_title(&win.window_title, reserved, profiles));
        Look { win, process, page }
    }

    fn is_neutral(&self) -> bool {
        let process = self.process.as_str();
        // File Explorer (folders, the desktop, Alt-Tab) is a tool, not a distraction.
        if self.win.is_self
            || process.is_empty()
            || process == "explorer.exe"
            || NEUTRAL_APPS.contains(&process)
        {
            return true;
        }
        if process == STORE_APP_HOST {
            let title = self.win.window_title.replace('\u{200b}', "");
            let title = trim(&title).to_lowercase();
            return title.is_empty() || SETTINGS_TITLES.contains(&title.as_str());
        }
        self.page
            .as_ref()
            .is_some_and(|page| page.is_empty() || is_neutral_tab_title(page))
    }

    fn target(&self) -> String {
        let Some(page) = &self.page else {
            return desktop_app_name(&self.process, &self.win.window_title);
        };
        if let Some(site) = detect_site(&page.to_lowercase()) {
            return site.label.to_string();
        }
        if page.is_empty() {
            let bare = self.process.strip_suffix(".exe").unwrap_or(&self.process);
            return app_name(&self.process).unwrap_or(bare).to_string();
        }
        let parts = label_parts(page);
        match parts.last() {
            Some(last) if parts.len() > 1 && length(last) <= 28 => shorten(last),
            _ => shorten(page),
        }
    }
}

fn shorten(name: &str) -> String {
    if length(name) > 32 {
        format!("{}…", trim_end(cut(name, 31)))
    } else {
        name.to_string()
    }
}

/// "VS Code", a Store app's title, or the program's own name with a capital letter.
fn desktop_app_name(process: &str, title: &str) -> String {
    let title = trim(title);
    if process == STORE_APP_HOST && !title.is_empty() {
        return shorten(title);
    }
    if let Some(name) = app_name(process) {
        return name.to_string();
    }
    if process.is_empty() {
        return if title.is_empty() {
            "Windows".to_string()
        } else {
            title.to_string()
        };
    }
    let bare = process.strip_suffix(".exe").unwrap_or(process);
    let mut rest = bare.chars();
    match rest.next() {
        // Past U+FFFF, JavaScript's first "character" is half a letter and has no capital.
        Some(first) if first <= '\u{ffff}' => first.to_uppercase().chain(rest).collect(),
        _ => bare.to_string(),
    }
}

/// Its name in the statistics: from the .exe, never from a title.
fn desktop_stats_key(process: &str, matched: Option<&str>) -> String {
    if process == STORE_APP_HOST {
        return matched.map_or(OTHER_APP_KEY.to_string(), normalize_entry);
    }
    desktop_app_name(process, "")
}

/// Allowed entries are generous: the site itself, or the words anywhere in the title.
fn tab_is_allowed_by(page: &str, site: Option<&Site>, entry: &str) -> bool {
    let entry = normalize_entry(entry);
    if entry.is_empty() || entry.ends_with(".exe") {
        return false;
    }
    if site_for_entry(&entry).is_some_and(|known| is_same_site(site, known)) {
        return true;
    }
    contains_word(page, &entry)
        || domain_of(&entry).is_some_and(|host| contains_word(page, domain_name(host)))
}

/// Blocked entries are strict, because they minimize the window.
fn tab_is_blocked_by(page: &str, site: Option<&Site>, entry: &str) -> bool {
    if entry.is_empty() || entry.ends_with(".exe") {
        return false;
    }
    if let Some(known) = site_for_entry(entry) {
        return is_same_site(site, known);
    }
    let host = domain_of(entry);
    title_is_blocked_by(page, host, host.map_or(entry, domain_name))
}

fn is_same_site(site: Option<&Site>, other: &Site) -> bool {
    site.is_some_and(|site| site.label == other.label)
}

/// The host of an entry that is an address ("marca.com/futbol"), not words.
fn domain_of(entry: &str) -> Option<&str> {
    let host = host_of(entry);
    (host.contains('.') && !host.contains(crate::js::is_space)).then_some(host)
}

/// "steam.exe" is that program or another one of the same app; "discord" is the app's name. Titles
/// are never searched: "youtube_api.py - Visual Studio Code" is VS Code.
fn app_is(process: &str, name: &str, entry: &str) -> bool {
    let entry = normalize_entry(entry);
    if entry.ends_with(".exe") {
        return process == entry
            || (process == SYSTEM_TERMINAL && entry == WINDOWS_TERMINAL)
            || app_name(&entry).is_some_and(|same| app_name(process) == Some(same));
    }
    let letters = compact(&entry);
    !letters.is_empty()
        && (letters == compact(process.strip_suffix(".exe").unwrap_or(process))
            || letters == compact(name))
}

/// The page title the way the user would say it. `preset`: its sites are never taken for a profile.
pub fn friendly_target(
    win: &ActiveWindow,
    preset: Option<&Preset>,
    profiles: &mut EdgeProfiles,
) -> String {
    Look::at(win, &reserved_of(preset), profiles).target()
}

pub fn is_neutral_window(
    win: &ActiveWindow,
    preset: Option<&Preset>,
    profiles: &mut EdgeProfiles,
) -> bool {
    Look::at(win, &reserved_of(preset), profiles).is_neutral()
}

pub fn reserved_of(preset: Option<&Preset>) -> Reserved {
    preset.map(Reserved::of).unwrap_or_default()
}

pub fn evaluate_active_window(
    win: &ActiveWindow,
    preset: &Preset,
    temp_allowed: &[String],
    profiles: &mut EdgeProfiles,
) -> WindowEvaluation {
    if win.sees == Sees::Nothing {
        // No name either: whatever is in front, nobody can say it was a detour.
        return WindowEvaluation {
            verdict: Verdict::Focus,
            target: String::new(),
            stats_key: String::new(),
            explicitly_blocked: false,
            reason: Reason::Allowed,
        };
    }
    let look = Look::at(win, &Reserved::of(preset), profiles);
    let target = look.target();
    let process = look.process.as_str();
    let answer = |verdict: Verdict, reason: Reason, stats_key: String| WindowEvaluation {
        verdict,
        target: target.clone(),
        stats_key,
        explicitly_blocked: reason == Reason::Blocked,
        reason,
    };
    let allowed = || answer(Verdict::Focus, Reason::Allowed, String::new());
    let blocked = |stats_key: String| answer(Verdict::Distracted, Reason::Blocked, stats_key);
    let unlisted = |is_fine: bool, stats_key: String| {
        answer(
            if is_fine {
                Verdict::Focus
            } else {
                Verdict::Distracted
            },
            Reason::Unlisted,
            stats_key,
        )
    };

    if look.is_neutral() {
        return answer(Verdict::Neutral, Reason::Neutral, String::new());
    }

    // 1. "Allow this session" on this page or app.
    let target_lower = target.to_lowercase();
    let is_this = |entry: String| !entry.is_empty() && (entry == target_lower || entry == process);
    if temp_allowed
        .iter()
        .any(|entry| is_this(normalize_entry(entry)))
    {
        return allowed();
    }

    // 2. A tab: blocked sites first (an allowed word like "rust" must not let a video through).
    if let Some(page) = &look.page {
        let page = page.to_lowercase();
        let site = detect_site(&page);
        let label = || site.map(|site| site.label.to_string());
        for entry in &preset.blocked_keywords {
            let entry = normalize_entry(entry);
            if entry == process || tab_is_blocked_by(&page, site, &entry) {
                let other = if entry == process {
                    desktop_app_name(process, "")
                } else {
                    entry
                };
                return blocked(label().unwrap_or(other));
            }
        }
        if preset
            .browser_keywords
            .iter()
            .any(|entry| tab_is_allowed_by(&page, site, entry))
        {
            return allowed();
        }
        return unlisted(
            preset.allow_unknown_browsers,
            label().unwrap_or(OTHER_SITE_KEY.to_string()),
        );
    }

    // 3. An app: one the user allowed wins, even if it is also on the blocked list.
    if preset
        .apps
        .iter()
        .any(|entry| app_is(process, &target, entry))
    {
        return allowed();
    }
    match preset
        .blocked_keywords
        .iter()
        .find(|entry| app_is(process, &target, entry))
    {
        Some(entry) => blocked(desktop_stats_key(process, Some(entry))),
        None => unlisted(
            preset.allow_unknown_apps == Some(true),
            desktop_stats_key(process, None),
        ),
    }
}

/// A name that can be saved: one of ours, never taken from a title.
pub fn is_safe_detour_label(name: &str) -> bool {
    [OTHER_SITE_KEY, OTHER_APP_KEY, OTHER_LEGACY_KEY].contains(&name)
        || SITES.iter().any(|site| site.label == name)
        || APPS.iter().any(|(_, app)| *app == name)
}

pub fn default_presets(lang: Lang) -> Vec<Preset> {
    let [project, work, study, writing] = match lang {
        Lang::En => ["Code", "Work", "Study", "Writing"],
        Lang::Zh => ["编程", "工作", "学习", "写作"],
        Lang::Es => ["Código", "Trabajo", "Estudio", "Escritura"],
        Lang::Ar => ["البرمجة", "العمل", "الدراسة", "الكتابة"],
        Lang::Fr => ["Code", "Travail", "Études", "Écriture"],
    };
    let blocked = "youtube|tiktok|instagram|reddit|netflix|twitch|discord.exe|steam.exe|epicgameslauncher.exe";
    let list = |entries: &str| entries.split('|').map(str::to_string).collect::<Vec<_>>();
    let preset = |id: &str, name: &str, emoji: &str, apps: &str, sites: &str| Preset {
        id: id.to_string(),
        name: name.to_string(),
        emoji: emoji.to_string(),
        apps: list(apps),
        browser_keywords: list(sites),
        blocked_keywords: list(blocked),
        blocked_ips: Some(Vec::new()),
        ..Preset::default()
    };
    let mut presets = vec![
        preset(
            "project",
            project,
            "🚀",
            "code.exe|cursor.exe|devenv.exe|windowsterminal.exe|powershell.exe|idea64.exe|pycharm64.exe|webstorm64.exe|zed.exe|figma.exe|obsidian.exe",
            "github|gitlab|stackoverflow|mdn|localhost|claude|chatgpt|rust",
        ),
        preset(
            "work",
            work,
            "💼",
            "winword.exe|excel.exe|powerpnt.exe|outlook.exe|ms-teams.exe|slack.exe|notion.exe|figma.exe|acrobat.exe",
            "gmail|calendar|google docs|google sheets|notion|slack|linear|figma|jira",
        ),
        preset(
            "study",
            study,
            "📚",
            "winword.exe|onenote.exe|obsidian.exe|notion.exe|anki.exe|acrobat.exe|acrord32.exe|sumatrapdf.exe",
            "wikipedia|khan academy|coursera|google docs|classroom|claude|deepl|scholar|pdf|overleaf",
        ),
        preset(
            "writing",
            writing,
            "✍️",
            "winword.exe|obsidian.exe|notion.exe|notepad.exe|notepad++.exe|typora.exe",
            "google docs|notion|deepl|wordreference|thesaurus",
        ),
    ];
    presets[3]
        .blocked_keywords
        .extend(list("x.com|twitter|facebook"));
    presets
}

// ---------- teaching a preset ----------
// "Allow this session" ends with the session, so the same false alarm came back every day. These
// turn a nudge, or a line of the statistics, into a lasting change to the preset.

/// Entries of a preset that stand for one app or site.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct PresetEntries {
    pub apps: Vec<String>,
    pub sites: Vec<String>,
}

impl PresetEntries {
    pub fn from_raw(raw: &Raw) -> PresetEntries {
        PresetEntries {
            apps: raw.get("apps").texts(),
            sites: raw.get("sites").texts(),
        }
    }

    fn of_app(exe: &str) -> PresetEntries {
        PresetEntries {
            apps: vec![exe.to_string()],
            sites: Vec::new(),
        }
    }

    fn all(&self) -> Vec<String> {
        [self.apps.as_slice(), &self.sites].concat()
    }
}

/// How the lists write a known site: its name, or its address when the name is too short ("x.com").
fn site_entry(site: &Site) -> String {
    let name = site.names[0].text;
    if length(name) >= 3 {
        name
    } else {
        site.domains.first().unwrap_or(&name)
    }
    .to_string()
}

/// The entries for the window in front. None when it is only known by its title (an unknown page, a
/// Store app): that could be a document or an email subject, and must not end up in the preset.
pub fn entries_for_window(
    process_name: &str,
    window_title: &str,
    preset: Option<&Preset>,
    sees: Sees,
    profiles: &mut EdgeProfiles,
) -> Option<PresetEntries> {
    let win = ActiveWindow {
        process_name: process_name.to_string(),
        window_title: window_title.to_string(),
        sees,
        ..ActiveWindow::default()
    };
    let look = Look::at(&win, &reserved_of(preset), profiles);
    if look.is_neutral() {
        return None;
    }
    if let Some(page) = &look.page {
        let site = detect_site(&page.to_lowercase())?;
        return Some(PresetEntries {
            apps: Vec::new(),
            sites: vec![site_entry(site)],
        });
    }
    let is_program = look.process != STORE_APP_HOST && look.process.ends_with(".exe");
    is_program.then(|| PresetEntries::of_app(&look.process))
}

/// The entries behind a name in the statistics; None for the "other" buckets and for browsers.
pub fn entries_for_detour(name: &str) -> Option<PresetEntries> {
    if name.is_empty() || [OTHER_SITE_KEY, OTHER_APP_KEY, OTHER_LEGACY_KEY].contains(&name) {
        return None;
    }
    let site = SITES.iter().find(|site| site.label == name);
    let app = APPS
        .iter()
        .find(|(exe, app)| *app == name && !BROWSERS.contains(exe));
    if site.is_some() || app.is_some() {
        return Some(PresetEntries {
            apps: app.iter().map(|(exe, _)| exe.to_string()).collect(),
            sites: site.iter().map(|site| site_entry(site)).collect(),
        });
    }
    if APPS.iter().any(|(_, app)| *app == name) {
        return None;
    }
    // Another app, named after its .exe: "Vlc" is vlc.exe.
    let mut letters = name.chars();
    let is_app_name = letters.next().is_some_and(|c| c.is_ascii_uppercase())
        && letters.all(|c| is_letter_or_number(c) || matches!(c, '_' | '+' | '-'));
    if is_app_name {
        return Some(PresetEntries::of_app(&format!(
            "{}.exe",
            name.to_lowercase()
        )));
    }
    let entry = normalize_entry(name);
    if entry.is_empty() {
        return None;
    }
    if entry.ends_with(".exe") {
        return Some(PresetEntries::of_app(&entry));
    }
    // From the user's own lists: a site, or a Store app's name. Both, since each rule only looks at
    // its own kind of window.
    let apps = if entry.contains('.') {
        Vec::new()
    } else {
        vec![entry.clone()]
    };
    Some(PresetEntries {
        apps,
        sites: vec![entry],
    })
}

/// "discord.exe" and "discord", or "youtube" and "youtube.com", are the same thing.
pub fn is_same_entry(a: &str, b: &str) -> bool {
    let (a, b) = (normalize_entry(a), normalize_entry(b));
    if a.is_empty() || b.is_empty() {
        return false;
    }
    if a == b {
        return true;
    }
    match (a.strip_suffix(".exe"), b.strip_suffix(".exe")) {
        (Some(_), Some(_)) => {
            app_name(&a).is_some_and(|name| app_name(&b) == Some(name)) || is_any_terminal(&a, &b)
        }
        (Some(bare), None) => is_app_called(&a, bare, &b),
        (None, Some(bare)) => is_app_called(&b, bare, &a),
        (None, None) => {
            site_for_entry(&a).is_some_and(|site| is_same_site(site_for_entry(&b), site))
        }
    }
}

/// In a list, Windows' terminal also stands for the one of Linux and macOS (see SYSTEM_TERMINAL), so one
/// of them can't stay allowed while the other is a distraction.
fn is_any_terminal(a: &str, b: &str) -> bool {
    [a, b] == [SYSTEM_TERMINAL, WINDOWS_TERMINAL] || [a, b] == [WINDOWS_TERMINAL, SYSTEM_TERMINAL]
}

fn is_app_called(exe: &str, bare: &str, name: &str) -> bool {
    let letters = compact(name);
    letters == compact(bare) || letters == compact(app_name(exe).unwrap_or_default())
}

fn has(list: &[String], entry: &str) -> bool {
    list.iter().any(|other| is_same_entry(other, entry))
}

fn with_added(list: &[String], add: &[String]) -> Vec<String> {
    let mut out = list.to_vec();
    for entry in add {
        if !has(&out, entry) {
            out.push(entry.clone());
        }
    }
    out
}

fn without(list: &[String], drop: &[String]) -> Vec<String> {
    list.iter()
        .filter(|entry| !has(drop, entry))
        .cloned()
        .collect()
}

/// The address in an entry ("example.com/games" is on "example.com"). None for a word or an app, and
/// for a site that shares its address with others ("docs.google.com/forms"): its title does tell it.
fn site_host(entry: &str) -> Option<String> {
    let entry = normalize_entry(entry);
    let host = host_of(&entry);
    let is_address = host.contains('.') && !entry.ends_with(".exe");
    (is_address && !shares_its_address(&entry)).then(|| host.to_string())
}

/// The preset with these entries always allowed, or always a distraction. Each one leaves the other
/// side, so the two lists never fight.
pub fn teach_preset(preset: &Preset, entries: &PresetEntries, allow: bool) -> Preset {
    let all = entries.all();
    let mut taught = preset.clone();
    if allow {
        taught.apps = with_added(&preset.apps, &entries.apps);
        taught.browser_keywords = with_added(&preset.browser_keywords, &entries.sites);
        // Blocks are looked at first, so one left behind would win. A title never tells the page, so
        // blocking example.com/games blocks all of example.com. A blocked .exe never stops a site:
        // it stays unless the app itself is allowed.
        let hosts: Vec<String> = entries.sites.iter().filter_map(|e| site_host(e)).collect();
        taught.blocked_keywords.retain(|entry| {
            let is_app = normalize_entry(entry).ends_with(".exe");
            let is_same = has(if is_app { &entries.apps } else { &all }, entry);
            !is_same && site_host(entry).is_none_or(|host| !hosts.contains(&host))
        });
    } else {
        taught.apps = without(&preset.apps, &entries.apps);
        taught.browser_keywords = without(&preset.browser_keywords, &entries.sites);
        taught.blocked_keywords = with_added(&preset.blocked_keywords, &all);
    }
    taught
}

/// What the preset does with these entries already: "allow", "block" or nothing.
pub fn preset_treats(preset: &Preset, entries: &PresetEntries) -> Option<&'static str> {
    let all = entries.all();
    if all.is_empty() {
        return None;
    }
    if all.iter().all(|entry| has(&preset.blocked_keywords, entry)) {
        return Some("block");
    }
    let allowed = entries.apps.iter().all(|entry| has(&preset.apps, entry))
        && entries
            .sites
            .iter()
            .all(|entry| has(&preset.browser_keywords, entry));
    allowed.then_some("allow")
}

/// Sorted without repeats, as `[...new Set(list)].sort()`.
pub fn sorted_set(mut list: Vec<String>) -> Vec<String> {
    list.sort_by(|a, b| compare(a, b));
    list.dedup();
    list
}
