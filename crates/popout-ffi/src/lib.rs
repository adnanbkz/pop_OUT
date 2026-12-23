//! The rules for Kotlin and Swift. UniFFI writes the other side of these functions, with their
//! names, types and comments. The rules themselves are in `popout-core`.
//!
//! What an app uses at every moment has its types here. The rest of the rules (all those of
//! `popout_core::call`) can be reached with `callJson`.
mod types;

use popout_core::call::{call, Memory};
use popout_core::raw::Raw;
use popout_core::zone::Zone;
use popout_core::{diary, engine, history, matching, timeline, today};
use std::sync::{Mutex, MutexGuard, PoisonError};
use types::*;

uniffi::setup_scaffolding!();

#[derive(Debug, uniffi::Error)]
pub enum RulesError {
    Refused { reason: String },
}

impl std::fmt::Display for RulesError {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        let RulesError::Refused { reason } = self;
        f.write_str(reason)
    }
}

/// The rules, with what they remember: the time zone, and the names of Edge profiles on Windows.
/// One for the whole app. It can be used from any thread, and it does nothing on its own.
#[derive(uniffi::Object)]
pub struct Rules {
    memory: Mutex<Memory>,
}

impl Rules {
    fn memory(&self) -> MutexGuard<'_, Memory> {
        // Another thread failing while it held this does not make the zone any less true.
        self.memory.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

fn zone_of(changes: Vec<ClockChange>) -> Zone {
    Zone::new(
        changes
            .into_iter()
            .map(|c| (c.from as f64, f64::from(c.minutes_ahead))),
    )
}

fn list<A: Cross<B>, B>(items: Vec<A>) -> Vec<B> {
    items.cross()
}

#[uniffi::export]
impl Rules {
    /// `zone`: how the local clock runs, from a few days ago until a few days from now. Without it,
    /// days start at midnight UTC.
    #[uniffi::constructor]
    pub fn new(zone: Vec<ClockChange>) -> Rules {
        let memory = Memory {
            zone: zone_of(zone),
            ..Memory::default()
        };
        Rules {
            memory: Mutex::new(memory),
        }
    }

    /// The person travelled, or changed the clock.
    pub fn set_zone(&self, zone: Vec<ClockChange>) {
        self.memory().zone = zone_of(zone);
    }

    // ---------- the session ----------

    pub fn create_session(
        &self,
        preset: Preset,
        task: String,
        goal_min: i64,
        now: i64,
        task_id: Option<String>,
    ) -> Session {
        let preset: popout_core::types::Preset = preset.cross();
        engine::create_session(
            &preset.id,
            &task,
            goal_min.cross(),
            now.cross(),
            Some(&preset),
            task_id.as_deref(),
        )
        .cross()
    }

    /// `minutes`: null for a pause without an end.
    pub fn pause_session(
        &self,
        session: Session,
        minutes: Option<i64>,
        now: i64,
        idle_minutes: f64,
    ) -> Session {
        let zone = &self.memory().zone;
        let session = session.cross();
        engine::pause_session(&session, minutes.cross(), now.cross(), idle_minutes, zone).cross()
    }

    pub fn resume_session(&self, session: Session, now: i64) -> Session {
        engine::resume_session(&session.cross(), now.cross()).cross()
    }

    /// Lets this app or page count as focus until the session ends.
    pub fn allow_target_in_session(&self, session: Session, target: String) -> Session {
        engine::allow_target_in_session(&session.cross(), &target).cross()
    }

    /// One check: counts the time since the last one and says what happens now. Call it when the
    /// app in front changes and when `nextDeadline` says, never in a loop. `win`: null when it is
    /// not known what is in front.
    pub fn evaluate_tick(
        &self,
        session: Session,
        settings: RuleSettings,
        win: Option<ActiveWindow>,
        now: i64,
    ) -> TickResult {
        let win: Option<popout_core::types::ActiveWindow> = win.cross();
        let Memory { zone, profiles, .. } = &mut *self.memory();
        let (session, settings) = (session.cross(), settings.cross());
        engine::evaluate_tick(
            &session,
            &settings,
            win.as_ref(),
            now.cross(),
            zone,
            profiles,
        )
        .cross()
    }

    /// The same check when the app has already decided what is in front. For Android, where apps
    /// are package names and there is a list of system screens that never count.
    pub fn evaluate_tick_with_verdict(
        &self,
        session: Session,
        settings: RuleSettings,
        win: Option<ActiveWindow>,
        verdict: WindowEvaluation,
        now: i64,
    ) -> TickResult {
        let win: Option<popout_core::types::ActiveWindow> = win.cross();
        let zone = &self.memory().zone;
        engine::evaluate_tick_with_verdict(
            &session.cross(),
            &settings.cross(),
            win.as_ref(),
            &verdict.cross(),
            now.cross(),
            zone,
        )
        .cross()
    }

