//! The shapes every app shares, saved as the same JSON as `windows/src/shared/types.ts`: names in
//! camelCase, and optional fields left out when there is nothing in them.
use crate::counts::Counts;
use crate::js::{maybe_number, number, Number};
use crate::raw::Raw;
use serde::ser::{Serialize, SerializeTuple, Serializer};

/// Lists the texts a value is saved as, and reads them back.
macro_rules! saved_as {
    ($name:ident { $($variant:ident = $text:literal),+ $(,)? }) => {
        impl $name {
            pub fn as_str(self) -> &'static str {
                match self { $($name::$variant => $text),+ }
            }
            pub fn from_text(text: &str) -> Option<$name> {
                match text { $($text => Some($name::$variant),)+ _ => None }
            }
        }
        impl Serialize for $name {
            fn serialize<S: Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
                out.serialize_str(self.as_str())
            }
        }
    };
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Lang {
    #[default]
    En,
    Zh,
    Es,
    Ar,
    Fr,
}
saved_as!(Lang { En = "en", Zh = "zh", Es = "es", Ar = "ar", Fr = "fr" });

/// How blocked things are stopped: only a nudge, the window is minimized, or the network too.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BlockMode {
    Nudge,
    Shield,
    Strict,
}
saved_as!(BlockMode { Nudge = "nudge", Shield = "shield", Strict = "strict" });

/// How the pet reminds you: soft = twice at most, normal = from its place, firm = it comes to the
/// middle of the screen (the app does that part).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Tone {
    Soft,
    Normal,
    Firm,
}
saved_as!(Tone { Soft = "soft", Normal = "normal", Firm = "firm" });

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status {
    /// On an allowed app or tab: the timer runs.
    Focus,
    /// On something else: the timer stops and the pet comes after the grace period.
    Distracted,
    /// Taskbar, Start menu, pop_OUT itself, an empty tab.
    Neutral,
    /// Nobody has touched the PC for a while.
    Idle,
    Paused,
}
saved_as!(Status { Focus = "focus", Distracted = "distracted", Neutral = "neutral", Idle = "idle", Paused = "paused" });

#[derive(Clone, Debug, PartialEq, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preset {
    pub id: String,
    pub name: String,
    pub emoji: String,
    /// Allowed apps ("code.exe").
    pub apps: Vec<String>,
    /// Allowed sites or words in a tab title ("github").
    pub browser_keywords: Vec<String>,
    /// Apps and sites that always count as a distraction.
    pub blocked_keywords: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub blocked_ips: Option<Vec<String>>,
    /// Tabs on no list count as focus.
    pub allow_unknown_browsers: bool,
    /// Apps on no list count as focus.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub allow_unknown_apps: Option<bool>,
}

