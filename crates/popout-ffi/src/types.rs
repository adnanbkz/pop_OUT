//! The shapes that cross to Kotlin and Swift: the same as in `popout_core::types`, with whole
//! numbers where the library has JavaScript's only kind of number.
//!
//! Each one is listed once and copied field by field in both directions. A new field in the library
//! that is missing here does not compile, so nothing gets lost in silence.
use popout_core::counts::Counts;
use popout_core::raw::Raw;
use popout_core::{diary, engine, history, matching, timeline, today, types};

/// The same value on the other side.
pub trait Cross<T> {
    fn cross(self) -> T;
}

macro_rules! unchanged {
    ($($type:ty),+) => { $(impl Cross<$type> for $type {
        fn cross(self) -> $type { self }
    })+ };
}
unchanged!(String, bool, f64);

impl Cross<i64> for f64 {
    /// Never fails: what does not fit stops at the largest number, and "not a number" is 0.
    fn cross(self) -> i64 {
        self as i64
    }
}
impl Cross<f64> for i64 {
    fn cross(self) -> f64 {
        self as f64
    }
}
impl Cross<i64> for usize {
    fn cross(self) -> i64 {
        i64::try_from(self).unwrap_or(i64::MAX)
    }
}
impl<A: Cross<B>, B> Cross<Option<B>> for Option<A> {
    fn cross(self) -> Option<B> {
        self.map(A::cross)
    }
}
impl<A: Cross<B>, B> Cross<Vec<B>> for Vec<A> {
    fn cross(self) -> Vec<B> {
        self.into_iter().map(A::cross).collect()
    }
}