    /// When to check again if nothing changes. Null: not until something does.
    pub fn next_deadline(
        &self,
        session: Session,
        settings: RuleSettings,
        win: Option<ActiveWindow>,
        now: i64,
    ) -> Option<Deadline> {
        let win: Option<popout_core::types::ActiveWindow> = win.cross();
        engine::next_deadline_ms(
            &session.cross(),
            &settings.cross(),
            win.as_ref(),
            now.cross(),
        )
        .cross()
    }

    pub fn seconds_until_nudge(
        &self,
        session: Session,
        settings: RuleSettings,
        now: i64,
    ) -> Option<i64> {
        engine::seconds_until_nudge(&session.cross(), &settings.cross(), now.cross()).cross()
    }

    /// The focus to show on a clock, between checks.
    pub fn live_focused_ms(&self, session: Session, now: i64, idle_minutes: f64) -> i64 {
        engine::live_focused_ms(&session.cross(), now.cross(), idle_minutes).cross()
    }

    /// Counts the time up to now without looking at what is in front, to save the session.
    pub fn checkpoint_session(&self, session: Session, settings: RuleSettings, at: i64) -> Session {
        let zone = &self.memory().zone;
        engine::checkpoint_session(&session.cross(), &settings.cross(), at.cross(), zone).cross()
    }

    /// Forgets the time since the last check: nobody was watching (the phone was off).
    pub fn skip_unobserved_time(&self, session: Session, now: i64) -> Session {
        engine::skip_unobserved_time(&session.cross(), now.cross()).cross()
    }

    /// The end before the goal, with the time up to now counted.
    pub fn stop_session(
        &self,
        session: Session,
        settings: RuleSettings,
        now: i64,
    ) -> StoppedSession {
        let zone = &self.memory().zone;
        today::stop_session(&session.cross(), &settings.cross(), now.cross(), zone).cross()
    }

    /// The session as it is saved: without the name of what is on the screen.
    pub fn session_to_json(&self, session: Session, network_block_on: bool) -> String {
        let saved = engine::session_for_disk(&session.cross(), network_block_on);
        // Texts, numbers and lists can always be written.
        serde_json::to_string(&saved).unwrap_or_default()
    }

    /// What to do with a saved session, of any version or damaged. `last_banked_start`: `startedAt`
    /// of the last session added to the history, so none is counted twice.
    pub fn restore_session(
        &self,
        json: String,
        now: i64,
        last_banked_start: Option<i64>,
    ) -> RestoredSession {
        // What cannot be read is "something, but not a session", so the file gets deleted.
        let saved = serde_json::from_str(&json).unwrap_or(Raw::Bool(false));
        engine::restore_session(&saved, now.cross(), last_banked_start.cross()).cross()
    }

    // ---------- statistics ----------

    pub fn merge_session_into_history(
        &self,
        history: Vec<DailyStat>,
        session: Session,
        completed: bool,
        now: i64,
    ) -> Vec<DailyStat> {
        let zone = &self.memory().zone;
        let history = list(history);
        history::merge_session_into_history(
            &history,
            &session.cross(),
            completed,
            now.cross(),
            zone,
        )
        .cross()
    }

    /// Days in a row, and the last 60 days.
    pub fn compute_diary(&self, history: Vec<DailyStat>, now: i64) -> Diary {
        diary::compute_diary(&list(history), now.cross(), &self.memory().zone).cross()
    }

    /// `first_day`: 0 for Sunday, 1 for Monday.
    pub fn week_of(
        &self,
        history: Vec<DailyStat>,
        now: i64,
        weeks_ago: i64,
        first_day: i64,
    ) -> DiaryWeek {
        let zone = &self.memory().zone;
        let (weeks_ago, first_day) = (weeks_ago.cross(), first_day.cross());
        diary::week_of(&list(history), now.cross(), weeks_ago, first_day, zone).cross()
    }

    /// The bar at the end of a session.
    pub fn recap_of(&self, timeline: Vec<Segment>) -> Option<Recap> {
        timeline::recap_of(&list(timeline)).cross()
    }

    /// The local day of a moment, as YYYY-MM-DD.
    pub fn local_date_key(&self, at: i64) -> String {
        self.memory().zone.date_key(at.cross())
    }

    // ---------- tasks of the day (`day` is YYYY-MM-DD, local) ----------

    /// What to show on this day: open tasks first, then those done today.
    pub fn today_list(&self, tasks: Vec<Task>, day: String) -> Vec<Task> {
        today::today_list(&list(tasks), &day, &self.memory().zone).cross()
    }

