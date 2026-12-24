//! How the pet reminds you, and the rules that came with it in 0.4: twice the grace time for things
//! on no list, and one question about a forgotten pause.
//!
//! They all depend on `Settings.tone` being there. Without it the answers are exactly those of 0.3,
//! which is how the tests compare this library with the TypeScript it replaces.
use crate::engine::{is_endless, MAX_NUDGES};
use crate::raw::Raw;
use crate::types::{Session, Settings, Tone};

/// Something on no list may well be part of the task, so the first nudge waits this many times longer.
pub const UNLISTED_GRACE: f64 = 2.0;
/// Unanswered nudges in one detour in the soft tone.
pub const MAX_NUDGES_SOFT: f64 = 2.0;
/// A pause without an end that lasts this long was probably forgotten.
pub const PAUSE_REMINDER_MS: f64 = 15.0 * 60_000.0;

/// The tone of saved settings. Before 0.4 there was only "walk to the middle of the screen", yes or
/// no: whoever had it on keeps a pet that comes to them.
pub fn tone_of_saved(settings: &Raw) -> Tone {
    let saved = settings.get("tone").text().and_then(Tone::from_text);
    let had_walk = settings.has("walkOnDistraction")
        && settings.get("walkOnDistraction").bool() != Some(false);
    saved.unwrap_or(if had_walk { Tone::Firm } else { Tone::Normal })
}

pub fn max_nudges(settings: &Settings) -> f64 {
    if settings.tone == Some(Tone::Soft) {
        MAX_NUDGES_SOFT
    } else {
        MAX_NUDGES
    }
}

/// This detour has only touched things on no list.
pub fn is_unlisted_detour(session: &Session, settings: &Settings) -> bool {
    settings.tone.is_some() && session.detour_blocked != Some(true)
}

/// Ask instead of telling: always in the soft tone, and in the first nudge about something unlisted.
pub fn is_soft_nudge(session: &Session, settings: &Settings) -> bool {
    let is_first = session.last_nudge_at.is_none();
    settings.tone == Some(Tone::Soft) || (is_first && is_unlisted_detour(session, settings))
}

/// Milliseconds until the question about this pause (zero or less when it is due), or None when
/// there is nothing to ask: the pause ends by itself, or the pet already asked.
pub fn ms_until_pause_reminder(session: &Session, settings: &Settings, now: f64) -> Option<f64> {
    let waits = settings.tone.is_some()
        && is_endless(session.paused_until)
        && session.pause_reminded != Some(true);
    waits.then_some(session.since + PAUSE_REMINDER_MS - now)
}
