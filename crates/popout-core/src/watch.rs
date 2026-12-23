//! What a check remembers from the one before: whether the PC slept, and which window the Instant
//! Shield just put away. Waiting for the system and drawing are the app's part.
use crate::engine::{evaluate_tick, skip_unobserved_time, EngineOutput, ShieldIntercept};
use crate::title::EdgeProfiles;
use crate::types::{ActiveWindow, BrainEvent, Session, Settings};
use crate::zone::Zone;
use serde::Serialize;

/// The same blocked window is not minimized again within this time: the system reports it twice.
pub const INTERCEPT_REPEAT_MS: f64 = 2_500.0;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Watch {
    slept: bool,
    last_intercept: Option<(String, f64)>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Check {
    /// The session as the check found it, without the time asleep.
    pub before: Session,
    pub out: EngineOutput,
    /// Put the window of `out.shield_intercept` away now.
    pub enforce: bool,
}

impl Watch {
    /// The PC is going to sleep: the next check skips the time until it runs.
    pub fn mark_asleep(&mut self) {
        self.slept = true;
    }

    pub fn reset_for_new_session(&mut self) {
        *self = Watch::default();
    }

    pub fn check(
        &mut self,
        session: &Session,
        settings: &Settings,
        win: Option<&ActiveWindow>,
        now: f64,
        zone: &Zone,
        profiles: &mut EdgeProfiles,
    ) -> Option<Check> {
        if session.done {
            return None;
        }
        let slept = std::mem::take(&mut self.slept);
        let before = if slept {
            skip_unobserved_time(session, now)
        } else {
            session.clone()
        };
        let out = evaluate_tick(&before, settings, win, now, zone, profiles);
        if out.record_allowed {
            self.last_intercept = None;
        }
        let enforce = out
            .shield_intercept
            .as_ref()
            .is_some_and(|intercept| self.should_enforce(intercept, now));
        Some(Check {
            before,
            out,
            enforce,
        })
    }

    fn should_enforce(&mut self, intercept: &ShieldIntercept, now: f64) -> bool {
        let key = format!(
            "{}|{}",
            intercept.process_name.to_lowercase(),
            intercept.target.to_lowercase()
        );
        if self
            .last_intercept
            .as_ref()
            .is_some_and(|(last, at)| *last == key && now - at <= INTERCEPT_REPEAT_MS)
        {
            return false;
        }
        self.last_intercept = Some((key, now));
        true
    }
}

/// The window was put away: counts it, and what the pet says about it.
pub fn count_shield_block(session: &Session, intercept: &ShieldIntercept) -> (Session, BrainEvent) {
    let mut s = session.clone();
    s.shield_blocks = Some(s.shield_blocks.unwrap_or(0.0) + 1.0);
    let event = BrainEvent::Blocked {
        target: intercept.target.clone(),
        task: s.task.clone(),
    };
    (s, event)
}
