//! The name the rules know an app by. On Windows that is its program ("winword.exe"). A Mac app has
//! an identifier instead ("com.microsoft.Word"), which is the same in every language and version, so
//! it is looked up here. Only what the rules know under another name than its own is listed: Slack
//! is already `slack.exe` by its name.

pub const FINDER: &str = "explorer.exe";
const SAFARI: &str = "safari.exe";
const TERMINAL: &str = "system-terminal.exe";
const SCREEN_SAVER: &str = "lockapp.exe";
/// The window that asks for the password.
const PASSWORD: &str = "logonui.exe";
const SEARCH: &str = "searchhost.exe";
/// The Dock, the menu bar, the Notification Centre.
const PANELS: &str = "shellexperiencehost.exe";
const LAUNCHPAD: &str = "startmenuexperiencehost.exe";
const SETTINGS: &str = "systemsettings.exe";
const SCREENSHOT: &str = "snippingtool.exe";
const TASKS: &str = "taskmgr.exe";

/// Parts of macOS itself. The rules take them for neither work nor a detour, and nobody blocks them.
const SYSTEM: &[&str] = &[
    FINDER,
    SCREEN_SAVER,
    PASSWORD,
    SEARCH,
    PANELS,
    LAUNCHPAD,
    SETTINGS,
    SCREENSHOT,
    TASKS,
];

