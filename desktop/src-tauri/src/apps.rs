//! Friendly names and icons for the app IDs the detectors report ("org.mozilla.firefox" becomes
//! "Firefox"). They come from the installed .desktop files, the same files the app menu reads.
//! Everything is read from local disk, only when the picker asks, and kept in memory.

use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager};

/// The parts of a .desktop file pop_OUT uses.
#[derive(Clone, Debug, PartialEq)]
struct Entry {
    /// The desktop file ID: its path under applications/, "/" turned into "-", minus ".desktop".
    id: String,
    name: String,
    icon: Option<String>,
    wm_class: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct AppInfo {
    id: String,
    name: Option<String>,
    /// A data: URL, so the web view shows it without reading files itself.
    icon: Option<String>,
}

/// The keys to try for a localized value, most specific first, as the desktop entry spec says:
/// "es_ES.UTF-8@euro" gives es_ES@euro, es_ES, es@euro, es.
fn locale_keys(locale: &str) -> Vec<String> {
    let (rest, modifier) = match locale.split_once('@') {
        Some((rest, modifier)) => (rest, Some(modifier)),
        None => (locale, None),
    };
    let rest = rest.split('.').next().unwrap_or_default();
    let (lang, country) = match rest.split_once('_') {
        Some((lang, country)) => (lang, Some(country)),
        None => (rest, None),
    };
    if lang.is_empty() || lang == "C" || lang == "POSIX" {
        return Vec::new();
    }
    let mut keys = Vec::new();
    if let (Some(country), Some(modifier)) = (country, modifier) {
        keys.push(format!("{lang}_{country}@{modifier}"));
    }
    if let Some(country) = country {
        keys.push(format!("{lang}_{country}"));
    }
    if let Some(modifier) = modifier {
        keys.push(format!("{lang}@{modifier}"));
    }
    keys.push(lang.to_owned());
    keys
}

/// The language the app menu uses: LC_ALL, then LC_MESSAGES, then LANG.
fn system_locale(var: impl Fn(&str) -> Option<String>) -> String {
    ["LC_ALL", "LC_MESSAGES", "LANG"]
        .into_iter()
        .filter_map(var)
        .find(|value| !value.is_empty())
        .unwrap_or_default()
}

/// Undoes the escapes the spec allows in values (\s, \n, \t, \r, \\).
fn unescape(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    let mut chars = value.chars();
    while let Some(c) = chars.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        match chars.next() {
            // Line breaks and tabs would only break a one-line label.
            Some('s' | 'n' | 't' | 'r') => out.push(' '),
            Some(other) => out.push(other),
            None => {}
        }
    }
    out
}

/// Reads the [Desktop Entry] group. Returns None for deleted (Hidden) entries, non-applications
/// and entries without a name.
fn parse_entry(id: &str, text: &str, locales: &[String]) -> Option<Entry> {
    let mut in_entry = false;
    let mut values: HashMap<&str, &str> = HashMap::new();
    for line in text.lines() {
        let line = line.trim();
        if line.starts_with('[') {
            in_entry = line == "[Desktop Entry]";
            continue;
        }
        if !in_entry || line.starts_with('#') {
            continue;
        }
        if let Some((key, value)) = line.split_once('=') {
            values.entry(key.trim()).or_insert(value.trim());
        }
    }
    let hidden = values.get("Hidden") == Some(&"true");
    if hidden || values.get("Type").is_some_and(|kind| *kind != "Application") {
        return None;
    }
    let localized = locales
        .iter()
        .find_map(|locale| values.get(format!("Name[{locale}]").as_str()));
    let name = unescape(localized.or(values.get("Name"))?);
    let name = name.trim();
    if name.is_empty() || name.chars().any(char::is_control) {
        return None;
    }
    let text = |key: &str| {
        values
            .get(key)
            .map(|value| unescape(value).trim().to_owned())
            .filter(|value| !value.is_empty())
    };
    Some(Entry {
        id: id.to_owned(),
        name: name.chars().take(80).collect(),
        icon: text("Icon"),
        wm_class: text("StartupWMClass"),
    })
}

