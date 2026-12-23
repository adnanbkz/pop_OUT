//! Reads window titles: which page a browser tab shows, without the browser's name, the number of
//! notifications or the Edge profile around it.
use crate::js::{is_letter_or_number, is_space, length, trim, trim_end, trim_start};
use crate::sites::{Site, SEARCH_ENDINGS, SITES};
use crate::types::Preset;

/// Longer than this, a part of the title is the page's own text, not a profile name.
const MAX_PROFILE_NAME: usize = 40;
const MAX_LEARNED_PROFILES: usize = 8;

/// Lowercase letters and digits only: "Stack Overflow" and "stack-overflow" compare equal.
pub fn compact(text: &str) -> String {
    let mut lower = text.to_lowercase();
    lower.retain(is_letter_or_number);
    lower
}

/// An entry of the preset's lists as it is compared: "https://www.YouTube.com/" is "youtube.com".
pub fn normalize_entry(raw: &str) -> String {
    let lower = trim(raw).to_lowercase();
    let rest = lower
        .strip_prefix("https://")
        .or_else(|| lower.strip_prefix("http://"))
        .unwrap_or(&lower);
    rest.strip_prefix("www.")
        .unwrap_or(rest)
        .trim_end_matches('/')
        .to_string()
}

/// The name of a program without its folder, in lowercase.
pub fn normalize_process(process: &str) -> String {
    let name = trim(process);
    // A path has no line breaks. If a damaged one does, only its first line is taken for a folder.
    let line = name
        .find(['\n', '\r', '\u{2028}', '\u{2029}'])
        .unwrap_or(name.len());
    let start = name[..line].rfind(['\\', '/']).map_or(0, |slash| slash + 1);
    name[start..].to_lowercase()
}

/// "youtube.com" of "youtube.com/feed?x=1".
pub fn host_of(entry: &str) -> &str {
    entry.split(['/', '?', '#']).next().unwrap_or_default()
}

/// "marca" of "marca.com", "bbc" of "bbc.co.uk": the part of an address that names the site.
/// Empty when that part says nothing ("web.dev", "x.com").
pub fn domain_name(host: &str) -> &str {
    let mut labels: Vec<&str> = host.split('.').filter(|label| !label.is_empty()).collect();
    labels.pop();
    let is_ending = |label: &str| ["co", "com", "org", "net", "gov", "ac", "edu"].contains(&label);
    if labels.len() > 1 && labels.last().is_some_and(|label| is_ending(label)) {
        labels.pop();
    }
    let name = labels.last().copied().unwrap_or_default();
    let says_nothing = length(name) < 3 || ["www", "app", "web", "docs", "mail"].contains(&name);
    if says_nothing {
        ""
    } else {
        name
    }
}

pub fn host_matches(host: &str, domain: &str) -> bool {
    host.strip_suffix(domain)
        .is_some_and(|before| before.is_empty() || before.ends_with('.'))
}

/// Site names on the preset's lists, as `compact` writes them. A part of the title that is one of
/// these is a site, never an Edge profile.
#[derive(Default)]
pub struct Reserved {
    all: Vec<String>,
    blocked: Vec<String>,
}

impl Reserved {
    pub fn of(preset: &Preset) -> Reserved {
        let blocked = site_names(&preset.blocked_keywords);
        let mut all = site_names(&preset.browser_keywords);
        all.extend(blocked.iter().cloned());
        Reserved { all, blocked }
    }

    fn lists(&self, letters: &str) -> bool {
        self.all.iter().any(|name| name == letters)
    }

    fn blocks(&self, letters: &str) -> bool {
        self.blocked.iter().any(|name| name == letters)
    }
}

fn site_names(entries: &[String]) -> Vec<String> {
    let mut names = Vec::new();
    for raw in entries {
        let entry = normalize_entry(raw);
        if entry.ends_with(".exe") {
            continue;
        }
        names.push(compact(&entry));
        // "marca.com" shows up in titles as "... - MARCA".
        let host = host_of(&entry);
        if host.contains('.') {
            names.push(compact(domain_name(host)));
        }
    }
    names.retain(|name| !name.is_empty());
    names
}