/// By identifier, in small letters (macOS does not mind capitals in them).
const BY_ID: &[(&str, &str)] = &[
    // Browsers, and the versions of them for testing.
    ("com.google.chrome", "chrome.exe"),
    ("com.google.chrome.beta", "chrome.exe"),
    ("com.google.chrome.canary", "chrome.exe"),
    ("com.google.chrome.dev", "chrome.exe"),
    ("com.microsoft.edgemac", "msedge.exe"),
    ("com.microsoft.edgemac.beta", "msedge.exe"),
    ("com.microsoft.edgemac.canary", "msedge.exe"),
    ("com.microsoft.edgemac.dev", "msedge.exe"),
    ("org.mozilla.firefox", "firefox.exe"),
    ("org.mozilla.firefoxdeveloperedition", "firefox.exe"),
    ("org.mozilla.nightly", "firefox.exe"),
    ("com.brave.browser", "brave.exe"),
    ("com.brave.browser.beta", "brave.exe"),
    ("com.brave.browser.nightly", "brave.exe"),
    ("com.operasoftware.opera", "opera.exe"),
    ("com.operasoftware.operagx", "opera_gx.exe"),
    ("com.vivaldi.vivaldi", "vivaldi.exe"),
    ("company.thebrowser.browser", "arc.exe"),
    ("app.zen-browser.zen", "zen.exe"),
    ("net.waterfox.waterfox", "waterfox.exe"),
    ("one.ablaze.floorp", "floorp.exe"),
    ("org.mozilla.floorp", "floorp.exe"),
    ("io.gitlab.librewolf-community", "librewolf.exe"),
    ("org.mozilla.librewolf", "librewolf.exe"),
    ("org.chromium.chromium", "chromium.exe"),
    ("com.apple.safari", SAFARI),
    ("com.apple.safaritechnologypreview", SAFARI),
    // Office.
    ("com.microsoft.word", "winword.exe"),
    ("com.microsoft.excel", "excel.exe"),
    ("com.microsoft.powerpoint", "powerpnt.exe"),
    ("com.microsoft.onenote.mac", "onenote.exe"),
    ("com.microsoft.outlook", "outlook.exe"),
    ("com.microsoft.teams", "ms-teams.exe"),
    ("com.microsoft.teams2", "ms-teams.exe"),
    ("com.adobe.acrobat.pro", "acrobat.exe"),
    ("com.adobe.reader", "acrord32.exe"),
    ("com.adobe.photoshop", "photoshop.exe"),
    // Code.
    ("com.microsoft.vscode", "code.exe"),
    ("com.microsoft.vscodeinsiders", "code - insiders.exe"),
    ("com.jetbrains.intellij", "idea64.exe"),
    ("com.jetbrains.intellij.ce", "idea64.exe"),
    ("com.jetbrains.pycharm", "pycharm64.exe"),
    ("com.jetbrains.pycharm.ce", "pycharm64.exe"),
    ("com.jetbrains.webstorm", "webstorm64.exe"),
    ("com.jetbrains.clion", "clion64.exe"),
    ("com.jetbrains.rider", "rider64.exe"),
    ("com.google.android.studio", "studio64.exe"),
    ("com.sublimetext.3", "sublime_text.exe"),
    ("com.sublimetext.4", "sublime_text.exe"),
    ("dev.zed.zed", "zed.exe"),
    ("dev.zed.zed-preview", "zed.exe"),
    // Every terminal is one for the rules.
    ("com.apple.terminal", TERMINAL),
    ("com.github.wez.wezterm", TERMINAL),
    ("com.googlecode.iterm2", TERMINAL),
    ("com.mitchellh.ghostty", TERMINAL),
    ("com.raphaelamorim.rio", TERMINAL),
    ("co.zeit.hyper", TERMINAL),
    ("dev.commandline.waveterm", TERMINAL),
    ("dev.warp.warp-stable", TERMINAL),
    ("io.alacritty", TERMINAL),
    ("net.kovidgoyal.kitty", TERMINAL),
    ("org.alacritty", TERMINAL),
    ("org.tabby", TERMINAL),
    // Talking and playing.
    ("com.hnc.discord", "discord.exe"),
    ("com.hnc.discordcanary", "discord.exe"),
    ("com.hnc.discordptb", "discord.exe"),
    ("com.tdesktop.telegram", "telegram.exe"),
    ("org.telegram.desktop", "telegram.exe"),
    ("ru.keepcoder.telegram", "telegram.exe"),
    ("net.whatsapp.whatsapp", "whatsapp.exe"),
    ("us.zoom.xos", "zoom.exe"),
    ("com.epicgames.epicgameslauncher", "epicgameslauncher.exe"),
    ("com.mojang.minecraftlauncher", "minecraft.exe"),
    ("com.roblox.robloxplayer", "robloxplayerbeta.exe"),
    ("com.valvesoftware.steam", "steam.exe"),
    ("com.valvesoftware.steam.helper", "steamwebhelper.exe"),
    // macOS itself.
    ("com.apple.finder", FINDER),
    ("com.apple.screensaver.engine", SCREEN_SAVER),
    ("com.apple.coreservices.uiagent", PASSWORD),
    ("com.apple.localauthentication.uiagent", PASSWORD),
    ("com.apple.loginwindow", PASSWORD),
    ("com.apple.securityagent", PASSWORD),
    ("com.apple.spotlight", SEARCH),
    ("com.apple.controlcenter", PANELS),
    ("com.apple.dock", PANELS),
    ("com.apple.notificationcenterui", PANELS),
    ("com.apple.systemuiserver", PANELS),
    ("com.apple.usernotificationcenter", PANELS),
    ("com.apple.launchpad.launcher", LAUNCHPAD),
    ("com.apple.systempreferences", SETTINGS),
    ("com.apple.screencaptureui", SCREENSHOT),
    ("com.apple.screenshot.launcher", SCREENSHOT),
    ("com.apple.activitymonitor", TASKS),
];

/// By name, for a copy with another identifier (a beta, one built by somebody else).
const BY_NAME: &[(&str, &str)] = &[
    ("android studio", "studio64.exe"),
    ("brave browser", "brave.exe"),
    ("clion", "clion64.exe"),
    ("epic games launcher", "epicgameslauncher.exe"),
    ("firefox developer edition", "firefox.exe"),
    ("firefox nightly", "firefox.exe"),
    ("google chrome", "chrome.exe"),
    ("intellij idea", "idea64.exe"),
    ("intellij idea ce", "idea64.exe"),
    ("microsoft edge", "msedge.exe"),
    ("microsoft excel", "excel.exe"),
    ("microsoft onenote", "onenote.exe"),
    ("microsoft outlook", "outlook.exe"),
    ("microsoft powerpoint", "powerpnt.exe"),
    ("microsoft teams", "ms-teams.exe"),
    ("microsoft word", "winword.exe"),
    ("opera gx", "opera_gx.exe"),
    ("pycharm", "pycharm64.exe"),
    ("pycharm ce", "pycharm64.exe"),
    ("rider", "rider64.exe"),
    ("sublime text", "sublime_text.exe"),
    ("visual studio code", "code.exe"),
    ("visual studio code - insiders", "code - insiders.exe"),
    ("webstorm", "webstorm64.exe"),
    ("zen browser", "zen.exe"),
    ("zoom.us", "zoom.exe"),
];