impl Preset {
    pub fn from_raw(raw: &Raw) -> Option<Preset> {
        let ips = raw.get("blockedIps");
        raw.is_object().then(|| Preset {
            id: raw.get("id").text_or(""),
            name: raw.get("name").text_or(""),
            emoji: raw.get("emoji").text_or(""),
            apps: raw.get("apps").texts(),
            browser_keywords: raw.get("browserKeywords").texts(),
            blocked_keywords: raw.get("blockedKeywords").texts(),
            blocked_ips: ips.list().map(|_| ips.texts()),
            allow_unknown_browsers: raw.get("allowUnknownBrowsers").is_truthy(),
            allow_unknown_apps: raw.get("allowUnknownApps").bool(),
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize)]
pub struct PetPosition {
    #[serde(serialize_with = "number")]
    pub x: f64,
    #[serde(serialize_with = "number")]
    pub y: f64,
}

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub lang: Lang,
    pub theme: String,
    pub pet_id: String,
    pub presets: Vec<Preset>,
    /// Seconds on a distraction before the pet comes.
    #[serde(serialize_with = "number")]
    pub grace_seconds: f64,
    #[serde(serialize_with = "number")]
    pub nudge_repeat_seconds: f64,
    /// Minutes without keyboard or mouse that count as "nobody there".
    #[serde(serialize_with = "number")]
    pub idle_minutes: f64,
    pub overlay_corner: String,
    pub desktop_pet_enabled: bool,
    pub pet_size: String,
    pub pet_position: Option<PetPosition>,
    #[serde(serialize_with = "number")]
    pub motivation_interval_min: f64,
    pub motivation_phrases: Vec<String>,
    /// With a tone the rules of 0.4 apply (see `tone.rs`). Without it, exactly those of 0.3.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tone: Option<Tone>,
    pub sound_enabled: bool,
    pub ambient_sound: String,
    #[serde(serialize_with = "number")]
    pub ambient_volume: f64,
    pub block_mode: BlockMode,
    pub shield_close_apps: bool,
    pub minimize_to_tray: bool,
    pub launch_at_startup: bool,
    pub hotkeys: String,
}

impl Settings {
    /// What is missing or makes no sense gets the value of a new install, except the presets (an
    /// empty list is a valid one) and the tone (without it, the rules of 0.3 apply).
    pub fn from_raw(raw: &Raw) -> Settings {
        let or = |name: &str, other: bool| raw.get(name).bool().unwrap_or(other);
        let place = raw.get("petPosition");
        Settings {
            lang: raw
                .get("lang")
                .text()
                .and_then(Lang::from_text)
                .unwrap_or_default(),
            theme: raw.get("theme").text_or("auto"),
            pet_id: raw.get("petId").text_or("mofle"),
            presets: raw.get("presets").items(Preset::from_raw),
            grace_seconds: raw.get("graceSeconds").number_or(30.0),
            nudge_repeat_seconds: raw.get("nudgeRepeatSeconds").number_or(120.0),
            idle_minutes: raw.get("idleMinutes").number_or(5.0),
            overlay_corner: raw.get("overlayCorner").text_or("bottom-right"),
            desktop_pet_enabled: or("desktopPetEnabled", true),
            pet_size: raw.get("petSize").text_or("sm"),
            pet_position: place
                .get("x")
                .number()
                .zip(place.get("y").number())
                .map(|(x, y)| PetPosition { x, y }),
            motivation_interval_min: raw.get("motivationIntervalMin").number_or(15.0),
            motivation_phrases: raw.get("motivationPhrases").texts(),
            tone: raw.get("tone").text().and_then(Tone::from_text),
            sound_enabled: or("soundEnabled", true),
            ambient_sound: raw.get("ambientSound").text_or("off"),
            ambient_volume: raw.get("ambientVolume").number_or(0.35),
            block_mode: raw
                .get("blockMode")
                .text()
                .and_then(BlockMode::from_text)
                .unwrap_or(BlockMode::Shield),
            shield_close_apps: or("shieldCloseApps", false),
            minimize_to_tray: or("minimizeToTray", true),
            launch_at_startup: or("launchAtStartup", false),
            hotkeys: raw.get("hotkeys").text_or("off"),
        }
    }
}

/// How much the system tells about the window in front.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Sees {
    /// The app and the title of its window, so also the page of a browser.
    #[default]
    Titles,
    /// Only the app: a browser is one app, whatever page it is on.
    Apps,
    /// Not even the app. A session is then a timer that the user runs: every minute counts, except
    /// breaks and time away.
    Nothing,
}

impl Sees {
    /// Anything else, or nothing, is a system that sees it all: only those say so.
    pub fn from_text(text: Option<&str>) -> Sees {
        match text {
            Some("apps") => Sees::Apps,
            Some("nothing") => Sees::Nothing,
            _ => Sees::Titles,
        }
    }
}