    /// Null when there is no text, or too many open tasks. If the same task is already open it is
    /// that one.
    pub fn add_task(
        &self,
        tasks: Vec<Task>,
        id: String,
        text: String,
        day: String,
    ) -> Option<AddedTask> {
        today::add_task(&list(tasks), &id, &text, &day).cross()
    }

    pub fn set_task_done(&self, tasks: Vec<Task>, id: String, done: bool, now: i64) -> Vec<Task> {
        today::set_task_done(&list(tasks), &id, done, now.cross()).cross()
    }

    pub fn rename_task(&self, tasks: Vec<Task>, id: String, text: String) -> Vec<Task> {
        today::rename_task(&list(tasks), &id, &text).cross()
    }

    pub fn remove_task(&self, tasks: Vec<Task>, id: String) -> Vec<Task> {
        today::remove_task(&list(tasks), &id).cross()
    }

    pub fn move_task(&self, tasks: Vec<Task>, id: String, to: i64) -> Vec<Task> {
        today::move_task(&list(tasks), &id, to.cross()).cross()
    }

    /// The focus a session adds to the statistics, and to its task.
    pub fn focus_for_history_ms(&self, session: Session, completed: bool) -> i64 {
        history::focus_for_history_ms(&session.cross(), completed).cross()
    }

    /// The part of it that belongs to `day`, the one the session ended on.
    pub fn focus_on_day_ms(&self, session: Session, completed: bool, day: String) -> i64 {
        history::focus_on_day_ms(&session.cross(), completed, &day).cross()
    }

    /// After a session that ended on `day`: its focus goes to the task. `day_ms` is the part of
    /// that day, when it began the day before.
    #[allow(clippy::too_many_arguments)]
    pub fn credit_task(
        &self,
        tasks: Vec<Task>,
        id: String,
        focused_ms: i64,
        preset_id: String,
        goal_min: i64,
        day: String,
        day_ms: i64,
    ) -> Vec<Task> {
        let (ms, goal_min, day_ms) = (focused_ms.cross(), goal_min.cross(), day_ms.cross());
        today::credit_task(&list(tasks), &id, ms, &preset_id, goal_min, &day, day_ms).cross()
    }

    /// Focus spent on the task that day. Only the last day it was worked on is kept.
    pub fn worked_on_day(&self, task: Task, day: String) -> i64 {
        today::worked_on_day(&task.cross(), &day).cross()
    }

    /// After deleting a preset: its id was made from its name, so the tasks forget it.
    pub fn forget_missing_presets(&self, tasks: Vec<Task>, presets: Vec<Preset>) -> Vec<Task> {
        today::forget_missing_presets(&list(tasks), &list(presets)).cross()
    }

    /// "Reset local history": the open tasks stay, without their past.
    pub fn forget_past(&self, tasks: Vec<Task>) -> Vec<Task> {
        today::forget_past(&list(tasks)).cross()
    }

    /// How many days this open task has been waiting.
    pub fn carried_days(&self, task: Task, day: String) -> i64 {
        today::carried_days(&task.cross(), &day).cross()
    }

    pub fn answer_finish(
        &self,
        tasks: Vec<Task>,
        id: String,
        answer: FinishAnswer,
        now: i64,
    ) -> FinishedTask {
        today::answer_finish(&list(tasks), &id, answer.cross(), now.cross()).cross()
    }

    // ---------- windows ----------

    /// What a window of a computer is for this preset. Phones decide by package name.
    pub fn evaluate_active_window(
        &self,
        win: ActiveWindow,
        preset: Preset,
        temp_allowed: Vec<String>,
    ) -> WindowEvaluation {
        let profiles = &mut self.memory().profiles;
        matching::evaluate_active_window(&win.cross(), &preset.cross(), &temp_allowed, profiles)
            .cross()
    }

    // ---------- everything else ----------

    /// Any rule by its name, with its arguments in a JSON list. The names and the arguments are
    /// those of `crates/popout-wasm/core.ts`.
    pub fn call_json(&self, name: String, args: String) -> Result<String, RulesError> {
        let refused = |reason: String| RulesError::Refused {
            reason: format!("{name}: {reason}"),
        };
        let args: Vec<Raw> = serde_json::from_str(&args)
            .map_err(|_| refused("the arguments are not a JSON list".to_string()))?;
        let mut out = Vec::new();
        call(
            &name,
            &args,
            &mut self.memory(),
            &mut serde_json::Serializer::new(&mut out),
        )
        .map_err(|error| refused(error.to_string()))?;
        String::from_utf8(out).map_err(|error| refused(error.to_string()))
    }
}

#[cfg(test)]
mod tests;
