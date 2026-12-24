//! The focus session: what counts as focus, when the pet comes, and when to look again. A session
//! goes in with the window in front and the time, and a new session comes out with what happened.
use crate::counts::Counts;
use crate::js::{number, round, trim, MAX_SAFE_INTEGER};
use crate::matching::{
    evaluate_active_window, is_browser_process, is_safe_detour_label, Verdict, WindowEvaluation,
    OTHER_LEGACY_KEY,
};
use crate::moments::left_min;
use crate::raw::Raw;
use crate::shield::is_protected_process;
use crate::timeline::{add_to_timeline, clean_timeline};
use crate::title::EdgeProfiles;
use crate::tone::{
    is_soft_nudge, is_unlisted_detour, max_nudges, ms_until_pause_reminder, UNLISTED_GRACE,
};
use crate::types::{
    ActiveWindow, BlockMode, BrainEvent, Lang, Preset, Session, Settings, Status, Tone,
};
use crate::zone::Zone;
use serde::Serialize;

const MINUTE: f64 = 60_000.0;
pub const DEFAULT_IDLE_MINUTES: f64 = 5.0;
/// Real work needed to end a detour. Less is a peek at the work window between two distractions.
pub const BACK_ON_TRACK_MS: f64 = 20_000.0;
/// Unanswered nudges in one detour before the pet stops asking and waits.
pub const MAX_NUDGES: f64 = 3.0;
/// After a hop, the new window gets this long before a nudge that was already due.
const HOP_SETTLE_MS: f64 = 5_000.0;
/// A break that ended longer ago than this (the PC slept through it) gets no "break's over".
const BREAK_OVER_FRESH_MS: f64 = 120_000.0;
/// Checks while nobody is there: typing in the same window tells us nothing, so we look now and
/// then, less and less often.
pub const IDLE_RECHECK_MS: [f64; 3] = [30_000.0, 60_000.0, 120_000.0];
/// A session saved less than this ago is picked up at the next launch.
pub const RESUME_WINDOW_MS: f64 = 60.0 * MINUTE;

pub fn default_settings(lang: Lang) -> Settings {
    Settings {
        lang,
        presets: crate::matching::default_presets(lang),
        tone: Some(Tone::Normal),
        ..Settings::from_raw(&Raw::Null)
    }
}

/// A blocked window to minimize.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShieldIntercept {
    pub process_name: String,
    pub target: String,
    pub is_browser: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineOutput {
    pub session: Session,
    pub events: Vec<BrainEvent>,
    pub just_completed: bool,
    pub shield_intercept: Option<ShieldIntercept>,
    /// Remember this window as the one to go back to.
    pub record_allowed: bool,
}

pub fn create_session(
    preset_id: &str,
    task: &str,
    goal_min: f64,
    now: f64,
    preset: Option<&Preset>,
    task_id: Option<&str>,
) -> Session {
    let task = trim(task);
    let snapshot = preset.map(|preset| Preset {
        blocked_ips: Some(preset.blocked_ips.clone().unwrap_or_default()),
        ..preset.clone()
    });
    Session {
        preset_id: preset_id.to_string(),
        task_id: task_id.map(str::to_string),
        task: if task.is_empty() { "…" } else { task }.to_string(),
        goal_min: round(goal_min).clamp(1.0, 600.0),
        focused_ms: 0.0,
        distracted_ms: 0.0,
        status: Status::Neutral,
        since: now,
        last_tick: now,
        started_at: now,
        current_target: String::new(),
        current_process: String::new(),
        current_title: String::new(),
        distractions: Counts::default(),
        target_visits: None,
        shield_blocks: Some(0.0),
        temp_allowed: Vec::new(),
        streak_nudges: 0.0,
        total_nudges: 0.0,
        last_nudge_at: None,
        last_milestone: 0.0,
        paused_until: None,
        done: false,
        preset_snapshot: snapshot,
        idle_checks: None,
        pause_reminded: None,
        pending_back: None,
        drift_ms: None,
        on_task_ms: None,
        detour_blocked: None,
        last_detour: None,
        focus_by_day: None,
        timeline: None,
        network_block_on: None,
        forgotten_focus_ms: None,
        forgotten_nudges: None,
    }
}