/// Finds the entry for an app ID or X11 class, ignoring case. In order: the file is named after
/// it (org.mozilla.firefox, foot), the entry declares it as its window class (Code, a snap's
/// firefox), or it is the last part of a reverse-DNS file name (nautilus, org.gnome.Nautilus).
fn find<'a>(entries: &'a [Entry], app: &str) -> Option<&'a Entry> {
    let same = |value: &str| value.eq_ignore_ascii_case(app);
    entries
        .iter()
        .find(|entry| same(&entry.id))
        .or_else(|| entries.iter().find(|entry| entry.wm_class.as_deref().is_some_and(same)))
        .or_else(|| {
            entries.iter().find(|entry| {
                entry.id.contains('.') && entry.id.rsplit('.').next().is_some_and(same)
            })
        })
}

/// Your own data folder: $XDG_DATA_HOME, or ~/.local/share by default.
pub fn data_home(var: impl Fn(&str) -> Option<String>) -> Option<PathBuf> {
    var("XDG_DATA_HOME")
        .filter(|dir| dir.starts_with('/'))
        .map(PathBuf::from)
        .or_else(|| {
            var("HOME")
                .filter(|home| home.starts_with('/'))
                .map(|home| Path::new(&home).join(".local/share"))
        })
}

/// $XDG_DATA_HOME first, then $XDG_DATA_DIRS, with the spec's defaults.
fn data_dirs(var: impl Fn(&str) -> Option<String>) -> Vec<PathBuf> {
    let home = data_home(&var);
    let system = var("XDG_DATA_DIRS")
        .filter(|dirs| !dirs.is_empty())
        .unwrap_or_else(|| "/usr/local/share:/usr/share".to_owned());
    let mut dirs: Vec<PathBuf> = home.into_iter().collect();
    for dir in system.split(':').filter(|dir| dir.starts_with('/')) {
        let dir = PathBuf::from(dir);
        if !dirs.contains(&dir) {
            dirs.push(dir);
        }
    }
    dirs
}

/// Every .desktop file under one applications/ folder (subfolders included), as (ID, path).
fn desktop_files(dir: &Path, prefix: &str, depth: u8, out: &mut Vec<(String, PathBuf)>) {
    let Ok(read) = fs::read_dir(dir) else {
        return;
    };
    for item in read.flatten() {
        let path = item.path();
        let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
            continue;
        };
        if path.is_dir() && depth < 3 {
            desktop_files(&path, &format!("{prefix}{name}-"), depth + 1, out);
        } else if let Some(stem) = name.strip_suffix(".desktop") {
            out.push((format!("{prefix}{stem}"), path));
        }
    }
}

fn scan(dirs: &[PathBuf], locales: &[String]) -> Vec<Entry> {
    let mut seen = HashSet::new();
    let mut entries = Vec::new();
    for dir in dirs {
        let mut files = Vec::new();
        desktop_files(&dir.join("applications"), "", 0, &mut files);
        // Sorted, so the same files always give the same answer.
        files.sort();
        for (id, path) in files {
            // An earlier folder (your own ~/.local/share) overrides the system's copy.
            if !seen.insert(id.clone()) {
                continue;
            }
            let Ok(meta) = fs::metadata(&path) else {
                continue;
            };
            if meta.len() > 64 * 1024 {
                continue;
            }
            if let Some(entry) = fs::read_to_string(&path)
                .ok()
                .and_then(|text| parse_entry(&id, &text, locales))
            {
                entries.push(entry);
            }
        }
    }
    entries
}

const MAX_ICON_BYTES: u64 = 256 * 1024;

/// Where an icon named in a .desktop file can be, best size for a small chip first. Every app
/// installs into the "hicolor" theme, which all icon themes fall back to.
fn icon_candidates(icon: &str, dirs: &[PathBuf]) -> Vec<PathBuf> {
    if icon.starts_with('/') {
        return vec![PathBuf::from(icon)];
    }
    if icon.contains('/') || icon.contains("..") {
        return Vec::new();
    }
    // Old entries sometimes name the file, extension included.
    let name = icon
        .strip_suffix(".png")
        .or_else(|| icon.strip_suffix(".svg"))
        .unwrap_or(icon);
    let mut paths = Vec::new();
    for dir in dirs {
        let theme = dir.join("icons/hicolor");
        for size in ["48x48", "64x64", "32x32", "96x96", "128x128", "256x256", "24x24"] {
            paths.push(theme.join(size).join("apps").join(format!("{name}.png")));
        }
        paths.push(theme.join("scalable/apps").join(format!("{name}.svg")));
    }
    for dir in dirs {
        paths.push(dir.join("pixmaps").join(format!("{name}.png")));
        paths.push(dir.join("pixmaps").join(format!("{name}.svg")));
    }
    paths
}