/// Names of Edge profiles seen next to a New Tab page ("New tab - Adnan"), oldest first. The app
/// keeps them in memory while it runs and never saves them.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct EdgeProfiles(Vec<String>);

impl EdgeProfiles {
    pub fn forget(&mut self) {
        self.0.clear();
    }

    fn knows(&self, name: &str) -> bool {
        self.0.iter().any(|known| known == name)
    }

    /// The newest goes last; past the limit the oldest is dropped, so stray names cannot push out
    /// the profile in use.
    fn learn(&mut self, name: String) {
        self.0.retain(|known| *known != name);
        self.0.push(name);
        if self.0.len() > MAX_LEARNED_PROFILES {
            self.0.remove(0);
        }
    }
}

fn is_dash(c: char) -> bool {
    matches!(c, '-' | '–' | '—')
}

/// Splits at any of these separators when it has spaces on both sides ("Video - YouTube").
fn split_spaced(text: &str, is_separator: impl Fn(char) -> bool) -> Vec<&str> {
    let mut parts = Vec::new();
    let mut part_start = 0;
    let mut spaces_start = None;
    let mut chars = text.char_indices().peekable();
    while let Some((at, c)) = chars.next() {
        if is_space(c) {
            spaces_start.get_or_insert(at);
            continue;
        }
        let before = spaces_start.take();
        let (Some(before), true) = (before, is_separator(c)) else {
            continue;
        };
        if !chars.peek().is_some_and(|&(_, next)| is_space(next)) {
            continue;
        }
        while chars.next_if(|&(_, next)| is_space(next)).is_some() {}
        parts.push(&text[part_start..before]);
        part_start = chars.peek().map_or(text.len(), |&(next, _)| next);
    }
    parts.push(&text[part_start..]);
    parts
}

/// The parts of a title that make a short name for a page we do not know.
pub fn label_parts(clean: &str) -> Vec<&str> {
    let parts = split_spaced(clean, |c| is_dash(c) || matches!(c, '|' | '·' | '•'));
    parts.into_iter().filter(|part| !part.is_empty()).collect()
}

/// Takes pieces off the end of a text, for the endings browsers add to every title.
#[derive(Clone, Copy)]
struct End<'a>(&'a str);

impl<'a> End<'a> {
    /// `word`, in upper or lower case.
    fn word(self, word: &str) -> Option<End<'a>> {
        let mut rest = self.0;
        for expected in word.chars().rev() {
            let last = rest.chars().next_back()?;
            if fold(last) != expected {
                return None;
            }
            rest = &rest[..rest.len() - last.len_utf8()];
        }
        Some(End(rest))
    }

    /// `word`, or the same with this letter after it ("page", "pages").
    fn word_or_with(self, word: &str, extra: &str) -> Option<End<'a>> {
        self.word(extra)
            .and_then(|end| end.word(word))
            .or_else(|| self.word(word))
    }

    fn spaces(self) -> Option<End<'a>> {
        let rest = trim_end(self.0);
        (rest.len() < self.0.len()).then_some(End(rest))
    }

    fn maybe_spaces(self) -> End<'a> {
        End(trim_end(self.0))
    }

    fn digits(self) -> Option<End<'a>> {
        let rest = self.0.trim_end_matches(|c: char| c.is_ascii_digit());
        (rest.len() < self.0.len()).then_some(End(rest))
    }

    fn dash(self) -> Option<End<'a>> {
        self.0.strip_suffix(is_dash).map(End)
    }

    /// Spaces, a dash and spaces.
    fn spaced_dash(self) -> Option<End<'a>> {
        self.spaces()?.dash()?.spaces()
    }
}