/// The detour is over: the next distraction starts again with the full grace period.
fn end_detour(session: &mut Session) {
    session.drift_ms = Some(0.0);
    session.on_task_ms = Some(0.0);
    session.detour_blocked = None;
    session.last_detour = None;
    session.streak_nudges = 0.0;
    session.last_nudge_at = None;
}

/// A pause without an end is saved as the largest whole number JavaScript has; anything near it
/// means the same.
pub fn is_endless(paused_until: Option<f64>) -> bool {
    paused_until.is_some_and(|until| until >= MAX_SAFE_INTEGER / 2.0)
}

/// `minutes`: None (or 0) for a pause without an end.
pub fn pause_session(
    session: &Session,
    minutes: Option<f64>,
    now: f64,
    idle_minutes: f64,
    zone: &Zone,
) -> Session {
    let mut s = session.clone();
    bank_time(&mut s, now, 0.0, idle_minutes, zone);
    s.status = Status::Paused;
    s.since = now;
    s.paused_until = Some(
        minutes
            .filter(|&m| m != 0.0)
            .map_or(MAX_SAFE_INTEGER, |m| now + m * MINUTE),
    );
    s.pause_reminded = None;
    end_detour(&mut s);
    s
}

pub fn resume_session(session: &Session, now: f64) -> Session {
    let mut s = session.clone();
    // A pause never counts, but the bar at the end shows it as a break.
    if s.status == Status::Paused {
        add_to_timeline(
            s.timeline.get_or_insert_default(),
            Status::Paused,
            now - s.last_tick,
        );
    }
    s.paused_until = None;
    s.last_tick = now;
    s.status = Status::Neutral;
    s.since = now;
    s
}

pub fn allow_target_in_session(session: &Session, target: &str) -> Session {
    let mut s = session.clone();
    let clean = trim(target);
    let is_known = || {
        s.temp_allowed
            .iter()
            .any(|known| known.to_lowercase() == clean.to_lowercase())
    };
    if !clean.is_empty() && !is_known() {
        s.temp_allowed.push(clean.to_string());
    }
    s
}

/// Time without input that counts as "nobody there". Never more than half the session, or a short
/// one could reach its goal with an empty chair.
pub fn idle_threshold_ms(session: &Session, settings: &Settings) -> f64 {
    let half = (session.goal_min * 30_000.0).max(MINUTE);
    (settings.idle_minutes.max(1.0) * MINUTE).min(half)
}

/// The longest time between two checks that can still be watched activity. A check is always
/// planned within `idle_minutes`, so a longer gap means the PC slept. The extra 90 s is for timers
/// that fire late.
pub fn max_observed_gap_ms(idle_minutes: f64) -> f64 {
    idle_minutes.max(1.0) * MINUTE + 90_000.0
}

/// Counts the time since the last check under the status the session had.
fn bank_time(s: &mut Session, now: f64, inactive_ms: f64, idle_minutes: f64, zone: &Zone) {
    let whole = (now - s.last_tick).max(0.0);
    let active = (whole - inactive_ms.max(0.0)).max(0.0);
    let start = s.last_tick;
    s.last_tick = now;
    if active > max_observed_gap_ms(idle_minutes) {
        // Nobody saw that time, so none of it counts. A pause is different: however long it was,
        // the user chose it, and the bar shows it as a break.
        if s.status == Status::Paused {
            add_to_timeline(s.timeline.get_or_insert_default(), Status::Paused, whole);
        }
        return;
    }
    let timeline = s.timeline.get_or_insert_default();
    if s.status == Status::Paused {
        add_to_timeline(timeline, Status::Paused, whole);
    } else {
        add_to_timeline(timeline, s.status, active);
        add_to_timeline(timeline, Status::Idle, whole - active);
    }
    if s.status == Status::Focus {
        s.on_task_ms = Some(s.on_task_ms.unwrap_or(0.0) + active);
        credit_focus(s, start, active, zone);
        return;
    }
    let distracted = if s.status == Status::Distracted {
        active
    } else {
        0.0
    };
    s.distracted_ms += distracted;
    s.drift_ms = Some(s.drift_ms.unwrap_or(0.0) + distracted);
}