/// The window in front, as the system reports it.
#[derive(Clone, Debug, PartialEq, Default)]
pub struct ActiveWindow {
    pub process_name: String,
    pub window_title: String,
    /// pop_OUT's own window.
    pub is_self: bool,
    /// Seconds without keyboard or mouse.
    pub idle_seconds: f64,
    pub sees: Sees,
}

impl ActiveWindow {
    pub fn from_raw(raw: &Raw) -> Option<ActiveWindow> {
        raw.is_object().then(|| ActiveWindow {
            process_name: raw.get("processName").text_or(""),
            window_title: raw.get("windowTitle").text_or(""),
            is_self: raw.get("isSelf").is_truthy(),
            idle_seconds: raw.get("idleSeconds").number_or(0.0),
            sees: Sees::from_text(raw.get("sees").text()),
        })
    }
}

/// One stretch of the session: what it was, and for how long. Saved as `["focus", 60000]`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Segment {
    pub status: Status,
    pub ms: f64,
}

impl Serialize for Segment {
    fn serialize<S: Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
        let mut pair = out.serialize_tuple(2)?;
        pair.serialize_element(&self.status)?;
        pair.serialize_element(&Number(self.ms))?;
        pair.end()
    }
}

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub preset_id: String,
    /// The task of the day this session works on.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub task_id: Option<String>,
    pub task: String,
    #[serde(serialize_with = "number")]
    pub goal_min: f64,
    #[serde(serialize_with = "number")]
    pub focused_ms: f64,
    #[serde(serialize_with = "number")]
    pub distracted_ms: f64,
    pub status: Status,
    /// When the current status began.
    #[serde(serialize_with = "number")]
    pub since: f64,
    /// Up to when the time is counted.
    #[serde(serialize_with = "number")]
    pub last_tick: f64,
    #[serde(serialize_with = "number")]
    pub started_at: f64,
    pub current_target: String,
    pub current_process: String,
    pub current_title: String,
    /// Visits per distraction, under a name that never comes from a window title.
    pub distractions: Counts,
    /// Visits per exact page, for "N times". Memory only.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target_visits: Option<Counts>,
    #[serde(
        skip_serializing_if = "Option::is_none",
        serialize_with = "maybe_number"
    )]
    pub shield_blocks: Option<f64>,
    /// Allowed until this session ends.
    pub temp_allowed: Vec<String>,
    /// Nudges in the current detour.
    #[serde(serialize_with = "number")]
    pub streak_nudges: f64,
    #[serde(serialize_with = "number")]
    pub total_nudges: f64,
    #[serde(serialize_with = "maybe_number")]
    pub last_nudge_at: Option<f64>,
    /// The last quarter celebrated (0 to 3).
    #[serde(serialize_with = "number")]
    pub last_milestone: f64,
    /// When the break ends; `MAX_SAFE_INTEGER` for a pause without an end.
    #[serde(serialize_with = "maybe_number")]
    pub paused_until: Option<f64>,
    pub done: bool,
    /// The preset as it was at the start, in case it is deleted meanwhile.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preset_snapshot: Option<Preset>,
    /// Checks in a row with nobody there.
    #[serde(
        skip_serializing_if = "Option::is_none",
        serialize_with = "maybe_number"
    )]
    pub idle_checks: Option<f64>,
    /// The pet already asked about this pause.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pause_reminded: Option<bool>,
    /// There was a nudge and no "welcome back" yet.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pending_back: Option<bool>,
    /// Watched time off task in this detour.
    #[serde(
        skip_serializing_if = "Option::is_none",
        serialize_with = "maybe_number"
    )]
    pub drift_ms: Option<f64>,
    /// Work since the last distraction. Enough of it ends the detour.
    #[serde(
        skip_serializing_if = "Option::is_none",
        serialize_with = "maybe_number"
    )]
    pub on_task_ms: Option<f64>,
    /// This detour touched something on the Blocked list, so it gets the normal grace period.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detour_blocked: Option<bool>,
    /// Where the user was last off task, so Alt-Tab and back is one visit. Memory only.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_detour: Option<String>,
    /// Focus per local day, so a session over midnight counts on both.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub focus_by_day: Option<Counts>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub timeline: Option<Vec<Segment>>,
    /// Saved with the session: the network block was on.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub network_block_on: Option<bool>,
    /// Focus and nudges from before "Reset local history": never added to the new history.
    #[serde(
        skip_serializing_if = "Option::is_none",
        serialize_with = "maybe_number"
    )]
    pub forgotten_focus_ms: Option<f64>,
    #[serde(
        skip_serializing_if = "Option::is_none",
        serialize_with = "maybe_number"
    )]
    pub forgotten_nudges: Option<f64>,
}