/// Lowercase as a case-insensitive JavaScript pattern sees it: no other letter turns into a plain
/// one (the Kelvin sign is not a "k").
fn fold(c: char) -> char {
    if c.is_ascii() {
        return c.to_ascii_lowercase();
    }
    let mut lower = c.to_lowercase();
    match (lower.next(), lower.next()) {
        (Some(one), None) if !one.is_ascii() => one,
        _ => c,
    }
}

fn fold_all(text: &str) -> String {
    text.chars().map(fold).collect()
}

/// Chrome may add the profile after its name: "Page - Google Chrome - Work".
fn without_chrome(title: &str) -> &str {
    let with_profile = title.rfind(is_dash).and_then(|dash| {
        let profile = trim_start(title[dash..].trim_start_matches(is_dash));
        let spaced = title[dash..].chars().nth(1).is_some_and(is_space);
        let is_name = spaced && !profile.is_empty() && length(profile) <= MAX_PROFILE_NAME;
        is_name
            .then_some(End(&title[..dash]))?
            .spaces()?
            .word("google chrome")?
            .spaced_dash()
    });
    let alone = || End(title).word("google chrome")?.spaced_dash();
    with_profile.or_else(alone).map_or(title, |end| end.0)
}

fn without_edge(title: &str) -> Option<&str> {
    let end = End(title)
        .word("edge")?
        .maybe_spaces()
        .word("microsoft")?
        .spaced_dash()?;
    Some(end.0)
}

fn without_opera(title: &str) -> &str {
    let gx = || {
        End(title)
            .word("gx")?
            .spaces()?
            .word("opera")?
            .spaced_dash()
    };
    let alone = || End(title).word("opera")?.spaced_dash();
    alone().or_else(gx).map_or(title, |end| end.0)
}

fn without_name<'a>(title: &'a str, browser: &str) -> &'a str {
    End(title)
        .word(browser)
        .and_then(End::spaced_dash)
        .map_or(title, |end| end.0)
}

type Ending = for<'a> fn(End<'a>) -> Option<End<'a>>;

/// Edge's "Page and 3 more pages" (a window with several tabs), in our five languages.
const MORE_PAGES: [Ending; 5] = [
    |t| {
        t.word_or_with("page", "s")?
            .spaces()?
            .word("more")?
            .spaces()?
            .digits()?
            .spaces()?
            .word("and")?
            .spaces()
    },
    |t| {
        t.word("más")?
            .spaces()?
            .word_or_with("página", "s")?
            .spaces()?
            .digits()?
            .spaces()?
            .word("y")?
            .spaces()
    },
    |t| {
        let count = t
            .word_or_with("page", "s")?
            .spaces()?
            .word_or_with("autre", "s")?
            .spaces()?
            .digits()?;
        count.spaces()?.word("et")?.spaces()
    },
    |t| {
        Some(
            t.word("个页面")?
                .maybe_spaces()
                .digits()?
                .maybe_spaces()
                .word("和另外")?
                .maybe_spaces(),
        )
    },
    |t| {
        let count = t
            .word("أخرى")?
            .spaces()?
            .word_or_with("صفحا", "ت")?
            .spaces()?
            .digits()?;
        count.maybe_spaces().word("و")?.spaces()
    },
];

fn without_more_pages(text: &str) -> &str {
    let without = MORE_PAGES.iter().fold(text, |rest, ending| {
        ending(End(rest)).map_or(rest, |end| end.0)
    });
    trim(without)
}

fn has_more_pages(text: &str) -> bool {
    MORE_PAGES
        .iter()
        .any(|ending| ending(End(trim(text))).is_some())
}

/// "(3) YouTube" is "YouTube".
fn without_count(title: &str) -> &str {
    let count = title.strip_prefix('(').and_then(|rest| {
        let after = rest.trim_start_matches(|c: char| c.is_ascii_digit());
        let has_digits = after.len() < rest.len();
        has_digits
            .then(|| after.strip_prefix('+').unwrap_or(after))?
            .strip_prefix(')')
    });
    trim(count.unwrap_or(title))
}

