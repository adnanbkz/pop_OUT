//! What pop_OUT knows by name: browsers, Windows' own windows, well-known apps and sites.

pub const BROWSERS: &[&str] = &[
    "chrome.exe",
    "msedge.exe",
    "firefox.exe",
    "brave.exe",
    "opera.exe",
    "opera_gx.exe",
    "vivaldi.exe",
    "arc.exe",
    "zen.exe",
    "waterfox.exe",
    "floorp.exe",
    "librewolf.exe",
    "chromium.exe",
    // The one of the Mac. It is not in `APPS`: its name is already the right one.
    "safari.exe",
];

/// Windows that are neither work nor a distraction.
pub const NEUTRAL_APPS: &[&str] = &[
    "searchhost.exe",
    "searchapp.exe",
    "shellexperiencehost.exe",
    "startmenuexperiencehost.exe",
    "lockapp.exe",
    "logonui.exe",
    "screenclippinghost.exe",
    "snippingtool.exe",
    "taskmgr.exe",
    "systemsettings.exe",
    "dwm.exe",
    "textinputhost.exe",
    "pop-out-windows.exe",
    "pop_out.exe",
];

/// The terminal, whichever it is, on systems that have dozens of them (Linux, macOS). No program of
/// Windows has this name. The profiles we make say Windows' one, and there it stands for this.
pub const SYSTEM_TERMINAL: &str = "system-terminal.exe";
pub const WINDOWS_TERMINAL: &str = "windowsterminal.exe";

/// Every known app: its .exe and the name people know it by.
pub const APPS: &[(&str, &str)] = &[
    (SYSTEM_TERMINAL, "Terminal"),
    ("code.exe", "VS Code"),
    ("code - insiders.exe", "VS Code Insiders"),
    ("cursor.exe", "Cursor"),
    ("devenv.exe", "Visual Studio"),
    (WINDOWS_TERMINAL, "Windows Terminal"),
    ("wt.exe", "Windows Terminal"),
    ("powershell.exe", "PowerShell"),
    ("pwsh.exe", "PowerShell"),
    ("cmd.exe", "Command Prompt"),
    ("winword.exe", "Word"),
    ("excel.exe", "Excel"),
    ("powerpnt.exe", "PowerPoint"),
    ("onenote.exe", "OneNote"),
    ("outlook.exe", "Outlook"),
    ("olk.exe", "Outlook"),
    ("ms-teams.exe", "Teams"),
    ("teams.exe", "Teams"),
    ("obsidian.exe", "Obsidian"),
    ("notion.exe", "Notion"),
    ("figma.exe", "Figma"),
    ("slack.exe", "Slack"),
    ("discord.exe", "Discord"),
    ("steam.exe", "Steam"),
    ("steamwebhelper.exe", "Steam"),
    ("epicgameslauncher.exe", "Epic Games"),
    ("spotify.exe", "Spotify"),
    ("whatsapp.exe", "WhatsApp"),
    ("telegram.exe", "Telegram"),
    ("idea64.exe", "IntelliJ IDEA"),
    ("pycharm64.exe", "PyCharm"),
    ("webstorm64.exe", "WebStorm"),
    ("clion64.exe", "CLion"),
    ("rider64.exe", "Rider"),
    ("androidstudio64.exe", "Android Studio"),
    ("studio64.exe", "Android Studio"),
    ("notepad.exe", "Notepad"),
    ("notepad++.exe", "Notepad++"),
    ("sublime_text.exe", "Sublime Text"),
    ("zed.exe", "Zed"),
    ("anki.exe", "Anki"),
    ("acrobat.exe", "Acrobat"),
    ("acrord32.exe", "Acrobat Reader"),
    ("sumatrapdf.exe", "SumatraPDF"),
    ("blender.exe", "Blender"),
    ("photoshop.exe", "Photoshop"),
    ("chrome.exe", "Chrome"),
    ("msedge.exe", "Edge"),
    ("firefox.exe", "Firefox"),
    ("brave.exe", "Brave"),
    ("opera.exe", "Opera"),
    ("opera_gx.exe", "Opera GX"),
    ("vivaldi.exe", "Vivaldi"),
    ("arc.exe", "Arc"),
    ("zen.exe", "Zen Browser"),
];