impl Session {
    pub fn from_raw(raw: &Raw) -> Option<Session> {
        let counts = |name: &str| {
            raw.get(name)
                .is_object()
                .then(|| Counts::from_raw(raw.get(name)))
        };
        let count = |name: &str| raw.get(name).number_or(0.0);
        let text = |name: &str| raw.get(name).text_or("");
        let timeline = raw.get("timeline");
        raw.is_object().then(|| Session {
            preset_id: text("presetId"),
            task_id: raw.get("taskId").text().map(str::to_string),
            task: text("task"),
            goal_min: count("goalMin"),
            focused_ms: count("focusedMs"),
            distracted_ms: count("distractedMs"),
            status: raw
                .get("status")
                .text()
                .and_then(Status::from_text)
                .unwrap_or(Status::Neutral),
            since: count("since"),
            last_tick: count("lastTick"),
            started_at: count("startedAt"),
            current_target: text("currentTarget"),
            current_process: text("currentProcess"),
            current_title: text("currentTitle"),
            distractions: Counts::from_raw(raw.get("distractions")),
            target_visits: counts("targetVisits"),
            shield_blocks: raw.get("shieldBlocks").number(),
            temp_allowed: raw.get("tempAllowed").texts(),
            streak_nudges: count("streakNudges"),
            total_nudges: count("totalNudges"),
            last_nudge_at: raw.get("lastNudgeAt").number(),
            last_milestone: count("lastMilestone"),
            paused_until: raw.get("pausedUntil").number(),
            done: raw.get("done").is_truthy(),
            preset_snapshot: Preset::from_raw(raw.get("presetSnapshot")),
            idle_checks: raw.get("idleChecks").number(),
            pause_reminded: raw.get("pauseReminded").bool(),
            pending_back: raw.get("pendingBack").bool(),
            drift_ms: raw.get("driftMs").number(),
            on_task_ms: raw.get("onTaskMs").number(),
            detour_blocked: raw.get("detourBlocked").bool(),
            last_detour: raw.get("lastDetour").text().map(str::to_string),
            focus_by_day: counts("focusByDay"),
            timeline: timeline.list().map(|_| timeline.items(segment_from_raw)),
            network_block_on: raw.get("networkBlockOn").bool(),
            forgotten_focus_ms: raw.get("forgottenFocusMs").number(),
            forgotten_nudges: raw.get("forgottenNudges").number(),
        })
    }
}

pub fn segment_from_raw(raw: &Raw) -> Option<Segment> {
    let pair = raw.list()?;
    let status = Status::from_text(pair.first()?.text()?)?;
    Some(Segment {
        status,
        ms: pair.get(1)?.number()?,
    })
}

/// One day of the saved statistics.
#[derive(Clone, Debug, PartialEq, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyStat {
    /// YYYY-MM-DD, local.
    pub date: String,
    #[serde(serialize_with = "number")]
    pub focused_ms: f64,
    #[serde(serialize_with = "number")]
    pub sessions_completed: f64,
    #[serde(serialize_with = "number")]
    pub nudges: f64,
    pub distractions: Counts,
}