/// Edge's own New Tab page in our five languages. Sites hardly ever use these as a title, so the
/// part after them is taken for the profile.
fn is_new_tab_title(text: &str) -> bool {
    const TITLES: [&str; 8] = [
        "new tab",
        "new inprivate tab",
        "nueva pestaña",
        "新标签页",
        "新建标签页",
        "nouvel onglet",
        "علامة تبويب جديدة",
        "inprivate",
    ];
    TITLES.contains(&fold_all(text).as_str())
}

/// Pages of the browser itself.
pub fn is_neutral_tab_title(text: &str) -> bool {
    let lower = fold_all(text);
    is_new_tab_title(text)
        || ["incognito", "settings", "configuración", "extensions"].contains(&lower.as_str())
        || ["about:", "chrome://", "edge://"]
            .iter()
            .any(|start| lower.starts_with(start))
}

/// Edge's default profile names in our five languages.
fn is_default_edge_profile(name: &str) -> bool {
    const NAMES: [&str; 16] = [
        "personal",
        "personnel",
        "work",
        "trabajo",
        "travail",
        "professionnel",
        "个人",
        "工作",
        "شخصي",
        "عمل",
        "العمل",
        "guest",
        "invitado",
        "invité",
        "访客",
        "ضيف",
    ];
    const NUMBERED: [&str; 6] = [
        "profile",
        "perfil",
        "profil",
        "配置文件",
        "个人资料",
        "ملف التعريف",
    ];
    let lower = fold_all(name);
    let bare = lower.strip_prefix('[').unwrap_or(&lower);
    let bare = bare.strip_suffix(']').unwrap_or(bare);
    NAMES.contains(&lower.as_str())
        || bare == "inprivate"
        || End(&lower)
            .digits()
            .is_some_and(|end| NUMBERED.contains(&end.maybe_spaces().0))
}

/// The parts of a tab title that can name the site: the first and the last. `*_letters` are the
/// same as `compact` writes them.
struct TitleParts<'a> {
    first: &'a str,
    last: &'a str,
    first_letters: String,
    last_letters: String,
    several: bool,
}

impl<'a> TitleParts<'a> {
    fn of(clean_lower: &'a str) -> TitleParts<'a> {
        let is_separator = |c: char| is_dash(c) || matches!(c, '|' | '•' | '·' | ':' | '/');
        let mut parts = split_spaced(clean_lower, is_separator);
        parts.iter_mut().for_each(|part| *part = trim(part));
        parts.retain(|part| !part.is_empty());
        let first = parts.first().copied().unwrap_or_default();
        let last = parts.last().copied().unwrap_or_default();
        TitleParts {
            first,
            last,
            first_letters: compact(first),
            last_letters: compact(last),
            several: parts.len() > 1,
        }
    }

    fn last_is(&self, name: &str, letters: &str) -> bool {
        self.last == name || (!letters.is_empty() && self.last_letters == letters)
    }

    /// "Instagram photos and videos": the site's own slogan at the end. Short names like "x" would
    /// match too much ("X Corp blog").
    fn ends_with_slogan(&self, name: &str) -> bool {
        let slogan = || {
            self.last
                .strip_prefix(name)
                .is_some_and(|rest| rest.starts_with(' '))
        };
        self.several && length(name) >= 4 && slogan()
    }

    /// The title names this site where sites put their name: at the end ("Video - YouTube"), alone
    /// ("Netflix") or first ("GitHub - owner/repo"). A page that only mentions it does not count.
    fn names(&self, name: &str, letters: &str) -> bool {
        if name.is_empty() || self.last.is_empty() {
            return false;
        }
        let is_first = self.first == name || (!letters.is_empty() && self.first_letters == letters);
        // "DeepL Translate: The world's most accurate translator".
        let starts = || {
            self.first
                .strip_prefix(name)
                .is_some_and(|rest| rest.starts_with(':'))
        };
        self.last_is(name, letters)
            || self.ends_with_slogan(name)
            || is_first
            || (!self.several && starts())
    }

    fn addresses(&self) -> impl Iterator<Item = (&'a str, &'a str)> {
        [self.last, self.first]
            .into_iter()
            .filter_map(address_of_title_part)
    }

    fn hosts(&self) -> impl Iterator<Item = &'a str> {
        self.addresses().map(|(host, _)| host)
    }
}

