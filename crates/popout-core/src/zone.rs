//! The user's local calendar. The library has no clock and no time zone of its own: the caller
//! passes how many minutes the local clock is ahead of UTC, and from which moment. With the change
//! of hour in the table, days of 23 and 25 hours come out right.
use crate::raw::Raw;

const DAY_MS: f64 = 86_400_000.0;
/// JavaScript dates end here, about 270,000 years away. Only damaged data gets this far.
const MAX_DATE_MS: f64 = 8.64e15;
/// What JavaScript calls the day of an impossible date. Kept, so both sides file it the same way.
const NO_DATE: &str = "NaN-NaN-NaN";
/// Focus is filed under this many days at most, so a damaged session cannot keep us busy forever.
const MAX_PARTS: usize = 400;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Zone {
    /// (from this moment in ms, minutes ahead of UTC), oldest first. The first also covers before it.
    changes: Vec<(f64, f64)>,
}

impl Zone {
    pub fn new(changes: impl IntoIterator<Item = (f64, f64)>) -> Zone {
        let mut changes: Vec<_> = changes
            .into_iter()
            .filter(|(from, minutes)| from.is_finite() && minutes.abs() <= 1440.0)
            .collect();
        changes.sort_by(|a, b| a.0.total_cmp(&b.0));
        Zone { changes }
    }

    /// `[[fromMs, minutes], ...]`
    pub fn from_raw(raw: &Raw) -> Zone {
        Zone::new(raw.items(|pair| match pair.list()? {
            [from, minutes] => Some((from.number()?, minutes.number()?)),
            _ => None,
        }))
    }

    fn to_local(&self, at: f64) -> f64 {
        let after = self.changes.partition_point(|&(from, _)| from <= at);
        let minutes = self
            .changes
            .get(after.max(1) - 1)
            .map_or(0.0, |&(_, minutes)| minutes);
        at + minutes * 60_000.0
    }

    /// The moment a local time happens. When the clock goes back it happens twice: the first one.
    /// When the clock jumps over it, it is read with the time from before the jump. Same as
    /// JavaScript's `new Date(year, month, day, hour)`.
    fn to_utc(&self, local: f64) -> f64 {
        let mut before = self.changes.first().map_or(0.0, |&(_, minutes)| minutes);
        for (i, &(from, minutes)) in self.changes.iter().enumerate() {
            let at = local - minutes * 60_000.0;
            let until = self
                .changes
                .get(i + 1)
                .map_or(f64::INFINITY, |&(next, _)| next);
            if at < until {
                return if at >= from || i == 0 {
                    at
                } else {
                    local - before * 60_000.0
                };
            }
            before = minutes;
        }
        local - before * 60_000.0
    }

    /// Whole days since 1970 on the local calendar.
    fn day_number(&self, at: f64) -> f64 {
        (self.to_local(at.trunc()) / DAY_MS).floor()
    }

    /// The local day as YYYY-MM-DD.
    pub fn date_key(&self, at: f64) -> String {
        if !is_date(at) {
            return NO_DATE.to_string();
        }
        let (year, month, day) = civil(self.day_number(at) as i64);
        format!("{year}-{month:02}-{day:02}")
    }

    /// The day `days` calendar days before. Not 24 h blocks: some days last 23 or 25 hours.
    pub fn date_key_days_ago(&self, at: f64, days: f64) -> String {
        if !is_date(at) || !is_date(days * DAY_MS) {
            return NO_DATE.to_string();
        }
        // Noon, because a few zones change the clock at midnight and skip it.
        let noon = (self.day_number(at) - days.trunc()) * DAY_MS + DAY_MS / 2.0;
        self.date_key(self.to_utc(noon))
    }

    /// Splits the time from `start` at local midnights: (day, ms) parts.
    pub fn split_across_days(&self, start: f64, ms: f64) -> Vec<(String, f64)> {
        let mut parts = Vec::new();
        let mut cursor = start;
        let mut left = ms.max(0.0);
        while left > 0.0 && is_date(cursor) {
            let midnight = self.to_utc((self.day_number(cursor) + 1.0) * DAY_MS);
            let mut part = left.min((midnight - cursor).max(1.0));
            if parts.len() + 1 >= MAX_PARTS {
                part = left;
            }
            parts.push((self.date_key(cursor), part));
            cursor += part;
            left -= part;
        }
        parts
    }
}

fn is_date(at: f64) -> bool {
    at.abs() <= MAX_DATE_MS
}

/// Year, month and day from the days since 1970 (Howard Hinnant's `civil_from_days`).
fn civil(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    (year, month, doy - (153 * mp + 2) / 5 + 1)
}

/// Days since 1970 of a YYYY-MM-DD text, or None when it is not one.
pub fn day_number_of(key: &str) -> Option<i64> {
    let b = key.as_bytes();
    let shaped = b.len() == 10
        && b.iter().enumerate().all(|(i, c)| {
            if i == 4 || i == 7 {
                *c == b'-'
            } else {
                c.is_ascii_digit()
            }
        });
    if !shaped {
        return None;
    }
    let part = |from: usize, to: usize| key.get(from..to).and_then(|t| t.parse::<i64>().ok());
    let (year, month, day) = (part(0, 4)?, part(5, 7)?, part(8, 10)?);
    let shifted = if month > 2 { year } else { year - 1 };
    let era = shifted.div_euclid(400);
    let yoe = shifted.rem_euclid(400);
    let mp = if month > 2 { month - 3 } else { month + 9 };
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + (153 * mp + 2) / 5 + day - 1;
    let days = era * 146_097 + doe - 719_468;
    // "2026-02-31" has the right shape but is no day.
    (civil(days) == (year, month, day)).then_some(days)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn days_go_to_dates_and_back() {
        assert_eq!(civil(0), (1970, 1, 1));
        for days in (-800_000..800_000).step_by(37) {
            let (year, month, day) = civil(days);
            if (0..=9999).contains(&year) {
                assert_eq!(
                    day_number_of(&format!("{year:04}-{month:02}-{day:02}")),
                    Some(days)
                );
            }
        }
        for bad in [
            "2026-02-30",
            "2026-13-01",
            "2026-1-01",
            "hello",
            "",
            "2026-01-0é",
            "20260-1-01",
        ] {
            assert_eq!(day_number_of(bad), None, "{bad}");
        }
    }

    #[test]
    fn a_damaged_time_never_hangs() {
        let zone = Zone::default();
        assert_eq!(zone.split_across_days(0.0, 1e300).len(), MAX_PARTS);
        assert!(zone.split_across_days(1e300, 5.0).is_empty());
        assert!(zone.split_across_days(f64::NAN, f64::NAN).is_empty());
        assert_eq!(zone.date_key(f64::INFINITY), NO_DATE);
    }
}
