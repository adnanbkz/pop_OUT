//! When a bubble may show: not over a presentation, a game or a break.
use crate::types::{BrainEvent, Session, Settings, Status};
use serde::Serialize;

/// Keep the copy of the nudge in the main window? Only while the user is still off track, or
/// between windows.
pub fn keep_nudge_mirror(session: Option<&Session>) -> bool {
    session.is_some_and(|s| !s.done && matches!(s.status, Status::Distracted | Status::Neutral))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BubblePlan {
    pub show: bool,
    /// Keep it for the next focused moment.
    pub hold: bool,
    /// The pet may walk to the middle of the screen first.
    pub allow_walk: bool,
}

/// Bubbles worth asking the system about before they show.
pub fn needs_busy_check(kind: &str, wants_walk: bool) -> bool {
    wants_walk || matches!(kind, "milestone" | "motivate" | "back" | "pauseReminder")
}

/// During a presentation or a game good news and the question about a pause wait, "welcome back" is
/// skipped (it would be stale later), and nudges show without the walk.
pub fn plan_bubble(kind: &str, busy: bool, user_asked: bool) -> BubblePlan {
    let plan = |show, hold, allow_walk| BubblePlan {
        show,
        hold,
        allow_walk,
    };
    if user_asked || !busy {
        return plan(true, false, true);
    }
    match kind {
        "milestone" | "motivate" | "pauseReminder" => plan(false, true, false),
        "back" => plan(false, false, false),
        _ => plan(true, false, false),
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct HeldRelease {
    /// Show this now, brought up to date.
    pub show: Option<BrainEvent>,
    pub keep: bool,
}

/// A bubble that waited: shown while focus is counted, kept while the user is elsewhere, dropped
/// when the session is over. The question about a pause only makes sense during that pause.
pub fn release_held(held: Option<BrainEvent>, session: Option<&Session>) -> HeldRelease {
    let (Some(held), Some(session)) = (held, session.filter(|s| !s.done)) else {
        return HeldRelease {
            show: None,
            keep: false,
        };
    };
    if matches!(held, BrainEvent::PauseReminder { .. }) {
        let still_paused = session.status == Status::Paused;
        return HeldRelease {
            show: still_paused.then_some(held),
            keep: false,
        };
    }
    if session.status != Status::Focus {
        return HeldRelease {
            show: None,
            keep: true,
        };
    }
    let show = match held {
        // "12 min left" was true when it was held.
        BrainEvent::Milestone { percent, task, .. } => BrainEvent::Milestone {
            percent,
            left_min: left_min(session),
            task,
        },
        other => other,
    };
    HeldRelease {
        show: Some(show),
        keep: false,
    }
}

/// Whole minutes left to the goal, at least one.
pub fn left_min(session: &Session) -> f64 {
    ((session.goal_min * 60_000.0 - session.focused_ms) / 60_000.0)
        .ceil()
        .max(1.0)
}

/// Run the timer of cheerful lines? Only during a session that is running. A short neutral stop
/// (Alt-Tab, the taskbar) keeps it.
pub fn wants_motivation_timer(settings: &Settings, session: Option<&Session>) -> bool {
    settings.desktop_pet_enabled
        && settings.motivation_interval_min > 0.0
        && session.is_some_and(|s| !s.done && matches!(s.status, Status::Focus | Status::Neutral))
}

pub fn may_show_scheduled_motivation(settings: &Settings, session: Option<&Session>) -> bool {
    wants_motivation_timer(settings, session) && session.is_some_and(|s| s.status == Status::Focus)
}