fn host_of_title_part(part: &str) -> Option<&str> {
    address_of_title_part(part).map(|(host, _)| host)
}

/// The host and what follows it when a part of the title is only an address, as in pages without a
/// title.
fn address_of_title_part(part: &str) -> Option<(&str, &str)> {
    let part = part
        .strip_prefix("https://")
        .or_else(|| part.strip_prefix("http://"))
        .unwrap_or(part);
    let is_host = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '-');
    let end = part.find(|c| !is_host(c)).unwrap_or(part.len());
    let (host, mut rest) = part.split_at(end);
    let (name, ending) = host.rsplit_once('.')?;
    if name.is_empty() || ending.len() < 2 || !ending.bytes().all(|b| b.is_ascii_lowercase()) {
        return None;
    }
    if let Some(port) = rest.strip_prefix(':') {
        rest = port.trim_start_matches(|c: char| c.is_ascii_digit());
        if rest.len() == port.len() {
            return None;
        }
    }
    let is_path = rest.starts_with(['/', '?', '#']) && !rest.contains(is_space);
    (rest.is_empty() || is_path).then(|| (host.strip_prefix("www.").unwrap_or(host), rest))
}

/// Google's editors share an address, and only its path says which one it is: "/forms" at
/// "docs.google.com" is Google Forms.
fn site_by_path(host: &str, path: &str) -> Option<&'static Site> {
    let folder = path.strip_prefix('/')?.split(['/', '?', '#']).next()?;
    let is_here = |domain: &&str| {
        domain
            .split_once('/')
            .is_some_and(|(shared, name)| name == folder && host_matches(host, shared))
    };
    SITES.iter().find(|site| site.domains.iter().any(is_here))
}

/// Is this entry one of several sites at the same address?
pub fn shares_its_address(entry: &str) -> bool {
    let host = host_of(entry);
    site_by_path(host, &entry[host.len()..]).is_some()
}

pub fn detect_site(clean_lower: &str) -> Option<&'static Site> {
    let parts = TitleParts::of(clean_lower);
    if parts.last.is_empty() {
        return None;
    }
    // The name at the end wins: "ytdl-org/youtube-dl - GitHub" is GitHub, not YouTube.
    let at_end = |site: &&Site| {
        let named = |name: &crate::sites::Name| {
            parts.last_is(name.text, name.letters) || parts.ends_with_slogan(name.text)
        };
        site.names.iter().any(named) || site.is_last_part(parts.last)
    };
    let by_host = || {
        parts.addresses().find_map(|(host, path)| {
            site_by_path(host, path).or_else(|| {
                SITES
                    .iter()
                    .find(|site| site.domains.iter().any(|d| host_matches(host, d)))
            })
        })
    };
    let named = |site: &&Site| {
        site.names
            .iter()
            .any(|name| parts.names(name.text, name.letters))
    };
    SITES
        .iter()
        .find(at_end)
        .or_else(by_host)
        .or_else(|| SITES.iter().find(named))
        .or_else(|| SITES.iter().find(|site| site.is_anywhere(clean_lower)))
}

/// The known site an entry of the lists stands for ("youtube", "youtube.com", "twitter"), if any.
pub fn site_for_entry(entry: &str) -> Option<&'static Site> {
    if entry.is_empty() || entry.ends_with(".exe") {
        return None;
    }
    let host = host_of(entry);
    if host.contains('.') {
        let owns = |domain: &&str| {
            host_matches(host, domain)
                || domain
                    .strip_prefix(host)
                    .is_some_and(|rest| rest.starts_with('.'))
        };
        let by_domain = site_by_path(host, &entry[host.len()..])
            .or_else(|| SITES.iter().find(|site| site.domains.iter().any(owns)));
        if by_domain.is_some() {
            return by_domain;
        }
    }
    let letters = compact(entry);
    if letters.is_empty() {
        return None;
    }
    SITES
        .iter()
        .find(|site| site.names.iter().any(|name| name.letters == letters))
}

