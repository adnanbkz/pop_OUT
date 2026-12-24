//! The saved statistics: 60 days of numbers, and nothing that says what was on the screen.
use crate::counts::Counts;
use crate::engine::checkpoint_session;
use crate::js::{number, round};
use crate::matching::{is_safe_detour_label, OTHER_LEGACY_KEY};
use crate::title::normalize_entry;
use crate::types::{DailyStat, Preset, Session, Settings};
use crate::zone::Zone;
use serde::Serialize;
use std::cmp::Ordering;

pub const HISTORY_DAYS: usize = 60;
const MINUTE: f64 = 60_000.0;
/// A shorter unfinished session is a misclick or a test, not a line in the statistics.
const MIN_SAVED_FOCUS_MS: f64 = 15_000.0;

/// Older versions counted an unknown tab under its page title. Keeps the names that are safe or on
/// the user's lists, and folds the rest into one "other".
pub fn scrub_legacy_distractions(history: &[DailyStat], presets: &[Preset]) -> Vec<DailyStat> {
    let lists = |p: &Preset| [p.apps.as_slice(), &p.browser_keywords, &p.blocked_keywords].concat();
    let listed: Vec<String> = presets
        .iter()
        .flat_map(lists)
        .map(|entry| normalize_entry(&entry))
        .collect();
    let scrub = |day: &DailyStat| {
        let mut distractions = Counts::default();
        for (name, count) in day.distractions.iter() {
            let is_safe = is_safe_detour_label(name) || listed.contains(&normalize_entry(name));
            distractions.add(if is_safe { name } else { OTHER_LEGACY_KEY }, count);
        }
        DailyStat {
            distractions,
            ..day.clone()
        }
    };
    history.iter().map(scrub).collect()
}

/// "Reset local history" during a session. The session goes on with its minutes, but nothing it
/// gathered before the reset may reach the new history.
pub fn forget_session_history(
    session: &Session,
    settings: &Settings,
    now: f64,
    zone: &Zone,
) -> Session {
    let mut s = checkpoint_session(session, settings, now, zone);
    s.target_visits = None;
    s.distractions = Counts::default();
    s.focus_by_day = Some(Counts::default());
    s.timeline = Some(Vec::new());
    s.forgotten_focus_ms = Some(s.focused_ms);
    s.forgotten_nudges = Some(s.total_nudges);
    s
}

/// A saved count, never below zero nor above `max`.
fn saved_count(value: Option<f64>, max: f64) -> f64 {
    value.unwrap_or(0.0).max(0.0).min(max.max(0.0))
}

/// The focus a session adds to the statistics. What the app says was saved comes from here too, so
/// the two always agree.
pub fn focus_for_history_ms(session: &Session, completed: bool) -> f64 {
    let focused = session.focused_ms - saved_count(session.forgotten_focus_ms, session.focused_ms);
    if focused < MIN_SAVED_FOCUS_MS && !completed {
        0.0
    } else {
        focused
    }
}

/// The part of `focus_for_history_ms` that belongs to `day`, the one the session ended on.
pub fn focus_on_day_ms(session: &Session, completed: bool, day: &str) -> f64 {
    let by_day = session.focus_by_day.iter().flat_map(Counts::iter);
    let before: f64 = by_day
        .filter(|(date, _)| *date != day)
        .map(|(_, ms)| ms)
        .sum();
    (focus_for_history_ms(session, completed) - before).max(0.0)
}

