//! From the name Linux gives an app to the one the rules know it by.
//!
//! On X11 a window says its "class" (`Google-chrome`), on Wayland its "app id"
//! (`org.mozilla.firefox`), and the same app can have a third one inside Flatpak or Snap. The rules,
//! shared by all systems, know apps by their program on Windows (`chrome.exe`). Nothing is looked up
//! on the disk, so the same name always gives the same answer, also for the lists of version 0.3.

/// The names pop_OUT's own windows have had.
const OWN: [&str; 5] = [
    "pop-out-desktop",
    "pop-out-windows",
    "io.github.adnanbkz.popout",
    "pop_out",
    "popout",
];

/// What the rules call pop_OUT.
pub const OWN_NAME: &str = "pop_out.exe";

/// File managers, the desktop itself and its panels: neither work nor a detour, as on Windows.
const SHELL: &str = "explorer";
/// All of them are one app for the rules, so that the profile for code allows any.
const TERMINAL: &str = "system-terminal";
/// The rules know this one too: the clock stops.
const LOCK: &str = "lockapp";
/// A Steam game says only its number. It is not Steam itself: blocking the shop must not close it.
const STEAM_GAME: &str = "steam game";

/// The ones of the rules (`crates/popout-core/src/sites.rs`): a test keeps them the same.
const BROWSERS: [&str; 13] = [
    "chrome",
    "msedge",
    "firefox",
    "brave",
    "opera",
    "opera_gx",
    "vivaldi",
    "arc",
    "zen",
    "waterfox",
    "floorp",
    "librewolf",
    "chromium",
];

