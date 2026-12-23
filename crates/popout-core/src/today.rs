//! The tasks of the day. Only what the person typed and the minutes really worked: never a reason,
//! a site or a window title.
use crate::js::{compare, maybe_number, number, round, trim};
use crate::raw::Raw;
use crate::recent::single_spaced;
use crate::types::{Preset, Session, Settings};
use crate::zone::{day_number_of, Zone};
use serde::Serialize;
use std::cmp::Ordering;
use std::collections::BTreeSet;

pub const MAX_TASK_TEXT: usize = 90;
pub const MAX_OPEN_TASKS: usize = 20;
const MAX_TASKS: usize = 200;
const KEEP_DONE_MS: f64 = 7.0 * 86_400_000.0;
/// Minutes of the short extra session after "almost".
pub const AGAIN_MIN: f64 = 10.0;

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub text: String,
    /// YYYY-MM-DD it is planned for. An open task stays on the list the next days.
    pub day: String,
    #[serde(rename = "status", serialize_with = "open_or_done")]
    pub done: bool,
    /// Real focus spent on it, all days together.
    #[serde(serialize_with = "number")]
    pub focused_ms: f64,
    #[serde(serialize_with = "number")]
    pub sessions: f64,
    /// The last day it was worked on, and how much that day.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub worked_on: Option<String>,
    #[serde(
        skip_serializing_if = "Option::is_none",
        serialize_with = "maybe_number"
    )]
    pub worked_ms: Option<f64>,
    #[serde(
        skip_serializing_if = "Option::is_none",
        serialize_with = "maybe_number"
    )]
    pub done_at: Option<f64>,
    /// The profile and length used the last time.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preset_id: Option<String>,
    #[serde(
        skip_serializing_if = "Option::is_none",
        serialize_with = "maybe_number"
    )]
    pub goal_min: Option<f64>,
}

fn open_or_done<S: serde::Serializer>(done: &bool, out: S) -> Result<S::Ok, S::Error> {
    out.serialize_str(if *done { "done" } else { "open" })
}

impl Task {
    pub fn from_raw(raw: &Raw) -> Option<Task> {
        Some(Task {
            id: raw.get("id").text()?.to_string(),
            text: raw.get("text").text()?.to_string(),
            day: raw.get("day").text()?.to_string(),
            done: raw.get("status").text() == Some("done"),
            focused_ms: raw.get("focusedMs").number_or(0.0),
            sessions: raw.get("sessions").number_or(0.0),
            worked_on: raw.get("workedOn").text().map(str::to_string),
            worked_ms: raw.get("workedMs").number(),
            done_at: raw.get("doneAt").number(),
            preset_id: raw.get("presetId").text().map(str::to_string),
            goal_min: raw.get("goalMin").number(),
        })
    }
}

/// One line of at most 90 characters.
fn tidy(text: &str) -> String {
    let line = single_spaced(text);
    let cut: String = line.chars().take(MAX_TASK_TEXT).collect();
    trim(&cut).to_string()
}

fn is_same_text(a: &str, b: &str) -> bool {
    tidy(a).to_lowercase() == tidy(b).to_lowercase()
}

fn edit(tasks: &[Task], id: &str, change: impl Fn(&mut Task)) -> Vec<Task> {
    let mut out = tasks.to_vec();
    out.iter_mut().filter(|task| task.id == id).for_each(change);
    out
}