/// A shape that only comes out of the library.
macro_rules! answer {
    ($(#[$about:meta])* $name:ident = $core:path { $($(#[$note:meta])* $field:ident: $type:ty),+ $(,)? }) => {
        $(#[$about])*
        #[derive(Clone, Debug, PartialEq, uniffi::Record)]
        pub struct $name { $($(#[$note])* pub $field: $type),+ }
        impl Cross<$name> for $core {
            fn cross(self) -> $name {
                let $core { $($field),+ } = self;
                $name { $($field: $field.cross()),+ }
            }
        }
    };
}

/// A shape that goes both ways.
macro_rules! record {
    ($(#[$about:meta])* $name:ident = $core:path { $($(#[$note:meta])* $field:ident: $type:ty),+ $(,)? }) => {
        answer!($(#[$about])* $name = $core { $($(#[$note])* $field: $type),+ });
        impl Cross<$core> for $name {
            fn cross(self) -> $core {
                $core { $($field: self.$field.cross()),+ }
            }
        }
    };
}

macro_rules! choice {
    ($(#[$about:meta])* $name:ident = $core:path { $($(#[$note:meta])* $value:ident),+ $(,)? }) => {
        $(#[$about])*
        #[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
        pub enum $name { $($(#[$note])* $value),+ }
        impl Cross<$name> for $core {
            fn cross(self) -> $name {
                use $core as Core;
                match self { $(Core::$value => $name::$value),+ }
            }
        }
        impl Cross<$core> for $name {
            fn cross(self) -> $core {
                use $core as Core;
                match self { $($name::$value => Core::$value),+ }
            }
        }
    };
}

/// From this moment (ms since 1970) the local clock is this many minutes ahead of UTC.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct ClockChange {
    pub from: i64,
    pub minutes_ahead: i32,
}

/// How many times something happened, or how many ms. In a list and not in a map, because the
/// order decides which of two equal ones is named first.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct Count {
    pub name: String,
    pub count: i64,
}
impl Cross<Vec<Count>> for Counts {
    fn cross(self) -> Vec<Count> {
        let one = |(name, count): (&str, f64)| Count {
            name: name.to_string(),
            count: count.cross(),
        };
        self.iter().map(one).collect()
    }
}
impl Cross<Counts> for Vec<Count> {
    fn cross(self) -> Counts {
        self.into_iter().map(|c| (c.name, c.count as f64)).collect()
    }
}

choice! {
    Status = types::Status {
        /// On an allowed app: the timer runs.
        Focus,
        /// On something else: the timer stops, and the pet comes after a while.
        Distracted,
        /// The home screen, a call, pop_OUT itself.
        Neutral,
        /// Nobody there.
        Idle,
        Paused,
    }
}
choice! { Tone = types::Tone { Soft, Normal, Firm } }
choice! {
    /// How blocked things are stopped: only a nudge, the window put away, or the network too.
    BlockMode = types::BlockMode { Nudge, Shield, Strict }
}
choice! { Verdict = matching::Verdict { Focus, Distracted, Neutral } }
choice! {
    Reason = matching::Reason {
        Blocked,
        /// On none of the person's lists.
        Unlisted,
        Allowed,
        Neutral,
    }
}
choice! { RecapKind = timeline::RecapKind { Focus, Drift, Away } }
choice! { DayWhen = diary::When { Past, Today, Future } }
choice! {
    /// The answer to "Did you finish it?".
    FinishAnswer = today::FinishAnswer { Yes, Almost, Later }
}

record! {
    Preset = types::Preset {
        id: String,
        name: String,
        emoji: String,
        apps: Vec<String>,
        browser_keywords: Vec<String>,
        /// Apps and sites that always count as a distraction.
        blocked_keywords: Vec<String>,
        blocked_ips: Option<Vec<String>>,
        /// Tabs on no list count as focus.
        allow_unknown_browsers: bool,
        /// Apps on no list count as focus.
        allow_unknown_apps: Option<bool>,
    }
}

/// Only the settings that the rules read.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct RuleSettings {
    /// The preset of the session is enough.
    pub presets: Vec<Preset>,
    pub grace_seconds: i64,
    pub nudge_repeat_seconds: i64,
    pub idle_minutes: f64,
    pub block_mode: BlockMode,
    /// Null keeps the rules of version 0.3.
    pub tone: Option<Tone>,
}
impl Cross<types::Settings> for RuleSettings {
    fn cross(self) -> types::Settings {
        types::Settings {
            presets: self.presets.cross(),
            grace_seconds: self.grace_seconds.cross(),
            nudge_repeat_seconds: self.nudge_repeat_seconds.cross(),
            idle_minutes: self.idle_minutes,
            block_mode: self.block_mode.cross(),
            tone: self.tone.cross(),
            ..types::Settings::from_raw(&Raw::Null)
        }
    }
}

/// What is in front. On a phone: the package name and the name of the app.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct ActiveWindow {
    pub process_name: String,
    pub window_title: String,
    /// pop_OUT itself.
    pub is_self: bool,
    /// Seconds since the person last touched anything.
    pub idle_seconds: i64,
}
impl Cross<types::ActiveWindow> for ActiveWindow {
    fn cross(self) -> types::ActiveWindow {
        types::ActiveWindow {
            process_name: self.process_name,
            window_title: self.window_title,
            is_self: self.is_self,
            idle_seconds: self.idle_seconds.cross(),
            // Only computers differ in this. A phone gives its own verdict on what is in front.
            sees: types::Sees::Titles,
        }
    }
}
record! {
    WindowEvaluation = matching::WindowEvaluation {
        verdict: Verdict,
        /// Its name in a nudge.
        target: String,
        /// The name it is counted under. Never a window title: this one is saved.
        stats_key: String,
        explicitly_blocked: bool,
        reason: Reason,
    }
}
record! { Segment = types::Segment { status: Status, ms: i64 } }
record! {
    /// A running session. Save it with `sessionToJson`, which leaves out what must not be on disk.
    Session = types::Session {
        preset_id: String,
        task_id: Option<String>,
        task: String,
        goal_min: i64,
        focused_ms: i64,
        distracted_ms: i64,
        status: Status,
        since: i64,
        last_tick: i64,
        started_at: i64,
        current_target: String,
        current_process: String,
        current_title: String,
        distractions: Vec<Count>,
        target_visits: Option<Vec<Count>>,
        shield_blocks: Option<i64>,
        temp_allowed: Vec<String>,
        streak_nudges: i64,
        total_nudges: i64,
        last_nudge_at: Option<i64>,
        last_milestone: i64,
        /// 9007199254740991 for a pause without an end.
        paused_until: Option<i64>,
        done: bool,
        preset_snapshot: Option<Preset>,
        idle_checks: Option<i64>,
        pause_reminded: Option<bool>,
        pending_back: Option<bool>,
        drift_ms: Option<i64>,
        on_task_ms: Option<i64>,
        detour_blocked: Option<bool>,
        last_detour: Option<String>,
        focus_by_day: Option<Vec<Count>>,
        timeline: Option<Vec<Segment>>,
        network_block_on: Option<bool>,
        forgotten_focus_ms: Option<i64>,
        forgotten_nudges: Option<i64>,
    }
}

/// Something the pet may say. The words are chosen by each app.
#[derive(Clone, Debug, PartialEq, uniffi::Enum)]
pub enum BrainEvent {
    Distracted {
        target: String,
        task: String,
        streak_nudges: i64,
        visits: i64,
        focused_min: i64,
        /// Ask instead of telling.
        soft: bool,
    },
    Blocked {
        target: String,
        task: String,
    },
    Back {
        task: String,
        left_min: i64,
    },
    BreakOver {
        task: String,
        left_min: i64,
    },
    PauseReminder {
        task: String,
        minutes: i64,
    },
    Milestone {
        percent: i64,
        left_min: i64,
        task: String,
    },
    Done {
        task: String,
        goal_min: i64,
    },
    Motivate {
        custom_phrases: Option<Vec<String>>,
    },
    Test {
        target: String,
        task: String,
    },
    TrayHello,
}
impl Cross<BrainEvent> for types::BrainEvent {
    fn cross(self) -> BrainEvent {
        use types::BrainEvent as Core;
        match self {
            Core::Distracted {
                target,
                task,
                streak_nudges,
                visits,
                focused_min,
                soft,
            } => BrainEvent::Distracted {
                target,
                task,
                streak_nudges: streak_nudges.cross(),
                visits: visits.cross(),
                focused_min: focused_min.cross(),
                soft,
            },
            Core::Blocked { target, task } => BrainEvent::Blocked { target, task },
            Core::Back { task, left_min } => BrainEvent::Back {
                task,
                left_min: left_min.cross(),
            },
            Core::BreakOver { task, left_min } => BrainEvent::BreakOver {
                task,
                left_min: left_min.cross(),
            },
            Core::PauseReminder { task, minutes } => BrainEvent::PauseReminder {
                task,
                minutes: minutes.cross(),
            },
            Core::Milestone {
                percent,
                left_min,
                task,
            } => BrainEvent::Milestone {
                percent: percent.cross(),
                left_min: left_min.cross(),
                task,
            },
            Core::Done { task, goal_min } => BrainEvent::Done {
                task,
                goal_min: goal_min.cross(),
            },
            Core::Motivate { custom_phrases } => BrainEvent::Motivate { custom_phrases },
            Core::Test { target, task } => BrainEvent::Test { target, task },
            Core::TrayHello => BrainEvent::TrayHello,
        }
    }
}

answer! {
    ShieldIntercept = engine::ShieldIntercept { process_name: String, target: String, is_browser: bool }
}
answer! {
    TickResult = engine::EngineOutput {
        session: Session,
        events: Vec<BrainEvent>,
        just_completed: bool,
        /// A blocked app is in front and the block mode asks to put it away.
        shield_intercept: Option<ShieldIntercept>,
        record_allowed: bool,
    }
}
answer! {
    Deadline = engine::ScheduledDeadline {
        delay_ms: i64,
        /// Only worth waking up for if the person is still there.
        check_idle: bool,
    }
}
answer! {
    RestoredSession = engine::RestoredSession {
        /// Go on with this one.
        session: Option<Session>,
        /// Too old to go on: add it to the history and delete the file.
        bank: Option<Session>,
        /// Nothing of use in the file: delete it.
        discard: bool,
    }
}
answer! {
    StoppedSession = today::Stopped {
        session: Session,
        /// What the task gets. Nothing when it was a misclick.
        focused_ms: i64,
        task_id: Option<String>,
    }
}

record! {
    DailyStat = types::DailyStat {
        /// YYYY-MM-DD, local.
        date: String,
        focused_ms: i64,
        sessions_completed: i64,
        nudges: i64,
        distractions: Vec<Count>,
    }
}
answer! {
    DiaryRow = diary::RowDay {
        date: String,
        minutes: i64,
        sessions: i64,
        good: bool,
        /// Missed, but it does not break the row.
        repaired: bool,
    }
}
answer! {
    Diary = diary::Diary {
        /// Days in a row.
        chain: i64,
        /// The last 60 days, today last.
        days: Vec<DiaryRow>,
    }
}
answer! { DiaryDay = diary::DiaryDay { date: String, minutes: i64, when: DayWhen } }
answer! { DetourCount = history::DetourCount { name: String, count: i64 } }
answer! {
    DiaryWeek = diary::DiaryWeek {
        days: Vec<DiaryDay>,
        minutes: i64,
        sessions: i64,
        detours: Vec<DetourCount>,
        /// There is something saved from before this week.
        older: bool,
    }
}
answer! { RecapPart = timeline::RecapPart { kind: RecapKind, ms: i64 } }
answer! {
    Recap = timeline::Recap {
        parts: Vec<RecapPart>,
        focus_pct: i64,
        drift_pct: i64,
        away_pct: i64,
    }
}

record! {
    /// A task of the day.
    Task = today::Task {
        id: String,
        text: String,
        /// YYYY-MM-DD it is planned for. An open task stays on the list the next days.
        day: String,
        done: bool,
        focused_ms: i64,
        sessions: i64,
        /// YYYY-MM-DD. The last day it was worked on, and how much that day.
        worked_on: Option<String>,
        worked_ms: Option<i64>,
        done_at: Option<i64>,
        preset_id: Option<String>,
        goal_min: Option<i64>,
    }
}
answer! { AddedTask = today::AddedTask { tasks: Vec<Task>, task: Task } }
answer! {
    FinishedTask = today::Finished {
        tasks: Vec<Task>,
        /// Offer a session this many minutes long to finish it.
        again: Option<i64>,
    }
}