/// Names that are not simply the program's name on Windows, in small letters. Whole ones first:
/// `org.telegram.desktop` ends in a word that says nothing.
const KNOWN: &[(&str, &[&str])] = &[
    // Browsers.
    (
        "chrome",
        &["google-chrome", "com.google.chrome", "google chrome"],
    ),
    (
        "msedge",
        &["microsoft-edge", "com.microsoft.edge", "microsoft edge"],
    ),
    ("brave", &["brave-browser", "com.brave.browser"]),
    ("chromium", &["chromium-browser", "ungoogled-chromium"]),
    (
        "firefox",
        &[
            "navigator",
            "firefox-esr",
            "firefoxdeveloperedition",
            "firefox-developer-edition",
            "firefox-aurora",
        ],
    ),
    (
        "zen",
        &[
            "zen-browser",
            "zen-alpha",
            "zen-twilight",
            "app.zen_browser.zen",
        ],
    ),
    (
        "librewolf",
        &["librewolf-community", "io.gitlab.librewolf-community"],
    ),
    ("opera", &["com.opera.opera"]),
    // Work.
    (
        "code",
        &[
            "code-oss",
            "code-url-handler",
            "vscodium",
            "codium",
            "visual studio code",
            "com.visualstudio.code",
            "com.visualstudio.code-oss",
        ],
    ),
    (
        "code - insiders",
        &[
            "code-insiders",
            "code-insiders-url-handler",
            "com.visualstudio.code.insiders",
        ],
    ),
    ("cursor", &["cursor-url-handler", "co.anysphere.cursor"]),
    (
        "zed",
        &["dev.zed.zed", "dev.zed.zed-preview", "dev.zed.zed-nightly"],
    ),
    (
        "sublime_text",
        &["sublime-text", "subl", "com.sublimetext.three"],
    ),
    (
        "idea64",
        &[
            "jetbrains-idea",
            "jetbrains-idea-ce",
            "intellij-idea-community",
            "intellij-idea-ultimate",
            "com.jetbrains.intellij-idea-community",
            "com.jetbrains.intellij-idea-ultimate",
        ],
    ),
    (
        "pycharm64",
        &[
            "jetbrains-pycharm",
            "jetbrains-pycharm-ce",
            "pycharm-community",
            "pycharm-professional",
            "com.jetbrains.pycharm-community",
            "com.jetbrains.pycharm-professional",
        ],
    ),
    ("webstorm64", &["jetbrains-webstorm", "webstorm"]),
    ("clion64", &["jetbrains-clion", "clion"]),
    ("rider64", &["jetbrains-rider", "rider"]),
    (
        "androidstudio64",
        &[
            "jetbrains-studio",
            "android-studio",
            "com.google.androidstudio",
        ],
    ),
    (
        "ms-teams",
        &[
            "teams-for-linux",
            "microsoft teams",
            "microsoft teams - preview",
            "com.github.ismaelmartinez.teams_for_linux",
        ],
    ),
    (
        "notion",
        &[
            "notion-app",
            "notion-app-enhanced",
            "notion-snap",
            "notion-snap-reborn",
        ],
    ),
    ("figma", &["figma-linux"]),
    ("zoom", &["zoom workplace"]),
    ("anki", &["net.ankiweb.anki"]),
    (
        "telegram",
        &[
            "org.telegram.desktop",
            "telegram-desktop",
            "telegramdesktop",
        ],
    ),
    (
        "whatsapp",
        &[
            "zapzap",
            "com.rtosta.zapzap",
            "whatsapp-for-linux",
            "whatsapp-desktop",
            "whatsapp-linux-app",
            "com.github.eneshecan.whatsappforlinux",
        ],
    ),
    (
        "discord",
        &["discordcanary", "discordptb", "com.discordapp.discord"],
    ),
    (
        "epicgameslauncher",
        &["heroic", "com.heroicgameslauncher.hgl"],
    ),
    ("minecraft", &["minecraft-launcher", "com.mojang.minecraft"]),
    // Clear names for what the window shows, where the last word alone says little.
    (
        "text editor",
        &["org.gnome.texteditor", "gnome-text-editor"],
    ),
    (
        "libreoffice",
        &[
            "soffice",
            "soffice.bin",
            "libreoffice-startcenter",
            "org.libreoffice.libreoffice",
        ],
    ),
    ("libreoffice writer", &["libreoffice-writer"]),
    ("libreoffice calc", &["libreoffice-calc"]),
    ("libreoffice impress", &["libreoffice-impress"]),
    ("libreoffice draw", &["libreoffice-draw"]),
    // The rest of the desktop.
    (
        SHELL,
        &[
            "nautilus",
            "org.gnome.nautilus",
            "org.gnome.files",
            "dolphin",
            "org.kde.dolphin",
            "nemo",
            "nemo-desktop",
            "caja",
            "caja-desktop",
            "thunar",
            "xfce4-file-manager",
            "pcmanfm",
            "pcmanfm-qt",
            "io.elementary.files",
            "cosmic-files",
            "com.system76.cosmicfiles",
            "krusader",
            "doublecmd",
            "gnome-shell",
            "org.gnome.shell",
            "plasmashell",
            "org.kde.plasmashell",
            "krunner",
            "org.kde.krunner",
            "cinnamon",
            "mate-panel",
            "xfce4-panel",
            "xfdesktop",
            "xfce4-notifyd",
            "lxqt-panel",
            "budgie-panel",
            "io.elementary.wingpanel",
            "plank",
            "waybar",
            "polybar",
            "rofi",
            "wofi",
            "fuzzel",
            "ulauncher",
            "albert",
            "desktop_window",
        ],
    ),
    (
        TERMINAL,
        &[
            "gnome-terminal",
            "gnome-terminal-server",
            "org.gnome.terminal",
            "org.gnome.console",
            "kgx",
            "org.gnome.ptyxis",
            "ptyxis",
            "konsole",
            "org.kde.konsole",
            "yakuake",
            "org.kde.yakuake",
            "kitty",
            "alacritty",
            "foot",
            "footclient",
            "org.codeberg.dnkl.foot",
            "wezterm",
            "org.wezfurlong.wezterm",
            "wezterm-gui",
            "xterm",
            "uxterm",
            "urxvt",
            "rxvt",
            "st",
            "st-256color",
            "xfce4-terminal",
            "mate-terminal",
            "lxterminal",
            "qterminal",
            "deepin-terminal",
            "terminator",
            "tilix",
            "com.gexperts.tilix",
            "guake",
            "tilda",
            "terminology",
            "cool-retro-term",
            "io.elementary.terminal",
            "blackbox",
            "com.raggesilver.blackbox",
            "ghostty",
            "com.mitchellh.ghostty",
            "rio",
            "tabby",
            "hyper",
            "warp",
            "dev.warp.warp",
            "contour",
            "cosmic-term",
            "com.system76.cosmicterm",
            "ddterm",
            "com.github.amezin.ddterm",
            "gnome-terminal.wrapper",
            "x-terminal-emulator",
        ],
    ),
    (
        LOCK,
        &[
            "swaylock",
            "i3lock",
            "hyprlock",
            "gtklock",
            "waylock",
            "kscreenlocker_greet",
            "xscreensaver",
            "light-locker",
            "slock",
            "xsecurelock",
        ],
    ),
];