/// Is a blocked entry this page? Only the site itself: its name where sites put it, or its
/// address. Never a page that merely mentions it, because blocking minimizes the window.
pub fn title_is_blocked_by(clean_lower: &str, host: Option<&str>, name: &str) -> bool {
    let parts = TitleParts::of(clean_lower);
    if host.is_some_and(|host| parts.hosts().any(|titled| host_matches(titled, host))) {
        return true;
    }
    parts.names(name, &compact(name)) || (parts.several && contains_word(parts.last, name))
}

/// Chinese and Japanese put no spaces between words.
fn has_cjk(text: &str) -> bool {
    text.chars().any(|c| {
        matches!(c, '\u{3040}'..='\u{30ff}' | '\u{3400}'..='\u{9fff}' | '\u{f900}'..='\u{faff}' | '\u{ac00}'..='\u{d7af}')
    })
}

/// `needle` as whole words: "rust" is in "The Rust Book", not in "trust".
pub fn contains_word(haystack: &str, needle: &str) -> bool {
    let (Some(first), Some(last)) = (needle.chars().next(), needle.chars().next_back()) else {
        return false;
    };
    if has_cjk(needle) {
        return haystack.contains(needle);
    }
    // Characters past U+FFFF are two units in JavaScript, and half a letter is not a letter.
    let is_word = |c: char| c == '_' || (c <= '\u{ffff}' && is_letter_or_number(c));
    let glued = |edge: char, next: Option<char>| is_word(edge) && next.is_some_and(is_word);
    let mut from = 0;
    while let Some(found) = haystack[from..].find(needle) {
        let at = from + found;
        let before = haystack[..at].chars().next_back();
        let after = haystack[at + needle.len()..].chars().next();
        if !glued(first, before) && !glued(last, after) {
            return true;
        }
        from = at + first.len_utf8();
    }
    false
}

/// A part of the title that names a site: a well-known one, a search engine, or one on the lists.
fn names_site(part: &str, reserved: &Reserved) -> bool {
    let lower = part.to_lowercase();
    let letters = compact(&lower);
    site_for_entry(&normalize_entry(&lower)).is_some()
        || SEARCH_ENDINGS.contains(&letters.as_str())
        || reserved.lists(&letters)
}

/// Could the end of "Settings - X" be an Edge profile? Not when it names a site: sites title pages
/// "Settings" too, and a blocked one would slip through.
fn could_be_edge_profile(name: &str, reserved: &Reserved) -> bool {
    let lower = name.to_lowercase();
    !compact(&lower).is_empty()
        && length(&lower) <= MAX_PROFILE_NAME
        && host_of_title_part(&lower).is_none()
        && !names_site(&lower, reserved)
}

/// A part that names a blocked or well-known distraction by itself ("(3) Netflix", "r/rust",
/// "youtube.com/watch?v=..."). Nobody calls a profile that, and sites end their titles with it.
fn names_distraction(part: &str, reserved: &Reserved) -> bool {
    let lower = without_more_pages(without_count(part)).to_lowercase();
    if lower.is_empty() {
        return false;
    }
    let letters = compact(&lower);
    if reserved.blocks(&letters) {
        return true;
    }
    let mut distractions = SITES.iter().filter(|site| site.is_distraction);
    if let Some(host) = host_of_title_part(&lower) {
        return reserved.blocks(&compact(host))
            || reserved.blocks(&compact(domain_name(host)))
            || distractions
                .any(|site| site.domains.iter().any(|domain| host_matches(host, domain)));
    }
    distractions.any(|site| {
        let named = site
            .names
            .iter()
            .any(|name| lower == name.text || letters == name.letters);
        named || site.is_last_part(&lower)
    })
}