pub fn merge_session_into_history(
    history: &[DailyStat],
    session: &Session,
    completed: bool,
    now: f64,
    zone: &Zone,
) -> Vec<DailyStat> {
    let focused = focus_for_history_ms(session, completed);
    let mut days = history.to_vec();
    if focused == 0.0 && !completed {
        return days;
    }
    let today = zone.date_key(now);

    // Focus goes to the day it happened on. What was not tracked by day (sessions saved by older
    // versions) goes to the day the session ended.
    let mut by_day = session.focus_by_day.clone().unwrap_or_default();
    let tracked: f64 = by_day.iter().map(|(_, ms)| ms).sum();
    if focused > tracked {
        by_day.add(&today, focused - tracked);
    }
    for (day, ms) in by_day.iter().filter(|&(_, ms)| ms > 0.0) {
        day_of(&mut days, day).focused_ms += ms;
    }

    let last = day_of(&mut days, &today);
    if completed {
        last.sessions_completed += 1.0;
    }
    last.nudges +=
        session.total_nudges - saved_count(session.forgotten_nudges, session.total_nudges);
    for (name, count) in session.distractions.iter() {
        last.distractions.add(name, count);
    }
    days.sort_by(|a, b| a.date.cmp(&b.date));
    days.split_off(days.len().saturating_sub(HISTORY_DAYS))
}

/// The line of this day, added when there is none.
fn day_of<'a>(days: &'a mut Vec<DailyStat>, date: &str) -> &'a mut DailyStat {
    let at = days
        .iter()
        .position(|day| day.date == date)
        .unwrap_or_else(|| {
            days.push(DailyStat {
                date: date.to_string(),
                ..DailyStat::default()
            });
            days.len() - 1
        });
    &mut days[at]
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WeekDay {
    pub date: String,
    /// MM-DD
    pub label: String,
    #[serde(serialize_with = "number")]
    pub minutes: f64,
    pub is_today: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct DetourCount {
    pub name: String,
    #[serde(serialize_with = "number")]
    pub count: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Insights {
    #[serde(serialize_with = "number")]
    pub today_min: f64,
    #[serde(serialize_with = "number")]
    pub week_min: f64,
    #[serde(serialize_with = "number")]
    pub streak_days: f64,
    #[serde(serialize_with = "number")]
    pub sessions_done: f64,
    pub last7_days: Vec<WeekDay>,
    pub top_distractions: Vec<DetourCount>,
}

/// The line of a day; if a damaged file has it twice, the last one.
pub fn find_day<'a>(history: &'a [DailyStat], date: &str) -> Option<&'a DailyStat> {
    history.iter().rev().find(|day| day.date == date)
}

pub fn compute_insights(history: &[DailyStat], now: f64, zone: &Zone) -> Insights {
    let minutes_of =
        |day: Option<&DailyStat>| round(day.map_or(0.0, |day| day.focused_ms) / MINUTE);
    let minutes_ago =
        |days: usize| minutes_of(find_day(history, &zone.date_key_days_ago(now, days as f64)));

    let mut week_min = 0.0;
    let mut sessions_done = 0.0;
    let mut detours = Counts::default();
    let mut last7_days = Vec::new();
    for days_ago in (0..7).rev() {
        let date = zone.date_key_days_ago(now, f64::from(days_ago));
        let day = find_day(history, &date);
        let minutes = minutes_of(day);
        week_min += minutes;
        if let Some(day) = day {
            sessions_done += day.sessions_completed;
            for (name, count) in day.distractions.iter() {
                detours.add(name, count);
            }
        }
        let label = date.get(5..).unwrap_or_default().to_string();
        last7_days.push(WeekDay {
            date,
            label,
            minutes,
            is_today: days_ago == 0,
        });
    }

    // Today may still be empty: the row goes on if yesterday had focus.
    let from = if minutes_ago(0) > 0.0 { 0 } else { 1 };
    let streak_days = (from..HISTORY_DAYS)
        .take_while(|&days| minutes_ago(days) > 0.0)
        .count() as f64;

    let today_min = minutes_of(find_day(history, &zone.date_key(now)));
    let top_distractions = top_five(&detours);
    Insights {
        today_min,
        week_min,
        streak_days,
        sessions_done,
        last7_days,
        top_distractions,
    }
}

/// The most frequent detours. Tied, the first one goes first.
pub fn top_five(detours: &Counts) -> Vec<DetourCount> {
    let mut top: Vec<_> = detours
        .iter()
        .map(|(name, count)| DetourCount {
            name: name.to_string(),
            count,
        })
        .collect();
    top.sort_by(|a, b| b.count.partial_cmp(&a.count).unwrap_or(Ordering::Equal));
    top.truncate(5);
    top
}