/// What to show today: open tasks first, also those of earlier days, then the ones done today.
pub fn today_list(tasks: &[Task], day: &str, zone: &Zone) -> Vec<Task> {
    let is_open = |task: &&Task| !task.done && compare(&task.day, day) != Ordering::Greater;
    let is_done_today =
        |task: &&Task| task.done && task.done_at.is_some_and(|at| zone.date_key(at) == day);
    let mut done: Vec<Task> = tasks.iter().filter(is_done_today).cloned().collect();
    done.sort_by(|a, b| a.done_at.partial_cmp(&b.done_at).unwrap_or(Ordering::Equal));
    tasks.iter().filter(is_open).cloned().chain(done).collect()
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct AddedTask {
    pub tasks: Vec<Task>,
    pub task: Task,
}

/// Adds a task and says which one it is. The same text as an open task is that task, so typing it
/// twice does not make two. None when there is no text or no room.
pub fn add_task(tasks: &[Task], id: &str, text: &str, day: &str) -> Option<AddedTask> {
    let text = tidy(text);
    if text.is_empty() {
        return None;
    }
    if let Some(again) = tasks
        .iter()
        .find(|task| !task.done && is_same_text(&task.text, &text))
    {
        return Some(AddedTask {
            tasks: tasks.to_vec(),
            task: again.clone(),
        });
    }
    if tasks.iter().filter(|task| !task.done).count() >= MAX_OPEN_TASKS {
        return None;
    }
    let task = Task {
        id: id.to_string(),
        text,
        day: day.to_string(),
        done: false,
        focused_ms: 0.0,
        sessions: 0.0,
        worked_on: None,
        worked_ms: None,
        done_at: None,
        preset_id: None,
        goal_min: None,
    };
    Some(AddedTask {
        tasks: [tasks, std::slice::from_ref(&task)].concat(),
        task,
    })
}

pub fn set_task_done(tasks: &[Task], id: &str, done: bool, now: f64) -> Vec<Task> {
    edit(tasks, id, |task| {
        task.done = done;
        task.done_at = done.then_some(now);
    })
}

pub fn rename_task(tasks: &[Task], id: &str, text: &str) -> Vec<Task> {
    let text = tidy(text);
    if text.is_empty() {
        return tasks.to_vec();
    }
    edit(tasks, id, |task| task.text.clone_from(&text))
}

pub fn remove_task(tasks: &[Task], id: &str) -> Vec<Task> {
    tasks.iter().filter(|task| task.id != id).cloned().collect()
}

/// Puts a task in another place of the list.
pub fn move_task(tasks: &[Task], id: &str, to: f64) -> Vec<Task> {
    let mut out = tasks.to_vec();
    if let Some(from) = out.iter().position(|task| task.id == id) {
        let task = out.remove(from);
        // A place below zero is the first one; past the end, the last.
        out.insert((to.max(0.0) as usize).min(out.len()), task);
    }
    out
}

/// A session that worked on the task ended on `day`: adds its real minutes.
pub fn credit_task(
    tasks: &[Task],
    id: &str,
    focused_ms: f64,
    preset_id: &str,
    goal_min: f64,
    day: &str,
    day_ms: f64,
) -> Vec<Task> {
    let more = focused_ms.max(0.0);
    edit(tasks, id, |task| {
        task.worked_ms = Some(worked_on_day(task, day) + day_ms.max(0.0));
        task.worked_on = Some(day.to_string());
        task.focused_ms += more;
        task.sessions += 1.0;
        task.preset_id = Some(preset_id.to_string());
        task.goal_min = Some(goal_min);
    })
}

/// Focus spent on the task that day. Only the last day it was worked on is kept.
pub fn worked_on_day(task: &Task, day: &str) -> f64 {
    match &task.worked_on {
        Some(last) if last == day => task.worked_ms.unwrap_or(0.0),
        _ => 0.0,
    }
}

/// A preset was deleted: its id was made from its name, so the tasks forget it.
pub fn forget_missing_presets(tasks: &[Task], presets: &[Preset]) -> Vec<Task> {
    let is_left = |id: &String| !id.is_empty() && presets.iter().any(|preset| &preset.id == id);
    let mut out = tasks.to_vec();
    for task in &mut out {
        task.preset_id = task.preset_id.take().filter(is_left);
    }
    out
}

/// Deleting the diary: only what is still to do stays, without what it has behind it.
pub fn forget_past(tasks: &[Task]) -> Vec<Task> {
    let fresh = |task: &Task| Task {
        focused_ms: 0.0,
        sessions: 0.0,
        worked_on: None,
        worked_ms: None,
        preset_id: None,
        goal_min: None,
        done_at: None,
        ..task.clone()
    };
    tasks.iter().filter(|task| !task.done).map(fresh).collect()
}

/// YYYY-MM-DD by its shape alone, as the list has always been read.
fn is_day_shaped(text: &str) -> bool {
    let is_ok = |(i, b): (usize, u8)| {
        if i == 4 || i == 7 {
            b == b'-'
        } else {
            b.is_ascii_digit()
        }
    };
    text.len() == 10 && text.bytes().enumerate().all(is_ok)
}

/// The list as saved, whatever state it is in: keeps what makes sense and forgets what was done
/// more than a week ago.
pub fn clean_tasks(raw: &Raw, now: f64) -> Vec<Task> {
    let mut out: Vec<Task> = Vec::new();
    let mut seen = BTreeSet::new();
    for mut task in raw.items(Task::from_raw) {
        task.text = tidy(&task.text);
        if task.id.is_empty()
            || seen.contains(&task.id)
            || task.text.is_empty()
            || !is_day_shaped(&task.day)
        {
            continue;
        }
        task.done = task.done && task.done_at.is_some();
        task.done_at = task.done_at.filter(|_| task.done);
        if task.done_at.is_some_and(|at| now - at > KEEP_DONE_MS) {
            continue;
        }
        seen.insert(task.id.clone());
        task.focused_ms = task.focused_ms.max(0.0);
        task.sessions = task.sessions.max(0.0).floor();
        // One without the other says nothing.
        let worked = task.worked_on.zip(task.worked_ms);
        (task.worked_on, task.worked_ms) = worked
            .filter(|(day, ms)| is_day_shaped(day) && *ms > 0.0)
            .unzip();
        task.preset_id = task.preset_id.filter(|id| !id.is_empty());
        task.goal_min = task
            .goal_min
            .map(round)
            .filter(|minutes| (1.0..=600.0).contains(minutes));
        out.push(task);
    }
    // The first done ones of the list go, never one still to do.
    let mut extra = out.len().saturating_sub(MAX_TASKS);
    out.retain(|task| {
        let goes = task.done && extra > 0;
        extra -= usize::from(goes);
        !goes
    });
    out
}

/// How many days it has been waiting. The apps never show it as a reproach.
pub fn carried_days(task: &Task, day: &str) -> f64 {
    match (day_number_of(&task.day), day_number_of(day)) {
        (Some(planned), Some(today)) => (today - planned).max(0) as f64,
        _ => 0.0,
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FinishAnswer {
    Yes,
    Almost,
    Later,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Finished {
    pub tasks: Vec<Task>,
    /// Offer a session this long to finish it.
    #[serde(
        skip_serializing_if = "Option::is_none",
        serialize_with = "maybe_number"
    )]
    pub again: Option<f64>,
}

/// "Did you finish it?" at the end of a session. Only "yes" changes the task.
pub fn answer_finish(tasks: &[Task], id: &str, answer: FinishAnswer, now: f64) -> Finished {
    match answer {
        FinishAnswer::Yes => Finished {
            tasks: set_task_done(tasks, id, true, now),
            again: None,
        },
        FinishAnswer::Almost => Finished {
            tasks: tasks.to_vec(),
            again: Some(AGAIN_MIN),
        },
        FinishAnswer::Later => Finished {
            tasks: tasks.to_vec(),
            again: None,
        },
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stopped {
    /// With the time up to now counted: this is the one to add to the statistics.
    pub session: Session,
    /// Focus to add to the task: the same the statistics get, so zero for a misclick.
    #[serde(serialize_with = "number")]
    pub focused_ms: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub task_id: Option<String>,
}

/// Ends a session before its goal. The reason the person taps is not asked for here and not saved.
pub fn stop_session(session: &Session, settings: &Settings, now: f64, zone: &Zone) -> Stopped {
    let session = crate::engine::checkpoint_session(session, settings, now, zone);
    let focused_ms = crate::history::focus_for_history_ms(&session, session.done);
    Stopped {
        focused_ms,
        task_id: session.task_id.clone(),
        session,
    }
}