/// Adds focus that began at `start`, never past the goal, and files it under its local days.
fn credit_focus(s: &mut Session, start: f64, ms: f64, zone: &Zone) {
    let credit = ms
        .max(0.0)
        .min((s.goal_min * MINUTE - s.focused_ms).max(0.0));
    if credit <= 0.0 {
        return;
    }
    let by_day = s.focus_by_day.get_or_insert_default();
    for (day, part) in zone.split_across_days(start, credit) {
        by_day.add(&day, part);
    }
    s.focused_ms += credit;
}

/// Looks at the window in front and moves the session on to `now`.
pub fn evaluate_tick(
    session: &Session,
    settings: &Settings,
    win: Option<&ActiveWindow>,
    now: f64,
    zone: &Zone,
    profiles: &mut EdgeProfiles,
) -> EngineOutput {
    advance(session, settings, win, now, zone, |s, win| {
        // Edits to the preset apply at once. If it was deleted, the copy from the start is used.
        let live = settings
            .presets
            .iter()
            .find(|preset| preset.id == s.preset_id);
        let preset = live.or(s.preset_snapshot.as_ref())?;
        Some(evaluate_active_window(
            win,
            preset,
            &s.temp_allowed,
            profiles,
        ))
    })
}

/// The same for a system with its own way to tell work from distraction. Phones know apps by their
/// package, not by an .exe and a title: they pass the verdict, and the rest of the rules are these.
pub fn evaluate_tick_with_verdict(
    session: &Session,
    settings: &Settings,
    win: Option<&ActiveWindow>,
    verdict: &WindowEvaluation,
    now: f64,
    zone: &Zone,
) -> EngineOutput {
    advance(session, settings, win, now, zone, |_, _| {
        Some(verdict.clone())
    })
}