impl DailyStat {
    pub fn from_raw(raw: &Raw) -> Option<DailyStat> {
        Some(DailyStat {
            date: raw.get("date").text()?.to_string(),
            focused_ms: raw.get("focusedMs").number_or(0.0),
            sessions_completed: raw.get("sessionsCompleted").number_or(0.0),
            nudges: raw.get("nudges").number_or(0.0),
            distractions: Counts::from_raw(raw.get("distractions")),
        })
    }
}

/// A task run before: the words, the preset and the length, to start it again in one click.
#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentTask {
    pub task: String,
    pub preset_id: String,
    #[serde(serialize_with = "number")]
    pub goal_min: f64,
}

impl RecentTask {
    pub fn from_raw(raw: &Raw) -> Option<RecentTask> {
        Some(RecentTask {
            task: raw.get("task").text()?.to_string(),
            preset_id: raw.get("presetId").text()?.to_string(),
            goal_min: raw.get("goalMin").number()?,
        })
    }
}

/// Something the pet may say. The words are chosen by each app.
#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum BrainEvent {
    Distracted {
        target: String,
        task: String,
        #[serde(serialize_with = "number")]
        streak_nudges: f64,
        #[serde(serialize_with = "number")]
        visits: f64,
        #[serde(serialize_with = "number")]
        focused_min: f64,
        /// Ask instead of telling: it is on none of the person's lists, or they chose the soft tone.
        #[serde(skip_serializing_if = "std::ops::Not::not")]
        soft: bool,
    },
    Blocked {
        target: String,
        task: String,
    },
    Back {
        task: String,
        #[serde(serialize_with = "number")]
        left_min: f64,
    },
    BreakOver {
        task: String,
        #[serde(serialize_with = "number")]
        left_min: f64,
    },
    PauseReminder {
        task: String,
        #[serde(serialize_with = "number")]
        minutes: f64,
    },
    Milestone {
        #[serde(serialize_with = "number")]
        percent: f64,
        #[serde(serialize_with = "number")]
        left_min: f64,
        task: String,
    },
    Done {
        task: String,
        #[serde(serialize_with = "number")]
        goal_min: f64,
    },
    Motivate {
        #[serde(skip_serializing_if = "Option::is_none")]
        custom_phrases: Option<Vec<String>>,
    },
    Test {
        target: String,
        task: String,
    },
    TrayHello,
}

impl BrainEvent {
    pub fn from_raw(raw: &Raw) -> Option<BrainEvent> {
        let text = |name: &str| raw.get(name).text_or("");
        let count = |name: &str| raw.get(name).number_or(0.0);
        let phrases = raw.get("customPhrases");
        Some(match raw.get("kind").text()? {
            "distracted" => BrainEvent::Distracted {
                target: text("target"),
                task: text("task"),
                streak_nudges: count("streakNudges"),
                visits: count("visits"),
                focused_min: count("focusedMin"),
                soft: raw.get("soft").is_truthy(),
            },
            "blocked" => BrainEvent::Blocked {
                target: text("target"),
                task: text("task"),
            },
            "back" => BrainEvent::Back {
                task: text("task"),
                left_min: count("leftMin"),
            },
            "breakOver" => BrainEvent::BreakOver {
                task: text("task"),
                left_min: count("leftMin"),
            },
            "pauseReminder" => BrainEvent::PauseReminder {
                task: text("task"),
                minutes: count("minutes"),
            },
            "milestone" => BrainEvent::Milestone {
                percent: count("percent"),
                left_min: count("leftMin"),
                task: text("task"),
            },
            "done" => BrainEvent::Done {
                task: text("task"),
                goal_min: count("goalMin"),
            },
            "motivate" => BrainEvent::Motivate {
                custom_phrases: phrases.list().map(|_| phrases.texts()),
            },
            "test" => BrainEvent::Test {
                target: text("target"),
                task: text("task"),
            },
            "trayHello" => BrainEvent::TrayHello,
            _ => return None,
        })
    }
}
