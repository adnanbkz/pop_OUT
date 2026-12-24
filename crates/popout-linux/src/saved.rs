//! What pop_OUT for Linux 0.3 saved, turned into what this version saves. Both keep their files in the
//! same folder, and one of them (`session.json`) even has the same name.
//!
//! Only the texts are changed here. Reading and writing the files, and deleting the old ones once the
//! new ones are safe, is done by `desktop/src-tauri/src/storage.rs`.
//!
//! These files can be damaged or edited by hand, so each value is taken only if 0.3 itself would
//! have taken it, and a bad one costs only itself.
use crate::names::{is_browser, is_own, rule_name};
use serde_json::{json, Map, Value};

const MINUTE: f64 = 60_000.0;
/// The longest session 0.3 allowed, and its most profiles.
const MAX_SESSION_MS: f64 = 180.0 * MINUTE;
const MAX_PRESETS: usize = 12;
/// How this version writes a pause without an end: the largest whole number of JavaScript.
const NO_END: u64 = (1 << 53) - 1;

/// The languages of pop_OUT. The names below are in this order.
const LANGUAGES: [&str; 5] = ["en", "zh", "es", "ar", "fr"];
const UNNAMED: [&str; 5] = ["Preset", "专注方案", "Perfil", "وضع التركيز", "Profil"];

struct Twin {
    id: &'static str,
    names: [&'static str; 5],
    emoji: &'static str,
    apps: &'static str,
    sites: &'static str,
}

/// The three profiles 0.3 came with, as this version has them. They belong to the rules
/// (`default_presets` in `crates/popout-core`), but the app carries those as WebAssembly and they are
/// not awake this early. A test below keeps both the same.
const TWINS: [Twin; 3] = [
    Twin {
        id: "work",
        names: ["Work", "工作", "Trabajo", "العمل", "Travail"],
        emoji: "💼",
        apps: "winword.exe|excel.exe|powerpnt.exe|outlook.exe|ms-teams.exe|slack.exe|notion.exe|figma.exe|acrobat.exe",
        sites: "gmail|calendar|google docs|google sheets|notion|slack|linear|figma|jira",
    },
    Twin {
        id: "study",
        names: ["Study", "学习", "Estudio", "الدراسة", "Études"],
        emoji: "📚",
        apps: "winword.exe|onenote.exe|obsidian.exe|notion.exe|anki.exe|acrobat.exe|acrord32.exe|sumatrapdf.exe",
        sites: "wikipedia|khan academy|coursera|google docs|classroom|claude|deepl|scholar|pdf|overleaf",
    },
    Twin {
        id: "project",
        names: ["Code", "编程", "Código", "البرمجة", "Code"],
        emoji: "🚀",
        apps: "code.exe|cursor.exe|devenv.exe|windowsterminal.exe|powershell.exe|idea64.exe|pycharm64.exe|webstorm64.exe|zed.exe|figma.exe|obsidian.exe",
        sites: "github|gitlab|stackoverflow|mdn|localhost|claude|chatgpt|rust",
    },
];
const BLOCKED: &str =
    "youtube|tiktok|instagram|reddit|netflix|twitch|discord.exe|steam.exe|epicgameslauncher.exe";

/// The files of 0.3, as they are; None for one that is not there. Their shapes are in
/// `settings.mjs`, `presets.mjs` and `stats.mjs` of its last release (`desktop/ui` at the tag v0.3.0).
#[derive(Clone, Copy, Debug, Default)]
pub struct OldFiles<'a> {
    pub settings: Option<&'a str>,
    /// It can also be a session of this version: that one has to be left alone.
    pub session: Option<&'a str>,
    pub today: Option<&'a str>,
}