fn advance(
    before: &Session,
    settings: &Settings,
    win: Option<&ActiveWindow>,
    now: f64,
    zone: &Zone,
    look: impl FnOnce(&Session, &ActiveWindow) -> Option<WindowEvaluation>,
) -> EngineOutput {
    let mut s = before.clone();
    let mut events = Vec::new();
    if s.done {
        return EngineOutput {
            session: s,
            events,
            just_completed: false,
            shield_intercept: None,
            record_allowed: false,
        };
    }

    let threshold_sec = idle_threshold_ms(&s, settings) / 1000.0;
    let is_away = win.is_some_and(|win| win.idle_seconds >= threshold_sec);
    let idle_ms = win.map_or(0.0, |win| win.idle_seconds * 1000.0);
    bank_time(
        &mut s,
        now,
        if is_away { idle_ms } else { 0.0 },
        settings.idle_minutes,
        zone,
    );

    let break_ended_at = s.paused_until.filter(|&until| until <= now);
    if break_ended_at.is_some() {
        s.paused_until = None;
    }

    let is_paused = s.paused_until.is_some();
    let seen = if is_paused || is_away {
        None
    } else {
        win.and_then(|win| look(&s, win))
    };
    let next = match &seen {
        _ if is_paused => Status::Paused,
        _ if is_away => Status::Idle,
        Some(seen) if seen.verdict == Verdict::Focus => Status::Focus,
        Some(seen) if seen.verdict == Verdict::Distracted => Status::Distracted,
        _ => Status::Neutral,
    };
    let is_blocked = seen.as_ref().is_some_and(|seen| seen.explicitly_blocked);
    let stats_key = seen
        .as_ref()
        .map(|seen| seen.stats_key.clone())
        .unwrap_or_default();
    let target = seen.map_or_else(|| s.current_target.clone(), |seen| seen.target);

    let program = win.map_or("", |win| win.process_name.as_str());
    let can_block = is_blocked && settings.block_mode != BlockMode::Nudge && !program.is_empty();
    let shield_intercept = (can_block && !is_protected_process(program)).then(|| ShieldIntercept {
        process_name: program.to_string(),
        target: target.clone(),
        is_browser: is_browser_process(program),
    });
    let record_allowed =
        next == Status::Focus && !program.is_empty() && win.is_some_and(|win| !win.is_self);

    let previous = s.status;
    // Back from being away: nothing was counted meanwhile, but the user has been active since
    // their last input.
    if previous == Status::Idle && next == Status::Focus {
        let active_ms = idle_ms.min(now - before.last_tick);
        credit_focus(&mut s, now - active_ms, active_ms, zone);
    }
    let still_away = next == Status::Idle && previous == Status::Idle;
    s.idle_checks = Some(if still_away {
        s.idle_checks.unwrap_or(0.0) + 1.0
    } else {
        0.0
    });

    let hopped = next == Status::Distracted && target != s.current_target;
    if next != previous || hopped {
        // Going from one distraction to the next, also through Alt-Tab or a glance at the work
        // window, is one detour. Only real work or time away ends it.
        if s.on_task_ms.unwrap_or(0.0) >= BACK_ON_TRACK_MS || next == Status::Idle {
            end_detour(&mut s);
        }
        s.since = now;
        if next == Status::Distracted {
            s.on_task_ms = Some(0.0);
            if s.last_detour.as_ref() != Some(&target) {
                s.last_detour = Some(target.clone());
                // Saved under a name that never comes from a title; "N times" counts the exact page.
                let key = if stats_key.is_empty() {
                    OTHER_LEGACY_KEY
                } else {
                    &stats_key
                };
                s.distractions.add(key, 1.0);
                s.target_visits.get_or_insert_default().add(&target, 1.0);
            }
        }
        if next == Status::Focus {
            s.last_detour = None;
            if s.pending_back == Some(true) {
                events.push(BrainEvent::Back {
                    task: s.task.clone(),
                    left_min: left_min(&s),
                });
                s.pending_back = Some(false);
            }
        }
    }
    if is_blocked && settings.tone.is_some() {
        s.detour_blocked = Some(true);
    }

    s.status = next;
    s.current_target = target;
    if let Some(win) = win {
        s.current_process.clone_from(&win.process_name);
        s.current_title.clone_from(&win.window_title);
    }

    // "Break's over", unless "welcome back" was just said, nobody is there or it is old news.
    let is_fresh = break_ended_at.is_some_and(|ended| now - ended <= BREAK_OVER_FRESH_MS);
    if is_fresh && next != Status::Idle && events.is_empty() {
        events.push(BrainEvent::BreakOver {
            task: s.task.clone(),
            left_min: left_min(&s),
        });
    }

    // A pause that was probably forgotten: one question, and only to someone who is there.
    let is_there = win.is_some() && !is_away;
    if next == Status::Paused
        && is_there
        && ms_until_pause_reminder(&s, settings, now).is_some_and(|ms| ms <= 0.0)
    {
        let minutes = crate::tone::PAUSE_REMINDER_MS / MINUTE;
        events.push(BrainEvent::PauseReminder {
            task: s.task.clone(),
            minutes,
        });
        s.pause_reminded = Some(true);
    }

    if ms_until_nudge(&s, settings, now).is_some_and(|ms| ms <= 0.0) {
        events.push(BrainEvent::Distracted {
            target: s.current_target.clone(),
            task: s.task.clone(),
            streak_nudges: s.streak_nudges,
            visits: s
                .target_visits
                .as_ref()
                .and_then(|visits| visits.get(&s.current_target))
                .unwrap_or(1.0),
            focused_min: (s.focused_ms / MINUTE).floor(),
            soft: is_soft_nudge(&s, settings),
        });
        s.streak_nudges += 1.0;
        s.total_nudges += 1.0;
        s.last_nudge_at = Some(now);
        s.pending_back = Some(true);
    }

    let goal_ms = s.goal_min * MINUTE;
    let just_completed = s.focused_ms >= goal_ms;
    let quarter = (s.focused_ms / goal_ms * 4.0).floor();
    if just_completed {
        s.done = true;
        events.push(BrainEvent::Done {
            task: s.task.clone(),
            goal_min: s.goal_min,
        });
    } else if quarter > s.last_milestone && s.status == Status::Focus {
        s.last_milestone = quarter;
        events.push(BrainEvent::Milestone {
            percent: quarter * 25.0,
            left_min: left_min(&s),
            task: s.task.clone(),
        });
    }

    EngineOutput {
        session: s,
        events,
        just_completed,
        // The goal is reached: what the person opens now is their own business.
        shield_intercept: shield_intercept.filter(|_| !just_completed),
        record_allowed,
    }
}