/// The name people know an app by ("VS Code" for code.exe).
pub fn app_name(process: &str) -> Option<&'static str> {
    APPS.iter()
        .find(|(exe, _)| *exe == process)
        .map(|(_, name)| *name)
}

/// A name as sites write it in a title, and its letters and digits alone ("stack overflow",
/// "stackoverflow"), worked out beforehand because every check compares them all.
pub struct Name {
    pub text: &'static str,
    pub letters: &'static str,
}

const fn name(text: &'static str) -> Name {
    Name {
        text,
        letters: text,
    }
}

const fn spaced(text: &'static str, letters: &'static str) -> Name {
    Name { text, letters }
}

/// A well-known site, recognized from how it names itself in tab titles.
pub struct Site {
    /// Its name in nudges and statistics.
    pub label: &'static str,
    pub names: &'static [Name],
    /// For entries like "youtube.com" and tabs whose title is only the address. With the first part
    /// of the path when several sites share the address ("docs.google.com/forms").
    pub domains: &'static [&'static str],
    /// Nobody names an Edge profile after one of these.
    pub is_distraction: bool,
}

impl Site {
    const fn new(
        label: &'static str,
        names: &'static [Name],
        domains: &'static [&'static str],
    ) -> Site {
        Site {
            label,
            names,
            domains,
            is_distraction: false,
        }
    }

    const fn distraction(
        label: &'static str,
        names: &'static [Name],
        domains: &'static [&'static str],
    ) -> Site {
        Site {
            label,
            names,
            domains,
            is_distraction: true,
        }
    }

    /// The end of the title names the site by itself: Reddit's "Post : r/rust".
    pub fn is_last_part(&self, part: &str) -> bool {
        self.label == "Reddit"
            && part.strip_prefix("r/").is_some_and(|sub| {
                !sub.is_empty()
                    && sub
                        .bytes()
                        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
            })
    }

    /// Text that names the site wherever it is in the title: the developer's own computer.
    pub fn is_anywhere(&self, title: &str) -> bool {
        self.label == "localhost"
            && (has_token(title, "localhost") || has_token(title, "127.0.0.1"))
    }
}

/// `\btoken\b`: not glued to another ASCII letter, digit or underscore.
fn has_token(text: &str, token: &str) -> bool {
    let glues = |c: Option<char>| c.is_some_and(|c| c.is_ascii_alphanumeric() || c == '_');
    text.match_indices(token).any(|(at, _)| {
        !glues(text[..at].chars().next_back()) && !glues(text[at + token.len()..].chars().next())
    })
}