/// A page title that names a site by itself, the way sites do ("YouTube", "Home / X").
fn page_title_names_site(page: &str, reserved: &Reserved) -> bool {
    let lower = without_count(page).to_lowercase();
    !lower.is_empty() && (detect_site(&lower).is_some() || reserved.lists(&compact(&lower)))
}

/// Takes off Edge's profile ("Page - Work"), learning the user's own names from New Tab pages.
fn without_edge_profile(rest: &str, reserved: &Reserved, profiles: &mut EdgeProfiles) -> String {
    let parts = split_spaced(rest, is_dash);
    let [before @ .., last] = parts.as_slice() else {
        return rest.to_string();
    };
    let Some(before_last) = before.last() else {
        return rest.to_string();
    };
    let last = trim(last);
    let page = before.join(" - ");
    // Edge writes "and 2 more pages" before the profile, so a part that ends with it is the page's site.
    if has_more_pages(last) {
        return rest.to_string();
    }
    if is_default_edge_profile(last) {
        return page;
    }
    // "new tab - YouTube" is a YouTube search, learned or not.
    if names_distraction(last, reserved) {
        return rest.to_string();
    }
    let short = length(last) <= MAX_PROFILE_NAME;
    // For the same reason, what follows "and 2 more pages" is the profile, even one named after a site.
    if has_more_pages(&page) && short {
        profiles.learn(last.to_lowercase());
        return page;
    }
    let inner = without_more_pages(&page);
    if parts.len() == 2 {
        // The New Tab page names no site, so the last part is the profile, whatever it says.
        if is_new_tab_title(inner) {
            if !last.is_empty() && short {
                profiles.learn(last.to_lowercase());
            }
            return page;
        }
        // Most likely Edge's own page, but sites use this title too: it never teaches a name.
        if is_neutral_tab_title(inner) && could_be_edge_profile(last, reserved) {
            return page;
        }
    }
    if !profiles.knows(&last.to_lowercase()) {
        // Not learned yet. "lofi - YouTube - Adnan": a distraction right before the last part means
        // the last part is the profile. Left on, it would hide YouTube. But most people have one
        // profile and see no name at all, so a last part that names a site is that site: "Video
        // script - YouTube - Google Docs" is a document.
        let is_profile = parts.len() > 2
            && short
            && !names_site(last, reserved)
            && names_distraction(before_last, reserved);
        return if is_profile { page } else { rest.to_string() };
    }
    // A learned name goes, even one that is also a site's: otherwise every page of that profile
    // would be read as that site. With only two parts, "Team calendar - Contoso" keeps its site,
    // unless the page names one by itself: "YouTube - Claude" is YouTube in the "Claude" profile.
    if parts.len() > 2
        || could_be_edge_profile(last, reserved)
        || page_title_names_site(inner, reserved)
    {
        page
    } else {
        rest.to_string()
    }
}

/// The page's own title, without what the browser adds around it.
pub fn clean_browser_title(
    title: &str,
    reserved: &Reserved,
    profiles: &mut EdgeProfiles,
) -> String {
    // Edge puts an invisible space inside its own name.
    let title = title.replace('\u{200b}', "");
    let full = trim(&title);
    let is_edge = without_edge(full).is_some();
    let mut clean = trim(without_chrome(full));
    clean = trim(without_edge(clean).unwrap_or(clean));
    clean = trim(without_name(clean, "mozilla firefox"));
    clean = trim(without_name(clean, "brave"));
    clean = trim(without_opera(clean));
    for browser in ["vivaldi", "arc", "zen browser"] {
        clean = trim(without_name(clean, browser));
    }
    // The profile comes right before the browser's name, so it goes before "and 3 more pages".
    let page = if is_edge {
        without_edge_profile(clean, reserved, profiles)
    } else {
        clean.to_string()
    };
    let mut clean = trim(&page);
    for ending in MORE_PAGES {
        clean = trim(ending(End(clean)).map_or(clean, |end| end.0));
    }
    without_count(clean).to_string()
}