/// Time until the next nudge (below zero when it is late), or None when none is coming.
fn ms_until_nudge(s: &Session, settings: &Settings, now: f64) -> Option<f64> {
    if s.done || s.status != Status::Distracted || s.streak_nudges >= max_nudges(settings) {
        return None;
    }
    let Some(last_nudge_at) = s.last_nudge_at else {
        let times = if is_unlisted_detour(s, settings) {
            UNLISTED_GRACE
        } else {
            1.0
        };
        let grace_ms = settings.grace_seconds.max(5.0) * 1000.0 * times;
        return Some(grace_ms - s.drift_ms.unwrap_or(0.0) - (now - s.last_tick).max(0.0));
    };
    let repeat_ms = settings.nudge_repeat_seconds.max(15.0) * 1000.0;
    Some((last_nudge_at + repeat_ms).max(s.since + HOP_SETTLE_MS) - now)
}

/// Whole seconds until the pet comes, for the countdown on screen.
pub fn seconds_until_nudge(session: &Session, settings: &Settings, now: f64) -> Option<f64> {
    ms_until_nudge(session, settings, now).map(|ms| (ms / 1000.0).ceil().max(0.0))
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduledDeadline {
    #[serde(serialize_with = "number")]
    pub delay_ms: f64,
    /// Ask the system how long nobody has touched it, instead of trusting the last window event.
    pub check_idle: bool,
}

/// When to look again, so the app never has to look all the time. None: nothing will happen until
/// the user does something.
pub fn next_deadline_ms(
    session: &Session,
    settings: &Settings,
    win: Option<&ActiveWindow>,
    now: f64,
) -> Option<ScheduledDeadline> {
    let soon = |ms: f64| ms.max(250.0);
    let check = |delay_ms: f64| {
        Some(ScheduledDeadline {
            delay_ms,
            check_idle: true,
        })
    };
    if session.done {
        return None;
    }
    let idle_ms = win.map_or(0.0, |win| win.idle_seconds * 1000.0).max(0.0);
    let to_idle = (idle_threshold_ms(session, settings) - idle_ms).max(1_000.0);
    match session.status {
        Status::Paused if session.paused_until.is_none() => None,
        Status::Paused if is_endless(session.paused_until) => {
            let wait = ms_until_pause_reminder(session, settings, now)?;
            // Due, but nobody is there: the next check comes when they are back, not on a timer.
            let is_there = win.is_some() && idle_ms < idle_threshold_ms(session, settings);
            if wait > 0.0 || is_there {
                check(soon(wait))
            } else {
                None
            }
        }
        Status::Paused => Some(ScheduledDeadline {
            delay_ms: soon(session.paused_until? - now),
            check_idle: false,
        }),
        // An idle check is always near: it notices who walked away, so an empty chair gets no nudges.
        Status::Distracted => check(match ms_until_nudge(session, settings, now) {
            Some(ms) => soon(ms).min(to_idle),
            None => to_idle,
        }),
        Status::Idle => {
            let step = session.idle_checks.unwrap_or(0.0).max(0.0) as usize;
            check(IDLE_RECHECK_MS[step.min(IDLE_RECHECK_MS.len() - 1)])
        }
        Status::Focus => {
            let goal_ms = session.goal_min * MINUTE;
            let live = live_focused_ms(session, now, settings.idle_minutes);
            let quarter = session.last_milestone + 1.0;
            let milestone_ms = if quarter <= 3.0 {
                goal_ms * quarter / 4.0
            } else {
                goal_ms
            };
            check(
                soon(goal_ms - live)
                    .min(soon(milestone_ms - live))
                    .min(to_idle),
            )
        }
        Status::Neutral => None,
    }
}

/// The focus to show on the clock right now.
pub fn live_focused_ms(session: &Session, now: f64, idle_minutes: f64) -> f64 {
    let goal_ms = session.goal_min * MINUTE;
    if session.done {
        return goal_ms;
    }
    let gap = (now - session.last_tick).max(0.0);
    let counts = session.status == Status::Focus && gap <= max_observed_gap_ms(idle_minutes);
    goal_ms.min(session.focused_ms + if counts { gap } else { 0.0 })
}

/// Counts the time up to `at` without looking at the window: just before the PC sleeps or the app
/// quits.
pub fn checkpoint_session(session: &Session, settings: &Settings, at: f64, zone: &Zone) -> Session {
    let mut s = session.clone();
    if !s.done && at > s.last_tick {
        bank_time(&mut s, at, 0.0, settings.idle_minutes, zone);
    }
    s
}

/// After a sleep: nobody saw the time since the last check, so none of it counts.
pub fn skip_unobserved_time(session: &Session, now: f64) -> Session {
    let mut s = session.clone();
    if !s.done && now > s.last_tick {
        s.last_tick = now;
    }
    s
}

/// The session as it is saved. The active app, site and title stay in memory (a title can be a
/// document or an email), and so does what was allowed by its title.
pub fn session_for_disk(session: &Session, network_block_on: bool) -> Session {
    let mut s = session.clone();
    s.target_visits = None;
    s.last_detour = None;
    s.current_target.clear();
    s.current_process.clear();
    s.current_title.clear();
    // Anything else may be a title, even one that ends in .exe.
    s.temp_allowed.retain(|entry| is_safe_detour_label(entry));
    s.network_block_on = Some(network_block_on);
    s
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct RestoredSession {
    /// Go on with this one.
    pub session: Option<Session>,
    /// Too old to go on with: add it to the statistics.
    pub bank: Option<Session>,
    /// Nothing to go on with or to add: delete the file, so no task name stays on disk.
    pub discard: bool,
}

fn looks_like_session(raw: &Raw) -> bool {
    let is_number = |name: &str| matches!(raw.get(name), Raw::Number(_));
    let is_text = |name: &str| raw.get(name).text().is_some();
    ["presetId", "task", "status"].into_iter().all(is_text)
        && [
            "goalMin",
            "focusedMs",
            "distractedMs",
            "lastTick",
            "startedAt",
        ]
        .into_iter()
        .all(is_number)
        && raw.get("tempAllowed").list().is_some()
        && matches!(raw.get("distractions"), Raw::Object(_) | Raw::List(_))
}

/// What to do with the session of the last run. The time the app was closed never counts.
pub fn restore_session(saved: &Raw, now: f64, last_banked_start: Option<f64>) -> RestoredSession {
    let nothing = RestoredSession {
        discard: !saved.is_null(),
        ..RestoredSession::default()
    };
    let Some(mut s) = Session::from_raw(saved).filter(|s| looks_like_session(saved) && !s.done)
    else {
        return nothing;
    };
    // Already in the statistics: the app stopped before it could delete the file.
    if Some(s.started_at) == last_banked_start {
        return nothing;
    }
    if (now - s.last_tick).abs() > RESUME_WINDOW_MS {
        return RestoredSession {
            bank: Some(s),
            ..RestoredSession::default()
        };
    }
    s.timeline = Some(clean_timeline(saved.get("timeline")));
    if s.status != Status::Paused {
        s.status = Status::Neutral;
    }
    s.since = now;
    s.last_tick = now;
    end_detour(&mut s);
    s.pending_back = Some(false);
    RestoredSession {
        session: Some(s),
        ..RestoredSession::default()
    }
}

/// Focus as a percentage of the time that was focus or distraction.
pub fn focus_score_percent(session: &Session) -> f64 {
    let total = session.focused_ms + session.distracted_ms;
    if total <= 0.0 {
        return 100.0;
    }
    round(session.focused_ms / total * 100.0)
}
