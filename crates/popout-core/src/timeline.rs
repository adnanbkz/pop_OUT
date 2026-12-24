//! How the session went, as a thin coloured bar on the last screen. Only a status and a length for
//! each stretch: no apps and no titles.
use crate::counts::Counts;
use crate::js::{number, round};
use crate::raw::Raw;
use crate::types::{segment_from_raw, Segment, Status};
use serde::Serialize;

pub const TIMELINE_LIMIT: usize = 200;

/// Adds time at the end, joined to the last stretch when the status is the same.
pub fn add_to_timeline(list: &mut Vec<Segment>, status: Status, ms: f64) {
    if ms.is_nan() || ms <= 0.0 {
        return;
    }
    join(list, Segment { status, ms });
    if list.len() > TIMELINE_LIMIT {
        halve(list);
    }
}

fn join(list: &mut Vec<Segment>, next: Segment) {
    match list.last_mut() {
        Some(last) if last.status == next.status => last.ms += next.ms,
        _ => list.push(next),
    }
}

/// A long, choppy session: joins the stretches two by two, each pair under the status it spent
/// longer in. The bar keeps its shape and only slivers too thin to see are lost.
fn halve(list: &mut Vec<Segment>) {
    let mut out = Vec::with_capacity(list.len() / 2 + 1);
    for pair in list.chunks(2) {
        let merged = match *pair {
            [a, b] => Segment {
                status: if b.ms > a.ms { b.status } else { a.status },
                ms: a.ms + b.ms,
            },
            [a, ..] => a,
            [] => continue,
        };
        join(&mut out, merged);
    }
    *list = out;
}

/// A saved timeline, keeping only what is well formed.
pub fn clean_timeline(raw: &Raw) -> Vec<Segment> {
    let mut out = Vec::new();
    for segment in raw.items(segment_from_raw) {
        add_to_timeline(&mut out, segment.status, segment.ms);
    }
    out
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum RecapKind {
    Focus,
    Drift,
    /// Breaks, time away and everything in between.
    Away,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct RecapPart {
    pub kind: RecapKind,
    #[serde(serialize_with = "number")]
    pub ms: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Recap {
    pub parts: Vec<RecapPart>,
    /// Whole percentages that add up to 100.
    #[serde(serialize_with = "number")]
    pub focus_pct: f64,
    #[serde(serialize_with = "number")]
    pub drift_pct: f64,
    #[serde(serialize_with = "number")]
    pub away_pct: f64,
}

pub fn recap_kind(status: Status) -> RecapKind {
    match status {
        Status::Focus => RecapKind::Focus,
        Status::Distracted => RecapKind::Drift,
        _ => RecapKind::Away,
    }
}

pub fn recap_of(timeline: &[Segment]) -> Option<Recap> {
    let mut parts: Vec<RecapPart> = Vec::new();
    let (mut focus, mut drift, mut away) = (0.0, 0.0, 0.0);
    for segment in timeline.iter().filter(|segment| segment.ms > 0.0) {
        let kind = recap_kind(segment.status);
        *match kind {
            RecapKind::Focus => &mut focus,
            RecapKind::Drift => &mut drift,
            RecapKind::Away => &mut away,
        } += segment.ms;
        match parts.last_mut() {
            Some(last) if last.kind == kind => last.ms += segment.ms,
            _ => parts.push(RecapPart {
                kind,
                ms: segment.ms,
            }),
        }
    }
    let total = focus + drift + away;
    if total <= 0.0 {
        return None;
    }
    // Under half a percent is too thin to see: it joins its neighbour.
    let is_sliver = |ms: f64| ms / total < 0.005;
    let mut visible: Vec<RecapPart> = Vec::new();
    for part in parts {
        match visible.last_mut() {
            Some(last) if is_sliver(part.ms) || last.kind == part.kind => last.ms += part.ms,
            Some(last) if is_sliver(last.ms) => {
                *last = RecapPart {
                    kind: part.kind,
                    ms: last.ms + part.ms,
                }
            }
            _ => visible.push(part),
        }
    }
    let drift_pct = round(drift / total * 100.0);
    let away_pct = round(away / total * 100.0);
    let focus_pct = (100.0 - drift_pct - away_pct).max(0.0);
    Some(Recap {
        parts: visible,
        focus_pct,
        drift_pct,
        away_pct,
    })
}

/// The detour visited most often. Tied, the first one.
pub fn top_detour(distractions: &Counts) -> Option<String> {
    let mut best = None;
    let mut most = 0.0;
    for (name, count) in distractions.iter() {
        if count > most {
            best = Some(name.to_string());
            most = count;
        }
    }
    best
}
