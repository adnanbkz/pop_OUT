//! The last few tasks, to start one again in a click. Only what is needed for that is kept.
use crate::js::{cut, is_space, length, round, trim, trim_end};
use crate::raw::Raw;
use crate::types::{Preset, RecentTask};

pub const RECENT_LIMIT: usize = 5;
/// How many of them the tray menu offers.
pub const MAX_TRAY_RECENT: usize = 3;
const MAX_TASK_TEXT: usize = 90;

/// The list with this task first and without its older copy.
pub fn remember_task(list: &[RecentTask], next: &RecentTask) -> Vec<RecentTask> {
    let task = trim(&next.task);
    if task.is_empty() {
        return list.to_vec();
    }
    let key = task.to_lowercase();
    let first = RecentTask {
        task: task.to_string(),
        ..next.clone()
    };
    let rest = list
        .iter()
        .filter(|old| trim(&old.task).to_lowercase() != key)
        .cloned();
    std::iter::once(first)
        .chain(rest)
        .take(RECENT_LIMIT)
        .collect()
}

/// The saved list, keeping only what is well formed.
pub fn clean_recent_tasks(raw: &Raw) -> Vec<RecentTask> {
    // Oldest first, so the newest ends on top and its older copies go.
    raw.items(RecentTask::from_raw)
        .iter()
        .rev()
        .fold(Vec::new(), |list, saved| {
            remember_task(
                &list,
                &RecentTask {
                    task: cut(&saved.task, MAX_TASK_TEXT).to_string(),
                    ..saved.clone()
                },
            )
        })
}

/// What to start for a recent task: its preset, or the first one if that was deleted.
pub fn recent_to_start(recent: &RecentTask, presets: &[Preset]) -> Option<RecentTask> {
    let preset = presets
        .iter()
        .find(|preset| preset.id == recent.preset_id)
        .or(presets.first())?;
    let task = trim(&recent.task);
    if task.is_empty() {
        return None;
    }
    let minutes = round(recent.goal_min);
    let goal_min = if minutes == 0.0 {
        25.0
    } else {
        minutes.clamp(1.0, 600.0)
    };
    Some(RecentTask {
        task: task.to_string(),
        preset_id: preset.id.clone(),
        goal_min,
    })
}

/// Points what still names a deleted preset at the first one left: its id was made from its name,
/// so the name would stay on disk. Returns the last preset used and the recent tasks.
pub fn without_missing_presets(
    last_preset_id: &str,
    recent: Option<&[RecentTask]>,
    presets: &[Preset],
) -> (String, Option<Vec<RecentTask>>) {
    let keep = |id: &str| match presets
        .iter()
        .find(|preset| preset.id == id)
        .or(presets.first())
    {
        Some(preset) => preset.id.clone(),
        None => String::new(),
    };
    let kept = |old: &RecentTask| RecentTask {
        preset_id: keep(&old.preset_id),
        ..old.clone()
    };
    (
        keep(last_preset_id),
        recent.map(|list| list.iter().map(kept).collect()),
    )
}

/// One space where there were several.
pub fn single_spaced(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for word in text.split(is_space).filter(|word| !word.is_empty()) {
        if !out.is_empty() {
            out.push(' ');
        }
        out.push_str(word);
    }
    out
}

/// A task short enough for a line of a menu.
pub fn short_task(task: &str, max: usize) -> String {
    let clean = single_spaced(task);
    if length(&clean) > max {
        format!("{}…", trim_end(cut(&clean, max.saturating_sub(1))))
    } else {
        clean
    }
}