/// The files of this version. Whatever is missing or strange in them is put right when they are
/// loaded (`desktop/src/shared/clean.ts`), so they only need what 0.3 knew.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct NewFiles {
    /// `state.json`: `PersistedState` in `desktop/src/shared/types.ts`.
    pub state: String,
    /// `session.json`: the `Session` of `popout-core`. None if there was none to go on with.
    pub session: Option<String>,
}

/// Brings over the language, the profiles with their apps, the times, the minutes of today and the
/// session in progress. None if there is nothing of 0.3 in these files, and then nothing is touched.
/// `now` is in ms since 1970; `system_language` (see [`language_of`]) names the profiles of who
/// never chose a language.
pub fn bring_over(old: &OldFiles, now: u64, system_language: &str) -> Option<NewFiles> {
    let session = old.session.map(read).filter(is_old_session);
    // These two names were only ever used by 0.3. A damaged one is still its file.
    if old.settings.is_none() && old.today.is_none() && session.is_none() {
        return None;
    }
    let settings = old.settings.map(read).unwrap_or_default();
    let place = |lang: &str| LANGUAGES.iter().position(|other| *other == lang);
    let chosen = settings["language"].as_str().and_then(place);
    let lang = chosen.or_else(|| place(system_language)).unwrap_or(0);
    let profiles = Profiles::of(&settings, lang);

    let mut new_settings = Map::new();
    let mut put = |name: &str, value: Value| new_settings.insert(name.into(), value);
    if let Some(chosen) = chosen {
        put("lang", json!(LANGUAGES[chosen]));
    }
    if profiles.touched {
        put("presets", profiles.list.iter().map(Preset::saved).collect());
    }
    if let Some(grace) = one_of(&settings["grace"], &[10, 30, 60]) {
        put("graceSeconds", json!(grace));
    }
    match one_of(&settings["repeat"], &[0, 120, 300]) {
        // "Remind me only once": the soft tone, which insists the least, with the longest wait.
        Some(0) => {
            put("tone", json!("soft"));
            put("nudgeRepeatSeconds", json!(600));
        }
        Some(repeat) => {
            put("nudgeRepeatSeconds", json!(repeat));
        }
        None => {}
    }
    if let Some(away) = one_of(&settings["away"], &[2, 5, 10, 15]) {
        put("idleMinutes", json!(away));
    }

    let mut state = Map::new();
    state.insert("version".into(), json!(1));
    // Said here because it is true: 0.3 never saved a window title.
    state.insert("historyFormat".into(), json!(2));
    state.insert("settings".into(), Value::Object(new_settings));
    state.insert("lastPresetId".into(), json!(profiles.last.id));
    if let Some(minutes) = settings["minutes"]
        .as_u64()
        .filter(|m| (1..=180).contains(m))
    {
        state.insert("lastGoalMin".into(), json!(minutes));
    }
    if let Some(day) = old.today.map(read).as_ref().and_then(day_of) {
        state.insert("history".into(), json!([day]));
    }

    Some(NewFiles {
        state: Value::Object(state).to_string(),
        session: session
            .and_then(|session| session_of(&session, &profiles.last, now))
            .map(|session| session.to_string()),
    })
}

/// The language of the system, from the variables that say it, the strongest first. Two letters,
/// or empty. `env` reads one.
pub fn language_of(env: impl Fn(&str) -> Option<String>) -> String {
    ["LANGUAGE", "LC_ALL", "LC_MESSAGES", "LANG"]
        .into_iter()
        .filter_map(env)
        .find(|value| !value.trim().is_empty())
        // LANGUAGE is a list ("fr_CA:fr:en"), the others say one ("es_ES.UTF-8").
        .and_then(|value| Some(value.split(':').next()?.get(..2)?.to_lowercase()))
        .unwrap_or_default()
}

/// A file that is not JSON says nothing.
fn read(text: &str) -> Value {
    serde_json::from_str(text).unwrap_or_default()
}

fn one_of(value: &Value, choices: &[u64]) -> Option<u64> {
    value.as_u64().filter(|value| choices.contains(value))
}