fn image_type(path: &Path) -> Option<&'static str> {
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "svg" => Some("image/svg+xml"),
        _ => None,
    }
}

fn load_icon(icon: &str, dirs: &[PathBuf]) -> Option<String> {
    icon_candidates(icon, dirs).into_iter().find_map(|path| {
        let kind = image_type(&path)?;
        let meta = fs::metadata(&path).ok()?;
        if !meta.is_file() || meta.len() > MAX_ICON_BYTES {
            return None;
        }
        let bytes = fs::read(&path).ok()?;
        Some(format!("data:{kind};base64,{}", base64(&bytes)))
    })
}

fn base64(bytes: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = (u32::from(b[0]) << 16) | (u32::from(b[1]) << 8) | u32::from(b[2]);
        for i in 0..4 {
            if i <= chunk.len() {
                out.push(ALPHABET[((n >> (18 - 6 * i)) & 63) as usize] as char);
            } else {
                out.push('=');
            }
        }
    }
    out
}

/// Desktop entries and icons, read on first use and kept for the life of the app.
#[derive(Default)]
pub struct Catalog(Mutex<Option<Cache>>);

struct Cache {
    dirs: Vec<PathBuf>,
    locales: Vec<String>,
    entries: Vec<Entry>,
    icons: HashMap<String, Option<String>>,
    /// IDs that were missing even after re-reading the folders once, so we don't keep looking.
    unknown: HashSet<String>,
}

impl Cache {
    fn new(dirs: Vec<PathBuf>, locales: Vec<String>) -> Self {
        let entries = scan(&dirs, &locales);
        Self {
            dirs,
            locales,
            entries,
            icons: HashMap::new(),
            unknown: HashSet::new(),
        }
    }

    /// `fresh` says the folders were read during this request, so a miss is a real miss.
    fn info(&mut self, id: &str, fresh: &mut bool) -> AppInfo {
        let key = id.to_lowercase();
        if find(&self.entries, id).is_none() && self.unknown.insert(key) && !*fresh {
            // Maybe it was installed after pop_OUT started: read the folders again, once per ID.
            self.entries = scan(&self.dirs, &self.locales);
            *fresh = true;
        }
        let Some(entry) = find(&self.entries, id).cloned() else {
            return AppInfo {
                id: id.to_owned(),
                name: None,
                icon: None,
            };
        };
        let icon = entry.icon.and_then(|icon| {
            let dirs = &self.dirs;
            self.icons
                .entry(icon)
                .or_insert_with_key(|icon| load_icon(icon, dirs))
                .clone()
        });
        AppInfo {
            id: id.to_owned(),
            name: Some(entry.name),
            icon,
        }
    }
}

