//! What the saved days say, a week at a time, and the days in a row. A day counts with one finished
//! session or ten minutes of focus. One missed day between two good ones is forgiven, once every 7
//! days, and today never breaks the row: it is not over. Nothing here says that a row was lost.
use crate::counts::Counts;
use crate::history::{find_day, top_five, DetourCount, HISTORY_DAYS};
use crate::js::{compare, number, round};
use crate::types::DailyStat;
use crate::zone::{day_number_of, Zone};
use serde::Serialize;
use std::cmp::Ordering;

const GOOD_DAY_MS: f64 = 10.0 * 60_000.0;
/// A missed day is forgiven when the one forgiven after it is at least this many days away.
const FORGIVE_EVERY_DAYS: usize = 7;

fn is_good(day: Option<&DailyStat>) -> bool {
    day.is_some_and(|day| day.sessions_completed > 0.0 || day.focused_ms >= GOOD_DAY_MS)
}

/// The row of days, today first.
struct Row {
    good: Vec<bool>,
    forgiven: Vec<bool>,
}

impl Row {
    fn of(history: &[DailyStat], now: f64, zone: &Zone) -> Row {
        // One day more than is shown, to know whether the oldest missed one is between two good ones.
        let good: Vec<bool> = (0..=HISTORY_DAYS + 1)
            .map(|ago| is_good(find_day(history, &zone.date_key_days_ago(now, ago as f64))))
            .collect();
        let mut forgiven = vec![false; good.len()];
        let mut last = None;
        // Not today: it is not missed yet.
        for ago in 1..good.len() - 1 {
            let is_rested = last.is_none_or(|last| ago - last >= FORGIVE_EVERY_DAYS);
            let after = good[ago - 1] || ago == 1;
            if !good[ago] && good[ago + 1] && after && is_rested {
                forgiven[ago] = true;
                last = Some(ago);
            }
        }
        Row { good, forgiven }
    }

    /// Good days up to the first missed one that is not forgiven.
    fn length(&self) -> usize {
        let past = (1..=HISTORY_DAYS).take_while(|&ago| self.good[ago] || self.forgiven[ago]);
        past.filter(|&ago| self.good[ago]).count() + usize::from(self.good[0])
    }
}

pub fn days_in_a_row(history: &[DailyStat], now: f64, zone: &Zone) -> usize {
    Row::of(history, now, zone).length()
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct RowDay {
    pub date: String,
    #[serde(serialize_with = "number")]
    pub minutes: f64,
    #[serde(serialize_with = "number")]
    pub sessions: f64,
    pub good: bool,
    /// Missed, but it does not break the row. It does not add to it either.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub repaired: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Diary {
    /// The same number as `days_in_a_row`.
    pub chain: usize,
    /// The last 60 days, today last.
    pub days: Vec<RowDay>,
}

pub fn compute_diary(history: &[DailyStat], now: f64, zone: &Zone) -> Diary {
    let row = Row::of(history, now, zone);
    let day_ago = |ago: usize| {
        let date = zone.date_key_days_ago(now, ago as f64);
        let saved = find_day(history, &date);
        RowDay {
            minutes: round(saved.map_or(0.0, |day| day.focused_ms) / 60_000.0),
            sessions: saved.map_or(0.0, |day| day.sessions_completed),
            good: row.good[ago],
            repaired: row.forgiven[ago],
            date,
        }
    };
    Diary {
        chain: row.length(),
        days: (0..HISTORY_DAYS).rev().map(day_ago).collect(),
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum When {
    Past,
    Today,
    /// Later this week.
    Future,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct DiaryDay {
    pub date: String,
    #[serde(serialize_with = "number")]
    pub minutes: f64,
    pub when: When,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct DiaryWeek {
    pub days: Vec<DiaryDay>,
    #[serde(serialize_with = "number")]
    pub minutes: f64,
    #[serde(serialize_with = "number")]
    pub sessions: f64,
    /// What took the user away, most frequent first.
    pub detours: Vec<DetourCount>,
    /// There is something saved before this week.
    pub older: bool,
}

/// `first_day`: the day weeks start on, 0 (Sunday) to 6.
pub fn week_of(
    history: &[DailyStat],
    now: f64,
    weeks_ago: f64,
    first_day: f64,
    zone: &Zone,
) -> DiaryWeek {
    let today = zone.date_key(now);
    // 1 January 1970 was a Thursday, day 4.
    let weekday = day_number_of(&today).map_or(0.0, |days| (days + 4).rem_euclid(7) as f64);
    let since_first = (weekday - first_day + 7.0) % 7.0;

    let mut days = Vec::new();
    let mut sessions = 0.0;
    let mut detours = Counts::default();
    for i in 0..7 {
        let date = zone.date_key_days_ago(now, weeks_ago * 7.0 + since_first - f64::from(i));
        let when = match compare(&date, &today) {
            Ordering::Equal => When::Today,
            Ordering::Greater => When::Future,
            Ordering::Less => When::Past,
        };
        let saved = find_day(history, &date);
        if let Some(day) = saved {
            sessions += day.sessions_completed;
            for (name, count) in day.distractions.iter() {
                detours.add(name, count);
            }
        }
        days.push(DiaryDay {
            date,
            minutes: round(saved.map_or(0.0, |day| day.focused_ms) / 60_000.0),
            when,
        });
    }
    DiaryWeek {
        minutes: days.iter().map(|day| day.minutes).sum(),
        sessions,
        detours: top_five(&detours),
        older: history
            .iter()
            .any(|day| compare(&day.date, &days[0].date) == Ordering::Less),
        days,
    }
}