/// Adobe puts the year in the name: "Adobe Photoshop 2026".
const BY_START: &[(&str, &str)] = &[
    ("adobe acrobat reader", "acrord32.exe"),
    ("adobe acrobat", "acrobat.exe"),
    ("adobe photoshop", "photoshop.exe"),
];

/// `id`: its identifier. `names`: what it calls itself, best first; the first with a letter counts.
/// Empty if nothing is known of it.
pub fn rule_name(id: Option<&str>, names: &[Option<String>]) -> String {
    if let Some(known) = id.and_then(|id| find(BY_ID, &id.to_lowercase())) {
        return known.to_string();
    }
    let Some(name) = names
        .iter()
        .flatten()
        .map(|name| plain(name))
        .find(|name| !name.is_empty())
    else {
        return String::new();
    };
    let known = find(BY_NAME, &name).or_else(|| {
        BY_START
            .iter()
            .find(|(start, _)| name.starts_with(start))
            .map(|(_, app)| *app)
    });
    match known {
        Some(app) => app.to_string(),
        // A Windows program running in Wine already has it.
        None if name.ends_with(".exe") => name,
        None => format!("{name}.exe"),
    }
}

/// Whether hiding or closing it is out of the question: it is macOS, or nothing at all.
pub fn is_system(name: &str) -> bool {
    name.is_empty() || SYSTEM.contains(&name)
}

/// The apps the user can choose from: each once, in order, without what is not an app of theirs.
pub fn to_choose_from(mut names: Vec<String>) -> Vec<String> {
    names.retain(|name| !is_system(name));
    names.sort();
    names.dedup();
    names
}