/// The words some names end in that say nothing of the app, or only which edition it is.
const TAILS: [&str; 11] = [
    "-stable",
    "-beta",
    "-dev",
    "-nightly",
    "-canary",
    "-unstable",
    "-preview",
    "-bin",
    "-desktop",
    "-client",
    "-browser",
];

/// A web page installed as an app says the browser and its number: it is the browser, which has the
/// rules for pages.
const WEB_APPS: [(&str, &str); 7] = [
    ("crx_", "chrome"),
    ("chrome-", "chrome"),
    ("msedge-", "msedge"),
    ("microsoft-edge-", "msedge"),
    ("brave-", "brave"),
    ("chromium-", "chromium"),
    ("vivaldi-", "vivaldi"),
];

/// One of pop_OUT's own windows, by its class or app id.
pub fn is_own(id: &str) -> bool {
    let id = id.trim().to_lowercase();
    OWN.contains(&id.as_str())
}

/// The name for the rules. Empty if `id` says nothing: a window without a name is not guessed.
pub fn rule_name(id: &str) -> String {
    // A strange program can put anything here, and it ends up in a list on screen.
    if id.len() > 256 || id.chars().any(char::is_control) {
        return String::new();
    }
    let id = id.trim().to_lowercase();
    // Some give the name of their file, ".desktop" included. For Telegram it is part of the name.
    let id = match id.strip_suffix(".desktop") {
        Some(short) if known(&id).is_none() => short,
        _ => &id,
    };
    if id.is_empty() {
        return String::new();
    }
    if OWN.contains(&id) {
        return OWN_NAME.into();
    }
    // Programs for Windows (Wine, Proton) already say the name the rules want.
    if id.ends_with(".exe") {
        return id.rsplit(['\\', '/']).next().unwrap_or(id).to_string();
    }
    format!("{}.exe", bare_name(id))
}

/// Programs whose windows are pages, by the name the rules have for them.
pub fn is_browser(name: &str) -> bool {
    BROWSERS
        .iter()
        .any(|browser| name.strip_suffix(".exe") == Some(browser))
}

/// The name of a program for [`rule_name`], from what Linux says in `/proc`: the file it runs from
/// or, if that is not ours to see, its short name (cut to 15 letters).
pub fn program_name(file: Option<&str>, short: Option<&str>) -> String {
    let file = file.map(|path| path.rsplit('/').next().unwrap_or(path));
    // It was updated while it was open.
    let file = file.map(|name| name.strip_suffix(" (deleted)").unwrap_or(name));
    let name = file.filter(|name| !name.is_empty()).or(short);
    name.unwrap_or_default().trim().to_string()
}

fn known(id: &str) -> Option<&'static str> {
    KNOWN
        .iter()
        .find(|(name, ids)| *name == id || ids.contains(&id))
        .map(|(name, _)| *name)
}

fn bare_name(id: &str) -> String {
    if let Some(name) = known(id) {
        return name.into();
    }
    // Snap: "firefox_firefox" is the package and the app in it.
    if let Some((package, app)) = id.split_once('_') {
        if package == app && !app.is_empty() {
            return bare_name(app);
        }
    }
    if let Some(number) = id.strip_prefix("steam_app_") {
        if number.parse::<u64>().is_ok() {
            return STEAM_GAME.into();
        }
    }
    let is_web_app = id.starts_with("crx_") || id.ends_with("-default") || id.contains("-profile_");
    if is_web_app {
        if let Some((_, browser)) = WEB_APPS.iter().find(|(start, _)| id.starts_with(start)) {
            return (*browser).into();
        }
    }
    // "gimp-2.10" is GIMP, this year.
    let name = without_version(id);
    // "org.kde.kate" is Kate. Two parts are not such a name ("soffice.bin").
    let parts: Vec<&str> = name.split('.').filter(|part| !part.is_empty()).collect();
    let name = match parts[..] {
        [_, _, .., last] if !matches!(last, "desktop" | "client" | "app" | "linux") => last,
        [_, .., app, _] => app,
        _ => name,
    };
    if let Some(name) = known(name) {
        return name.into();
    }
    TAILS
        .iter()
        .find_map(|tail| name.strip_suffix(tail))
        .filter(|short| !short.is_empty())
        .map_or(name, |short| known(short).unwrap_or(short))
        .into()
}

fn without_version(id: &str) -> &str {
    match id.rsplit_once('-') {
        Some((name, version))
            if !name.is_empty()
                && version.starts_with(|c: char| c.is_ascii_digit())
                && version.chars().all(|c| c.is_ascii_digit() || c == '.') =>
        {
            name
        }
        _ => id,
    }
}