/// A time as 0.3 wrote it: it may have a fraction.
fn time(value: &Value) -> Option<f64> {
    value.as_f64().filter(|ms| ms.is_finite() && *ms >= 0.0)
}

/// The names of a list of apps for the rules, each once. pop_OUT itself was never a choice.
fn apps(lists: &[&Value]) -> Vec<String> {
    let mut names = Vec::new();
    for id in lists.iter().filter_map(|list| list.as_array()).flatten() {
        let Some(id) = id.as_str().filter(|id| !is_own(id)) else {
            continue;
        };
        let name = rule_name(id);
        if !name.is_empty() && !names.contains(&name) {
            names.push(name);
        }
    }
    names
}

/// A profile of this version.
#[derive(Clone)]
struct Preset {
    id: String,
    name: String,
    emoji: &'static str,
    apps: Vec<String>,
    sites: Vec<&'static str>,
    blocked: Vec<&'static str>,
    any_page: bool,
}

impl Preset {
    /// `Preset` in `desktop/src/shared/types.ts`.
    fn saved(&self) -> Value {
        json!({
            "id": self.id,
            "name": self.name,
            "emoji": self.emoji,
            "apps": self.apps,
            "browserKeywords": self.sites,
            "blockedKeywords": self.blocked,
            "blockedIps": [],
            "allowUnknownBrowsers": self.any_page,
        })
    }
}

struct Profiles {
    list: Vec<Preset>,
    /// The one used last.
    last: Preset,
    /// The user changed something in them. If not, they are the ones of this version.
    touched: bool,
}

impl Profiles {
    fn of(settings: &Value, lang: usize) -> Profiles {
        let mut list: Vec<Preset> = Vec::new();
        let mut touched = false;
        for old in settings["presets"].as_array().into_iter().flatten() {
            let Some(id) = old["id"].as_str().filter(|id| is_preset_id(id)) else {
                continue;
            };
            if list.len() == MAX_PRESETS || list.iter().any(|preset| preset.id == id) {
                continue;
            }
            let name = clean_name(old["name"].as_str().unwrap_or_default());
            // X11 and Wayland name the same app differently, so 0.3 kept a list for each. Here
            // both are one name.
            let apps = apps(&[&old["apps"]["x11"], &old["apps"]["wayland"]]);
            touched |= !name.is_empty() || !apps.is_empty();
            list.push(preset(id, &name, apps, lang));
        }
        if list.is_empty() {
            // Before 0.3 had profiles there was one list, which became "Work".
            let apps = apps(&[&settings["apps"]["x11"], &settings["apps"]["wayland"]]);
            touched = !apps.is_empty();
            list = ["work", "study", "project"]
                .map(|id| {
                    let apps = if id == "work" {
                        apps.clone()
                    } else {
                        Vec::new()
                    };
                    preset(id, "", apps, lang)
                })
                .into();
        }
        let wanted = settings["lastPresetId"].as_str();
        let last = list
            .iter()
            .find(|preset| Some(preset.id.as_str()) == wanted)
            .unwrap_or(&list[0])
            .clone();
        // One was deleted: that is a change too.
        touched |= list.len() != 3;
        Profiles {
            list,
            last,
            touched,
        }
    }
}

/// A profile of 0.3 as one of this version. The three it came with have a twin here, with its icon
/// and its lists of sites, which 0.3 did not have; the apps are the ones the user chose, if any.
/// `lang` is a place in [`LANGUAGES`].
fn preset(id: &str, name: &str, apps: Vec<String>, lang: usize) -> Preset {
    let twin = TWINS.iter().find(|twin| twin.id == id);
    let list = |entries: &'static str| entries.split('|').collect::<Vec<_>>();
    let name = match (name, twin) {
        ("", Some(twin)) => twin.names[lang],
        ("", None) => UNNAMED[lang],
        (name, _) => name,
    };
    Preset {
        id: id.into(),
        name: name.into(),
        emoji: twin.map_or("", |twin| twin.emoji),
        sites: twin.map(|twin| list(twin.sites)).unwrap_or_default(),
        blocked: twin.map(|_| list(BLOCKED)).unwrap_or_default(),
        // 0.3 could not see pages: a browser on the list was all of it work.
        any_page: apps.iter().any(|app| is_browser(app)),
        apps: match twin {
            Some(twin) if apps.is_empty() => {
                list(twin.apps).into_iter().map(String::from).collect()
            }
            _ => apps,
        },
    }
}