fn find(table: &[(&str, &'static str)], key: &str) -> Option<&'static str> {
    table
        .iter()
        .find(|(from, _)| *from == key)
        .map(|(_, app)| *app)
}

/// In small letters, without ".app" and without the invisible marks some names carry (WhatsApp's
/// starts with one that says "left to right"). A slash would look like a folder to the rules.
fn plain(name: &str) -> String {
    let seen: String = name
        .chars()
        .filter(|c| !is_invisible(*c))
        .map(|c| if matches!(c, '/' | '\\') { ' ' } else { c })
        .collect();
    let lower = seen.trim().to_lowercase();
    lower
        .strip_suffix(".app")
        .unwrap_or(&lower)
        .trim_end()
        .to_string()
}

fn is_invisible(c: char) -> bool {
    c.is_control()
        || matches!(c, '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}')
}

#[cfg(test)]
mod tests {
    use super::*;

    fn named(name: &str) -> String {
        rule_name(None, &[Some(name.to_string())])
    }

    #[test]
    fn an_identifier_says_which_app_it_is_in_any_language() {
        let word = [Some("Microsoft Word".to_string())];
        assert_eq!(rule_name(Some("com.microsoft.Word"), &word), "winword.exe");
        let settings = [Some("Ajustes del Sistema".to_string())];
        assert_eq!(
            rule_name(Some("com.apple.systempreferences"), &settings),
            "systemsettings.exe"
        );
        assert_eq!(
            rule_name(Some("com.google.Chrome.canary"), &[]),
            "chrome.exe"
        );
        assert_eq!(rule_name(Some("us.zoom.xos"), &[]), "zoom.exe");
    }

    #[test]
    fn every_terminal_is_the_same_one() {
        for id in [
            "com.apple.Terminal",
            "com.googlecode.iterm2",
            "net.kovidgoyal.kitty",
            "com.mitchellh.ghostty",
            "dev.warp.Warp-Stable",
        ] {
            assert_eq!(rule_name(Some(id), &[]), "system-terminal.exe", "{id}");
        }
    }

    #[test]
    fn a_copy_with_another_identifier_is_known_by_its_name() {
        let code = [Some("Visual Studio Code".to_string())];
        assert_eq!(rule_name(Some("org.somebody.code"), &code), "code.exe");
        assert_eq!(named("Adobe Photoshop 2026"), "photoshop.exe");
        assert_eq!(named("Adobe Acrobat Reader"), "acrord32.exe");
        assert_eq!(named("Adobe Acrobat"), "acrobat.exe");
    }

    #[test]
    fn an_app_the_rules_do_not_know_is_its_own_name() {
        assert_eq!(named("Vista Previa"), "vista previa.exe");
        assert_eq!(named("备忘录"), "备忘录.exe");
        assert_eq!(named("ÉDITEUR"), "éditeur.exe");
        // A page saved from Chrome as an app has an identifier of its own.
        let page = [Some("YouTube".to_string())];
        assert_eq!(
            rule_name(Some("com.google.Chrome.app.abcdef"), &page),
            "youtube.exe"
        );
    }

    // What is blocked may be closed, but never a browser: it would take every page with it.
    #[test]
    fn a_browser_here_is_one_for_the_rules() {
        let is_browser = |id| popout_core::matching::is_browser_process(&rule_name(Some(id), &[]));
        for id in [
            "com.apple.Safari",
            "com.apple.SafariTechnologyPreview",
            "com.google.Chrome",
            "com.microsoft.edgemac.Beta",
            "org.mozilla.firefoxdeveloperedition",
            "com.brave.Browser",
            "com.operasoftware.Opera",
            "com.operasoftware.OperaGX",
            "com.vivaldi.Vivaldi",
            "company.thebrowser.Browser",
            "app.zen-browser.zen",
            "net.waterfox.waterfox",
            "one.ablaze.floorp",
            "io.gitlab.librewolf-community",
            "org.chromium.Chromium",
        ] {
            assert!(is_browser(id), "{id}");
        }
        assert!(!is_browser("com.microsoft.VSCode"));
    }

    #[test]
    fn invisible_marks_folders_and_endings_are_left_out() {
        assert_eq!(named("\u{200e}WhatsApp"), "whatsapp.exe");
        assert_eq!(named("  Notes.app "), "notes.exe");
        assert_eq!(named("TCP/IP Tool"), "tcp ip tool.exe");
        assert_eq!(named("Game.exe"), "game.exe");
    }

    #[test]
    fn the_first_name_with_a_letter_counts_and_none_is_empty() {
        let names = [None, Some("\u{200e} ".to_string()), Some("Tool.app".into())];
        assert_eq!(rule_name(None, &names), "tool.exe");
        assert_eq!(rule_name(None, &[]), "");
        assert_eq!(rule_name(Some("com.unknown"), &[None]), "");
    }

    #[test]
    fn macos_itself_is_never_put_away_nor_offered() {
        assert!(is_system(""));
        assert!(is_system("explorer.exe"));
        assert!(is_system(&rule_name(Some("com.apple.loginwindow"), &[])));
        assert!(!is_system("safari.exe"));
        assert!(!is_system("system-terminal.exe"));
        let open = [
            "steam.exe",
            "explorer.exe",
            "chrome.exe",
            "",
            "steam.exe",
            "taskmgr.exe",
        ];
        assert_eq!(
            to_choose_from(open.map(String::from).to_vec()),
            ["chrome.exe", "steam.exe"]
        );
    }

    #[test]
    fn the_tables_are_written_the_way_they_are_searched() {
        for (key, app) in BY_ID.iter().chain(BY_NAME).chain(BY_START) {
            assert_eq!(*key, key.to_lowercase(), "{key}");
            assert_eq!(*app, app.to_lowercase(), "{app}");
            assert!(app.ends_with(".exe"), "{app}");
        }
        let mut ids: Vec<_> = BY_ID.iter().map(|(id, _)| id).collect();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), BY_ID.len(), "an identifier is there twice");
    }
}