/// Not an app the user opened: the desktop, its panels and file managers, and the lock screen.
pub fn is_shell(name: &str) -> bool {
    matches!(name, "" | "explorer.exe" | "lockapp.exe" | OWN_NAME)
}

/// The second of the two texts in WM_CLASS, which is the one that names the app; the first when a
/// careless program wrote only that. X11 has a third text at times: it is not for us.
pub fn parse_wm_class(value: &[u8]) -> String {
    let mut parts = value.split(|byte| *byte == 0);
    let instance = parts.next().unwrap_or_default();
    let class = parts
        .next()
        .filter(|class| !class.is_empty())
        .unwrap_or(instance);
    String::from_utf8_lossy(class).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn check(name: &str, ids: &[&str]) {
        for id in ids {
            assert_eq!(rule_name(id), name, "{id}");
        }
    }

    #[test]
    fn an_app_has_one_name_whoever_packed_it() {
        check(
            "firefox.exe",
            &[
                "firefox",
                "Navigator",
                "org.mozilla.firefox",
                "firefox-esr",
                "firefox_firefox",
                "firefox-nightly",
            ],
        );
        check(
            "chrome.exe",
            &[
                "Google-chrome",
                "google-chrome",
                "com.google.Chrome",
                "google-chrome-stable",
                "google-chrome-beta",
            ],
        );
        check(
            "msedge.exe",
            &["Microsoft-edge", "com.microsoft.Edge", "microsoft-edge-dev"],
        );
        check(
            "brave.exe",
            &[
                "Brave-browser",
                "com.brave.Browser",
                "brave-browser-nightly",
            ],
        );
        check(
            "chromium.exe",
            &[
                "Chromium",
                "org.chromium.Chromium",
                "chromium-browser",
                "chromium_chromium",
            ],
        );
        check(
            "librewolf.exe",
            &["LibreWolf", "io.gitlab.librewolf-community"],
        );
        check("zen.exe", &["zen", "zen-alpha", "app.zen_browser.zen"]);
        check(
            "code.exe",
            &[
                "Code",
                "code-oss",
                "VSCodium",
                "com.visualstudio.code",
                "com.vscodium.codium",
                "code_code",
            ],
        );
        check("code - insiders.exe", &["Code - Insiders", "code-insiders"]);
        check(
            "idea64.exe",
            &["jetbrains-idea-ce", "com.jetbrains.IntelliJ-IDEA-Community"],
        );
        check(
            "spotify.exe",
            &["Spotify", "com.spotify.Client", "spotify_spotify"],
        );
        check(
            "telegram.exe",
            &[
                "TelegramDesktop",
                "org.telegram.desktop",
                "telegram-desktop_telegram-desktop",
            ],
        );
        check(
            "discord.exe",
            &["discord", "com.discordapp.Discord", "discord-canary"],
        );
        check("steam.exe", &["Steam", "com.valvesoftware.Steam"]);
        check("obsidian.exe", &["obsidian", "md.obsidian.Obsidian"]);
        check("slack.exe", &["Slack", "com.slack.Slack"]);
        check("zoom.exe", &["zoom", "us.zoom.Zoom"]);
        check("blender.exe", &["Blender", "org.blender.Blender"]);
    }

    #[test]
    fn file_managers_and_panels_are_the_desktop_and_every_terminal_is_one_app() {
        check(
            "explorer.exe",
            &[
                "org.gnome.Nautilus",
                "dolphin",
                "org.kde.dolphin",
                "Thunar",
                "nemo",
                "plasmashell",
                "gnome-shell",
                "Rofi",
            ],
        );
        check(
            "system-terminal.exe",
            &[
                "gnome-terminal-server",
                "Gnome-terminal",
                "org.gnome.Ptyxis",
                "konsole",
                "kitty",
                "Alacritty",
                "foot",
                "XTerm",
                "org.wezfurlong.wezterm",
                "com.mitchellh.ghostty",
            ],
        );
        check("lockapp.exe", &["swaylock", "i3lock"]);
        for name in ["explorer.exe", "lockapp.exe", "pop_out.exe", ""] {
            assert!(is_shell(name), "{name}");
        }
        assert!(
            !is_shell("system-terminal.exe"),
            "a terminal is an app one works in"
        );
    }

    #[test]
    fn an_app_the_rules_do_not_know_keeps_its_short_name() {
        check("kate.exe", &["org.kde.kate", "kate"]);
        check("gimp.exe", &["Gimp-2.10", "org.gimp.GIMP", "gimp"]);
        check("inkscape.exe", &["org.inkscape.Inkscape", "Inkscape"]);
        check(
            "text editor.exe",
            &["org.gnome.TextEditor", "gnome-text-editor"],
        );
        check("libreoffice writer.exe", &["libreoffice-writer"]);
        check("github desktop.exe", &["GitHub Desktop"]);
        check("signal.exe", &["signal-desktop", "org.signal.Signal"]);
        check("photogimp.exe", &["io.github.somebody.photogimp.desktop"]);
        check("7z.exe", &["7z"]);
    }

    #[test]
    fn pages_installed_as_apps_are_their_browser_and_games_are_not_steam() {
        check(
            "chrome.exe",
            &[
                "crx_cinhimbnkkaeohfgghhklpknlkffjgod",
                "chrome-cinhimbnkkaeohfgghhklpknlkffjgod-Default",
                "chrome-youtube.com__-Profile_1",
            ],
        );
        check("msedge.exe", &["msedge-_abcdefgh-Default"]);
        check(
            "brave.exe",
            &["brave-agimnkijcaahngcdmfeangaknmldooml-Default"],
        );
        check("steam game.exe", &["steam_app_730"]);
        check("steam_app_default.exe", &["steam_app_default"]);
        // Wine and Proton say the program itself.
        check(
            "notepad++.exe",
            &[
                "Notepad++.exe",
                "C:\\Program Files\\Notepad++\\notepad++.exe",
            ],
        );
    }

    #[test]
    fn a_window_that_says_nothing_or_nonsense_has_no_name() {
        check("", &["", "  ", ".desktop", "bad\u{7}id", "two\nlines"]);
        assert_eq!(rule_name(&"a".repeat(300)), "");
        // Odd, but it never panics and never gives an empty name with ".exe".
        for id in [
            ".", "..", "...", "-1", "-", "_", "-desktop", "a.b.c.", "crx_", "é.ñ.ü",
        ] {
            assert_ne!(rule_name(id), ".exe", "{id}");
        }
    }

    #[test]
    fn pop_out_knows_its_own_windows() {
        for id in [
            "pop-out-desktop",
            "Pop-out-windows",
            "io.github.adnanbkz.popout",
            "pop_OUT",
        ] {
            assert!(is_own(id), "{id}");
            assert_eq!(rule_name(id), "pop_out.exe");
        }
        assert!(!is_own("popcorn"));
        assert!(!is_own(""));
    }

    #[test]
    fn wm_class_names_the_app_in_its_second_text() {
        assert_eq!(parse_wm_class(b"Navigator\0firefox\0"), "firefox");
        assert_eq!(parse_wm_class(b"only\0"), "only");
        assert_eq!(parse_wm_class(b"only\0\0"), "only");
        assert_eq!(parse_wm_class(b""), "");
        assert_eq!(parse_wm_class(b"no end"), "no end");
        assert_eq!(parse_wm_class(b"a\0\xff\xfe\0"), "\u{fffd}\u{fffd}");
    }

    #[test]
    fn a_window_that_says_nothing_goes_by_its_program() {
        let name = |file, short| rule_name(&program_name(file, short));
        assert_eq!(name(Some("/opt/doom/doom.x86_64"), None), "doom.x86_64.exe");
        assert_eq!(
            name(Some("/usr/bin/xterm (deleted)"), None),
            "system-terminal.exe"
        );
        assert_eq!(name(None, Some("quake\n")), "quake.exe");
        assert_eq!(name(Some("/"), Some("quake\n")), "quake.exe");
        assert_eq!(name(None, None), "");
    }

    #[test]
    fn the_browsers_are_the_ones_of_the_rules() {
        let names = BROWSERS.iter().chain(KNOWN.iter().map(|(name, _)| name));
        for name in names.map(|name| format!("{name}.exe")) {
            let theirs = popout_core::matching::is_browser_process(&name);
            assert_eq!(is_browser(&name), theirs, "{name}");
        }
        assert!(is_browser("firefox.exe") && !is_browser("firefox") && !is_browser("code.exe"));
    }

    #[test]
    fn no_name_is_written_twice() {
        let mut seen = std::collections::HashSet::new();
        for id in KNOWN.iter().flat_map(|(_, ids)| *ids) {
            assert!(seen.insert(id), "{id}");
            assert_eq!(*id, id.to_lowercase(), "looked for in small letters");
        }
    }
}