pub static SITES: &[Site] = &[
    Site::distraction("YouTube", &[name("youtube")], &["youtube.com", "youtu.be"]),
    Site::distraction("Netflix", &[name("netflix")], &["netflix.com"]),
    Site::distraction("Twitch", &[name("twitch")], &["twitch.tv"]),
    Site::distraction("Reddit", &[name("reddit")], &["reddit.com", "redd.it"]),
    Site::distraction("Instagram", &[name("instagram")], &["instagram.com"]),
    Site::distraction("TikTok", &[name("tiktok")], &["tiktok.com"]),
    Site::distraction("Facebook", &[name("facebook")], &["facebook.com", "fb.com"]),
    // Not a distraction for profiles: X ends its titles with "/ X", and an initial is a fair profile name.
    Site::new(
        "X",
        &[name("x"), name("twitter")],
        &["x.com", "twitter.com"],
    ),
    Site::distraction(
        "Disney+",
        &[spaced("disney+", "disney")],
        &["disneyplus.com"],
    ),
    Site::distraction(
        "Prime Video",
        &[
            spaced("prime video", "primevideo"),
            spaced("amazon prime video", "amazonprimevideo"),
        ],
        &["primevideo.com"],
    ),
    Site::new("GitHub", &[name("github")], &["github.com"]),
    Site::new("GitLab", &[name("gitlab")], &["gitlab.com"]),
    Site::new(
        "Stack Overflow",
        &[spaced("stack overflow", "stackoverflow")],
        &["stackoverflow.com"],
    ),
    Site::new(
        "MDN",
        &[name("mdn"), spaced("mdn web docs", "mdnwebdocs")],
        &["developer.mozilla.org"],
    ),
    // Google's apps end their titles in the user's language ("Notes - Documentos de Google").
    Site::new(
        "Google Docs",
        &[
            spaced("google docs", "googledocs"),
            spaced("documentos de google", "documentosdegoogle"),
            spaced("google 文档", "google文档"),
            spaced("مستندات google", "مستنداتgoogle"),
        ],
        &["docs.google.com", "docs.google.com/document"],
    ),
    Site::new(
        "Google Sheets",
        &[
            spaced("google sheets", "googlesheets"),
            spaced("hojas de cálculo de google", "hojasdecálculodegoogle"),
            spaced("google 表格", "google表格"),
            spaced("جداول بيانات google", "جداولبياناتgoogle"),
        ],
        &["docs.google.com/spreadsheets"],
    ),
    Site::new(
        "Google Slides",
        &[
            spaced("google slides", "googleslides"),
            spaced("presentaciones de google", "presentacionesdegoogle"),
            spaced("google 幻灯片", "google幻灯片"),
            spaced("العروض التقديمية من google", "العروضالتقديميةمنgoogle"),
        ],
        &["docs.google.com/presentation"],
    ),
    Site::new(
        "Google Forms",
        &[
            spaced("google forms", "googleforms"),
            spaced("formularios de google", "formulariosdegoogle"),
            spaced("google 表单", "google表单"),
            spaced("نماذج google", "نماذجgoogle"),
        ],
        &["docs.google.com/forms"],
    ),
    Site::new(
        "Google Drive",
        &[spaced("google drive", "googledrive")],
        &["drive.google.com"],
    ),
    Site::new(
        "Google Meet",
        &[spaced("google meet", "googlemeet")],
        &["meet.google.com"],
    ),
    Site::new(
        "Google Calendar",
        &[spaced("google calendar", "googlecalendar")],
        &["calendar.google.com"],
    ),
    Site::new("Gmail", &[name("gmail")], &["mail.google.com"]),
    Site::new("Notion", &[name("notion")], &["notion.so", "notion.site"]),
    Site::new("Figma", &[name("figma")], &["figma.com"]),
    Site::new("Linear", &[name("linear")], &["linear.app"]),
    Site::new("Jira", &[name("jira")], &[]),
    Site::new("Canva", &[name("canva")], &["canva.com"]),
    Site::new("LinkedIn", &[name("linkedin")], &["linkedin.com"]),
    Site::new("Wikipedia", &[name("wikipedia")], &["wikipedia.org"]),
    Site::new(
        "Khan Academy",
        &[spaced("khan academy", "khanacademy")],
        &["khanacademy.org"],
    ),
    Site::new("Coursera", &[name("coursera")], &["coursera.org"]),
    Site::new("Duolingo", &[name("duolingo")], &["duolingo.com"]),
    Site::new("Claude", &[name("claude")], &["claude.ai"]),
    Site::new(
        "ChatGPT",
        &[name("chatgpt")],
        &["chatgpt.com", "chat.openai.com"],
    ),
    Site::new(
        "Gemini",
        &[name("gemini"), spaced("google gemini", "googlegemini")],
        &["gemini.google.com"],
    ),
    Site::new(
        "DeepL",
        &[
            name("deepl"),
            spaced("deepl translate", "deepltranslate"),
            spaced("deepl translator", "deepltranslator"),
        ],
        &["deepl.com"],
    ),
    Site::new("localhost", &[name("localhost")], &[]),
];

/// How search engines end a results page ("lofi - Google Search"), letters and digits only. Not
/// sites for the statistics, but a search can be for anything, so this is never an Edge profile.
pub const SEARCH_ENDINGS: &[&str] = &[
    "googlesearch",
    "buscarcongoogle",
    "recherchegoogle",
    "google搜索",
    "بحثgoogle",
    "bing",
    "search",
    "buscar",
    "recherche",
    "搜索",
    "بحث",
];

#[cfg(test)]
mod tests {
    use super::*;
    use crate::title::compact;

    #[test]
    fn the_prepared_names_are_right() {
        for site in SITES {
            for name in site.names {
                assert_eq!(compact(name.text), name.letters);
                assert_eq!(name.text.to_lowercase(), name.text);
            }
        }
        for ending in SEARCH_ENDINGS {
            assert_eq!(compact(ending), *ending);
        }
    }
}