fn is_preset_id(id: &str) -> bool {
    (1..=40).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// One line of at most 40 letters, as 0.3 did.
fn clean_name(name: &str) -> String {
    let line = name.split(char::is_control).collect::<Vec<_>>().join(" ");
    let short: String = line.trim().chars().take(40).collect();
    short.trim().into()
}

/// The minutes of one day.
fn day_of(today: &Value) -> Option<Value> {
    let day = today["day"].as_str()?;
    let is_day = day.len() == 10
        && day.bytes().enumerate().all(|(at, byte)| match at {
            4 | 7 => byte == b'-',
            _ => byte.is_ascii_digit(),
        });
    let ms = time(&today["ms"]).filter(|ms| *ms > 0.0)?;
    is_day.then(|| {
        json!({
            "date": day,
            "focusedMs": ms.min(24.0 * 60.0 * MINUTE).round() as u64,
            "sessionsCompleted": 0,
            "nudges": 0,
            "distractions": {},
        })
    })
}

/// Both versions have a session.json. Only 0.3 wrote the time left.
fn is_old_session(session: &Value) -> bool {
    session["remainingMs"].is_number() && session["goalMin"].is_null()
}

/// The session in progress. 0.3 brought it back paused, because it had not seen the time pop_OUT
/// was closed; so does this one.
fn session_of(old: &Value, preset: &Preset, now: u64) -> Option<Value> {
    let task: String = old["task"].as_str()?.trim().chars().take(100).collect();
    let is_length = |ms: &f64| *ms > 0.0 && *ms <= MAX_SESSION_MS;
    let goal = time(&old["durationMs"]).filter(is_length)?;
    let left = time(&old["remainingMs"]).filter(is_length)?;
    if task.is_empty() || left > goal {
        return None;
    }
    let focused = (goal - left).round();
    // The apps it started with, if the profile has lost one since.
    let allowed: Vec<String> = apps(&[&old["allowed"]])
        .into_iter()
        .filter(|app| !preset.apps.contains(app))
        .collect();
    Some(json!({
        "presetId": preset.id,
        "presetSnapshot": preset.saved(),
        "task": task,
        "goalMin": goal / MINUTE,
        "focusedMs": focused as u64,
        "distractedMs": 0,
        "status": "paused",
        "pausedUntil": NO_END,
        "since": now,
        "lastTick": now,
        "startedAt": now.saturating_sub(focused as u64),
        // The quarters already behind are not celebrated again.
        "lastMilestone": (focused / goal * 4.0).floor().min(3.0) as u64,
        "tempAllowed": allowed,
        "distractions": {},
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use popout_core::engine::restore_session;
    use popout_core::js::MAX_SAFE_INTEGER;
    use popout_core::matching::{default_presets, evaluate_active_window, Verdict};
    use popout_core::raw::Raw;
    use popout_core::title::EdgeProfiles;
    use popout_core::types::{ActiveWindow, Lang, Preset, Sees, Session, Settings, Status};

    const NOW: u64 = 1_766_480_000_000;

    /// Files as 0.3.0 writes them, one line each.
    const SETTINGS: &str = r#"{"language":"es","minutes":45,"grace":10,"repeat":300,"away":10,"presets":[{"id":"work","name":"","apps":{"x11":["Google-chrome","Slack","Code"],"wayland":["com.slack.Slack","org.kde.kate"]}},{"id":"study","name":"Oposición","apps":{"x11":["Evince"],"wayland":[]}},{"id":"project","name":"","apps":{"x11":[],"wayland":[]}},{"id":"preset-1","name":"Música 🎹","apps":{"x11":["Ardour-8.4","firefox"],"wayland":[]}}],"lastPresetId":"preset-1"}"#;
    const SESSION: &str = r#"{"task":"Ensayar el tema","durationMs":2700000,"remainingMs":1500000.6,"allowed":["ardour-8.4","firefox","org.gnome.evince"],"drifts":3,"longestMs":812345.5}"#;
    const TODAY: &str = r#"{"day":"2026-12-22","ms":5400000}"#;

    fn convert(
        settings: Option<&str>,
        session: Option<&str>,
        today: Option<&str>,
    ) -> Option<(Value, Option<Value>)> {
        let old = OldFiles {
            settings,
            session,
            today,
        };
        bring_over(&old, NOW, "en").map(|new| (read(&new.state), new.session.as_deref().map(read)))
    }

    fn state_of(settings: &str) -> Value {
        convert(Some(settings), None, None)
            .expect("it is a file of 0.3")
            .0
    }

    fn presets(state: &Value) -> Vec<Preset> {
        let raw: Raw = serde_json::from_value(state["settings"].clone()).unwrap();
        Settings::from_raw(&raw).presets
    }

    fn window(app: &str, title: &str) -> ActiveWindow {
        ActiveWindow {
            process_name: app.into(),
            window_title: title.into(),
            is_self: false,
            idle_seconds: 0.0,
            sees: Sees::Titles,
        }
    }

    fn verdict(app: &str, title: &str, preset: &Preset, also: &[String]) -> Verdict {
        evaluate_active_window(
            &window(app, title),
            preset,
            also,
            &mut EdgeProfiles::default(),
        )
        .verdict
    }

    #[test]
    fn everything_0_3_knew_is_brought_over() {
        let (state, session) = convert(Some(SETTINGS), Some(SESSION), Some(TODAY)).unwrap();
        assert_eq!(state["version"], 1);
        let settings = &state["settings"];
        assert_eq!(settings["lang"], "es");
        assert_eq!(settings["graceSeconds"], 10);
        assert_eq!(settings["nudgeRepeatSeconds"], 300);
        assert_eq!(settings["idleMinutes"], 10);
        assert!(
            settings.get("tone").is_none(),
            "0.3 had no tone: the usual one"
        );
        assert_eq!(state["lastGoalMin"], 45);
        assert_eq!(state["lastPresetId"], "preset-1");
        assert_eq!(state["history"][0]["date"], "2026-12-22");
        assert_eq!(state["history"][0]["focusedMs"], 5_400_000);

        let list = presets(&state);
        let names: Vec<_> = list
            .iter()
            .map(|p| (p.id.as_str(), p.name.as_str()))
            .collect();
        assert_eq!(
            names,
            [
                ("work", "Trabajo"),
                ("study", "Oposición"),
                ("project", "Código"),
                ("preset-1", "Música 🎹")
            ]
        );
        assert_eq!(
            list[0].apps,
            ["chrome.exe", "slack.exe", "code.exe", "kate.exe"],
            "one list, each app once"
        );
        assert_eq!(list[1].apps, ["evince.exe"]);
        assert_eq!(
            list[2],
            default_presets(Lang::Es)[0],
            "never touched: the one of this version"
        );
        assert_eq!(list[3].apps, ["ardour.exe", "firefox.exe"]);
        assert!(!list[0].emoji.is_empty() && !list[0].blocked_keywords.is_empty());

        let session = session.unwrap();
        assert_eq!(session["task"], "Ensayar el tema");
        assert_eq!(session["presetId"], "preset-1");
        assert_eq!(
            session["tempAllowed"],
            json!(["evince.exe"]),
            "allowed until it ends, as it was"
        );
    }

    #[test]
    fn the_first_profiles_are_the_ones_of_the_rules() {
        for (at, lang) in LANGUAGES.iter().enumerate() {
            let theirs = default_presets(Lang::from_text(lang).unwrap());
            for twin in &TWINS {
                let ours = json!({ "presets": [preset(twin.id, "", Vec::new(), at).saved()] });
                let ours = Settings::from_raw(&serde_json::from_value(ours).unwrap()).presets;
                let theirs = theirs.iter().find(|preset| preset.id == twin.id);
                assert_eq!(ours.first(), theirs, "{lang}");
            }
        }
        assert_eq!(NO_END as f64, MAX_SAFE_INTEGER);
    }

    #[test]
    fn a_browser_that_was_work_still_is() {
        let list = presets(&state_of(SETTINGS));
        for preset in [&list[0], &list[3]] {
            assert_eq!(
                verdict(&preset.apps[0], "Una página cualquiera", preset, &[]),
                Verdict::Focus
            );
        }
        assert_eq!(
            verdict("firefox.exe", "YouTube", &list[3], &[]),
            Verdict::Focus,
            "their own profile: as before"
        );
        assert_eq!(
            verdict("firefox.exe", "Una página cualquiera", &list[1], &[]),
            Verdict::Distracted
        );
        assert_eq!(verdict("steam.exe", "", &list[3], &[]), Verdict::Distracted);
    }

    #[test]
    fn the_rules_take_the_session_and_go_on_paused() {
        let (_, session) = convert(Some(SETTINGS), Some(SESSION), None).unwrap();
        let raw: Raw = serde_json::from_value(session.unwrap()).unwrap();
        let restored = restore_session(&raw, NOW as f64 + 2_000.0, None);
        assert!(!restored.discard && restored.bank.is_none());
        let session: Session = restored.session.expect("it goes on");
        assert_eq!(session.status, Status::Paused);
        assert_eq!(session.paused_until, Some(MAX_SAFE_INTEGER));
        assert_eq!(session.goal_min, 45.0);
        assert_eq!(
            session.focused_ms, 1_199_999.0,
            "45 minutes less what was left"
        );
        assert_eq!(session.last_milestone, 1.0, "the first quarter is behind");
        let preset = session.preset_snapshot.unwrap();
        for app in ["ardour.exe", "firefox.exe", "evince.exe"] {
            assert_eq!(
                verdict(app, "algo", &preset, &session.temp_allowed),
                Verdict::Focus,
                "{app}"
            );
        }
    }

    #[test]
    fn a_folder_of_this_version_is_left_alone() {
        assert_eq!(convert(None, None, None), None);
        let new = r#"{"presetId":"work","task":"x","goalMin":25,"focusedMs":1000,"lastTick":1,"startedAt":1}"#;
        assert_eq!(convert(None, Some(new), None), None);
        for damaged in ["", "null", "{}", "[1]", "{\"task\":\"x\""] {
            assert_eq!(convert(None, Some(damaged), None), None, "{damaged}");
        }
        // 0.3 was opened again and left its settings: the session of this version stays.
        assert_eq!(convert(Some(SETTINGS), Some(new), None).unwrap().1, None);
    }

    #[test]
    fn one_file_alone_is_enough() {
        let (state, session) = convert(None, Some(SESSION), None).unwrap();
        assert_eq!(state["lastPresetId"], "work");
        assert!(state["settings"].get("presets").is_none());
        let session = session.unwrap();
        assert_eq!(session["presetId"], "work");
        assert_eq!(
            session["tempAllowed"],
            json!(["ardour.exe", "firefox.exe", "evince.exe"])
        );

        let (state, session) = convert(None, None, Some(TODAY)).unwrap();
        assert_eq!(state["history"].as_array().unwrap().len(), 1);
        assert_eq!(session, None);
    }

    #[test]
    fn who_never_touched_the_profiles_gets_the_ones_of_this_version() {
        let fresh = r#"{"language":null,"minutes":25,"grace":30,"repeat":120,"away":5,"presets":[{"id":"work","name":"","apps":{"x11":[],"wayland":[]}},{"id":"study","name":"","apps":{"x11":[],"wayland":[]}},{"id":"project","name":"","apps":{"x11":[],"wayland":[]}}],"lastPresetId":"study"}"#;
        let state = state_of(fresh);
        assert!(state["settings"].get("presets").is_none());
        assert!(
            state["settings"].get("lang").is_none(),
            "it goes on following the system"
        );
        assert_eq!(state["lastPresetId"], "study");
    }

    #[test]
    fn profiles_of_who_follows_the_system_are_named_in_its_language() {
        let old = OldFiles {
            settings: Some(
                r#"{"language":null,"presets":[{"id":"work","name":"","apps":{"x11":["Code"]}},{"id":"preset-9","name":" ","apps":{}}]}"#,
            ),
            ..OldFiles::default()
        };
        let name = |lang: &str| {
            let state = read(&bring_over(&old, NOW, lang).unwrap().state);
            presets(&state)
                .into_iter()
                .map(|p| p.name)
                .collect::<Vec<_>>()
        };
        assert_eq!(name("fr"), ["Travail", "Profil"]);
        assert_eq!(name("zh"), ["工作", "专注方案"]);
        assert_eq!(
            name("de"),
            ["Work", "Preset"],
            "a language pop_OUT does not have"
        );
    }

    #[test]
    fn the_single_list_of_older_versions_becomes_the_work_profile() {
        let state = state_of(
            r#"{"language":"en","minutes":30,"apps":{"x11":["Gimp-2.10"],"wayland":["foot"]}}"#,
        );
        let list = presets(&state);
        assert_eq!(list.len(), 3);
        assert_eq!(list[0].id, "work");
        assert_eq!(list[0].apps, ["gimp.exe", "system-terminal.exe"]);
        assert_eq!(state["lastGoalMin"], 30);
    }

    #[test]
    fn only_one_reminder_becomes_the_soft_tone() {
        let state = state_of(r#"{"repeat":0}"#);
        assert_eq!(state["settings"]["tone"], "soft");
        assert_eq!(state["settings"]["nudgeRepeatSeconds"], 600);
    }

    #[test]
    fn a_damaged_file_costs_only_itself() {
        for damaged in [
            "",
            "nul",
            "null",
            "[]",
            "7",
            "\"text\"",
            "{\"minutes\":45,",
            "\u{0}\u{0}\u{0}",
        ] {
            let (state, session) = convert(Some(damaged), Some(SESSION), Some(TODAY)).unwrap();
            assert_eq!(state["lastPresetId"], "work", "{damaged:?}");
            assert_eq!(state["history"][0]["focusedMs"], 5_400_000);
            assert!(session.is_some());
        }
        let (state, session) =
            convert(Some(SETTINGS), Some("{\"task\":"), Some("{\"day\"")).unwrap();
        assert_eq!(state["lastGoalMin"], 45);
        assert!(state.get("history").is_none());
        assert_eq!(session, None);
    }

    #[test]
    fn a_strange_value_costs_only_itself() {
        let state = state_of(
            r#"{"language":"xx","minutes":9000,"grace":"10","repeat":-1,"away":2.5,"lastPresetId":7,"presets":[
                null, 5, {"id":"../../etc"}, {"id":""}, {"id":"work","name":7,"apps":[]},
                {"id":"a","name":"one\ntwo","apps":{"x11":[1,null,"  ","Code","code","pop-out-desktop"],"wayland":"foot"}},
                {"id":"a","name":"twice"}]}"#,
        );
        for gone in ["lang", "graceSeconds", "nudgeRepeatSeconds", "idleMinutes"] {
            assert!(state["settings"].get(gone).is_none(), "{gone}");
        }
        assert!(state.get("lastGoalMin").is_none());
        let list = presets(&state);
        let seen: Vec<_> = list
            .iter()
            .map(|p| (p.id.as_str(), p.name.as_str()))
            .collect();
        assert_eq!(seen, [("work", "Work"), ("a", "one two")]);
        assert_eq!(list[1].apps, ["code.exe"]);
        assert_eq!(state["lastPresetId"], "work");

        let many: Vec<_> = (0..40)
            .map(|n| json!({"id": format!("p{n}"), "name": "é".repeat(90)}))
            .collect();
        let list = presets(&state_of(&json!({ "presets": many }).to_string()));
        assert_eq!(list.len(), MAX_PRESETS);
        assert_eq!(list[0].name.chars().count(), 40);
    }

    #[test]
    fn a_session_that_makes_no_sense_is_not_gone_on_with() {
        let with = |change: &dyn Fn(&mut Value)| {
            let mut session = read(SESSION);
            change(&mut session);
            convert(Some(SETTINGS), Some(&session.to_string()), None)
                .unwrap()
                .1
        };
        assert!(with(&|_| {}).is_some());
        for (name, bad) in [
            ("task", json!("   ")),
            ("task", json!(null)),
            ("durationMs", json!(0)),
            ("durationMs", json!("2700000")),
            ("durationMs", json!(1e12)),
            ("remainingMs", json!(-5)),
            ("remainingMs", json!(2_700_001)),
        ] {
            assert_eq!(with(&|s| s[name] = bad.clone()), None, "{name}: {bad}");
        }
        assert!(with(&|s| s["allowed"] = json!("Code")).is_some());
        let long = with(&|s| s["task"] = json!("ñ".repeat(300))).unwrap();
        assert_eq!(long["task"].as_str().unwrap().chars().count(), 100);
    }

    #[test]
    fn a_day_that_makes_no_sense_is_not_counted() {
        for bad in [
            r#"{"day":"2026-12-2","ms":5}"#,
            r#"{"day":"22/12/2026","ms":5}"#,
            r#"{"day":"2026-12-22"}"#,
            r#"{"day":"2026-12-22","ms":0}"#,
            r#"{"day":"2026-12-22","ms":-1}"#,
            r#"{"day":"2026-12-22","ms":"5"}"#,
            r#"{"ms":5}"#,
        ] {
            assert!(
                convert(None, None, Some(bad))
                    .unwrap()
                    .0
                    .get("history")
                    .is_none(),
                "{bad}"
            );
        }
        let long = convert(None, None, Some(r#"{"day":"2026-12-22","ms":1e15}"#))
            .unwrap()
            .0;
        assert_eq!(
            long["history"][0]["focusedMs"], 86_400_000,
            "a day has 24 hours"
        );
    }

    #[test]
    fn the_language_of_the_system_is_read_as_the_window_toolkit_does() {
        let lang = |vars: &[(&str, &str)]| {
            language_of(|name| {
                vars.iter()
                    .find(|(n, _)| *n == name)
                    .map(|(_, v)| v.to_string())
            })
        };
        assert_eq!(lang(&[("LANG", "es_ES.UTF-8")]), "es");
        assert_eq!(
            lang(&[
                ("LANG", "es_ES.UTF-8"),
                ("LC_ALL", ""),
                ("LC_MESSAGES", "fr_FR.UTF-8")
            ]),
            "fr"
        );
        assert_eq!(lang(&[("LANGUAGE", "ar:en"), ("LANG", "es_ES")]), "ar");
        assert_eq!(lang(&[("LANG", "C")]), "");
        assert_eq!(lang(&[("LANG", "€")]), "", "never cuts a letter in half");
        assert_eq!(lang(&[]), "");
    }
}