/// Names and icons for the given app IDs. Matching still uses the IDs; this is only for display.
#[tauri::command]
pub async fn app_info(app: AppHandle, ids: Vec<String>) -> Vec<AppInfo> {
    let ids: Vec<String> = ids
        .into_iter()
        .filter(|id| !id.is_empty() && id.len() <= 256)
        .take(64)
        .collect();
    // Reading files blocks, so it runs off the thread that answers the window.
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Catalog>();
        let mut cache = state.0.lock().unwrap();
        let mut fresh = cache.is_none();
        let cache = cache.get_or_insert_with(|| {
            let var = |name: &str| std::env::var(name).ok();
            Cache::new(data_dirs(var), locale_keys(&system_locale(var)))
        });
        ids.iter().map(|id| cache.info(id, &mut fresh)).collect()
    })
    .await
    .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    const FIREFOX: &str = "[Desktop Entry]\nVersion=1.0\nName=Firefox\nName[es]=Navegador Firefox\n\
        GenericName=Web Browser\nIcon=org.mozilla.firefox\nType=Application\n\
        StartupWMClass=firefox\n\n[Desktop Action new-window]\nName=New Window\nIcon=other\n";

    fn entry(id: &str, name: &str, wm_class: Option<&str>) -> Entry {
        Entry {
            id: id.into(),
            name: name.into(),
            icon: None,
            wm_class: wm_class.map(Into::into),
        }
    }

    #[test]
    fn locales_go_from_most_to_least_specific() {
        assert_eq!(
            locale_keys("es_ES.UTF-8@euro"),
            ["es_ES@euro", "es_ES", "es@euro", "es"]
        );
        assert_eq!(locale_keys("pt_BR.UTF-8"), ["pt_BR", "pt"]);
        assert_eq!(locale_keys("fr"), ["fr"]);
        assert!(locale_keys("C.UTF-8").is_empty());
        assert!(locale_keys("").is_empty());
    }

    #[test]
    fn the_first_set_locale_variable_wins() {
        let env = |pairs: &'static [(&'static str, &'static str)]| {
            move |name: &str| {
                pairs
                    .iter()
                    .find(|(key, _)| *key == name)
                    .map(|(_, value)| (*value).to_owned())
            }
        };
        let both = env(&[("LANG", "en_US.UTF-8"), ("LC_MESSAGES", "es_ES.UTF-8")]);
        assert_eq!(system_locale(both), "es_ES.UTF-8");
        let empty_all = env(&[("LC_ALL", ""), ("LANG", "fr_FR.UTF-8")]);
        assert_eq!(system_locale(empty_all), "fr_FR.UTF-8");
        assert_eq!(system_locale(env(&[])), "");
    }

    #[test]
    fn the_name_follows_the_system_language() {
        let spanish = parse_entry("firefox", FIREFOX, &locale_keys("es_ES.UTF-8")).unwrap();
        assert_eq!(spanish.name, "Navegador Firefox");
        let english = parse_entry("firefox", FIREFOX, &locale_keys("en_GB.UTF-8")).unwrap();
        assert_eq!(english.name, "Firefox");
        // Values from other groups, such as actions, are ignored.
        assert_eq!(english.icon.as_deref(), Some("org.mozilla.firefox"));
        assert_eq!(english.wm_class.as_deref(), Some("firefox"));
    }

    #[test]
    fn hidden_nameless_and_non_app_entries_are_skipped() {
        let locales = Vec::new();
        for text in [
            "[Desktop Entry]\nName=A\nHidden=true\n",
            "[Desktop Entry]\nName=A\nType=Link\n",
            "[Desktop Entry]\nIcon=a\n",
            "[Other]\nName=A\n",
            "[Desktop Entry]\nName=  \n",
        ] {
            assert_eq!(parse_entry("a", text, &locales), None, "{text}");
        }
        let escaped = parse_entry("a", "[Desktop Entry]\nName=My\\sEditor\n", &locales).unwrap();
        assert_eq!(escaped.name, "My Editor");
    }

    #[test]
    fn ids_match_file_names_window_classes_and_reverse_dns_names() {
        let entries = [
            entry("org.mozilla.firefox", "Firefox", Some("firefox")),
            entry("code", "Visual Studio Code", Some("Code")),
            entry("org.gnome.Nautilus", "Files", None),
            entry("foot", "Foot", None),
        ];
        let name = |app: &str| find(&entries, app).map(|entry| entry.name.as_str());
        assert_eq!(name("org.mozilla.firefox"), Some("Firefox"));
        assert_eq!(name("firefox"), Some("Firefox"));
        assert_eq!(name("Code"), Some("Visual Studio Code"));
        assert_eq!(name("Org.gnome.Nautilus"), Some("Files"));
        assert_eq!(name("nautilus"), Some("Files"));
        assert_eq!(name("FOOT"), Some("Foot"));
        assert_eq!(name("gimp"), None);
    }

    #[test]
    fn data_dirs_follow_the_xdg_spec() {
        let env = |home: Option<&'static str>, dirs: Option<&'static str>| {
            move |name: &str| match name {
                "HOME" => Some("/home/ana".to_owned()),
                "XDG_DATA_HOME" => home.map(str::to_owned),
                "XDG_DATA_DIRS" => dirs.map(str::to_owned),
                _ => None,
            }
        };
        let paths = |dirs: Vec<PathBuf>| {
            dirs.into_iter()
                .map(|dir| dir.display().to_string())
                .collect::<Vec<_>>()
        };
        assert_eq!(
            paths(data_dirs(env(None, None))),
            ["/home/ana/.local/share", "/usr/local/share", "/usr/share"]
        );
        // Relative paths are ignored, as the spec asks, and duplicates are read once.
        let flatpak = "/var/lib/flatpak/exports/share:rel:/usr/share:/usr/share";
        assert_eq!(
            paths(data_dirs(env(Some("data"), Some(flatpak)))),
            ["/home/ana/.local/share", "/var/lib/flatpak/exports/share", "/usr/share"]
        );
    }

    #[test]
    fn icon_names_never_leave_the_icon_folders() {
        let dirs = [PathBuf::from("/usr/share")];
        assert!(icon_candidates("../../etc/passwd", &dirs).is_empty());
        assert!(icon_candidates("a/b", &dirs).is_empty());
        let paths = icon_candidates("foot.png", &dirs);
        assert_eq!(paths[0], Path::new("/usr/share/icons/hicolor/48x48/apps/foot.png"));
        assert!(paths.contains(&PathBuf::from("/usr/share/icons/hicolor/scalable/apps/foot.svg")));
        assert!(paths.contains(&PathBuf::from("/usr/share/pixmaps/foot.png")));
        // Only PNG and SVG files become images.
        assert_eq!(image_type(Path::new("/x/a.xpm")), None);
        assert_eq!(image_type(Path::new("/x/a.SVG")), Some("image/svg+xml"));
    }

    #[test]
    fn base64_matches_the_standard_vectors() {
        let cases = [
            ("", ""),
            ("f", "Zg=="),
            ("fo", "Zm8="),
            ("foo", "Zm9v"),
            ("foobar", "Zm9vYmFy"),
        ];
        for (plain, encoded) in cases {
            assert_eq!(base64(plain.as_bytes()), encoded);
        }
        assert_eq!(base64(&[0xff, 0xfe, 0x00]), "//4A");
    }

    #[test]
    fn a_real_folder_is_read_and_user_entries_override_system_ones() {
        let root = std::env::temp_dir().join(format!("pop-out-apps-{}", std::process::id()));
        let user = root.join("home");
        let system = root.join("system");
        let konsole = "applications/kde/org.kde.konsole.desktop";
        for (dir, file, text) in [
            (&system, "applications/foot.desktop", "[Desktop Entry]\nName=Foot\nIcon=foot\n"),
            (&system, konsole, "[Desktop Entry]\nName=Konsole\n"),
            (&user, "applications/foot.desktop", "[Desktop Entry]\nName=My terminal\nIcon=foot\n"),
            (&system, "icons/hicolor/scalable/apps/foot.svg", "<svg/>"),
        ] {
            let path = dir.join(file);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, text).unwrap();
        }
        let mut cache = Cache::new(vec![user, system.clone()], Vec::new());
        let mut fresh = true;
        let foot = cache.info("foot", &mut fresh);
        assert_eq!(foot.name.as_deref(), Some("My terminal"));
        assert_eq!(foot.icon.as_deref(), Some("data:image/svg+xml;base64,PHN2Zy8+"));
        // Files in subfolders get the folder in their ID.
        let name = |cache: &mut Cache, id: &str, fresh: &mut bool| cache.info(id, fresh).name;
        let konsole = name(&mut cache, "kde-org.kde.konsole", &mut fresh);
        assert_eq!(konsole.as_deref(), Some("Konsole"));
        assert_eq!(name(&mut cache, "konsole", &mut fresh).as_deref(), Some("Konsole"));
        assert_eq!(name(&mut cache, "gimp", &mut fresh), None);
        // An app installed after the first look is found when a new, unknown ID makes
        // pop_OUT read the folders again. An ID already looked for doesn't trigger a re-read.
        let gimp = system.join("applications/gimp.desktop");
        fs::write(gimp, "[Desktop Entry]\nName=GIMP\n").unwrap();
        let mut later = false;
        assert_eq!(name(&mut cache, "GIMP", &mut later), None);
        assert!(!later);
        assert_eq!(name(&mut cache, "inkscape", &mut later), None);
        assert!(later);
        assert_eq!(name(&mut cache, "gimp", &mut later).as_deref(), Some("GIMP"));
        fs::remove_dir_all(root).unwrap();
    }
}
