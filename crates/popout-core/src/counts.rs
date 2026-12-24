//! Numbers by name ("YouTube": 3), in the order a JavaScript object keeps them: names that are
//! whole numbers first, from low to high, then the rest as they were added. When two detours are
//! tied, that order decides which one the statistics name.
use crate::js::Number;
use crate::raw::Raw;
use serde::ser::{Serialize, Serializer};

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Counts(Vec<(String, f64)>);

/// "0" to "4294967294", written the usual way: what JavaScript treats as a position.
fn position(name: &str) -> Option<u32> {
    let usual = name == "0" || !name.starts_with('0');
    if !usual || name.len() > 10 || !name.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    name.parse().ok().filter(|&n| n < u32::MAX)
}

impl Counts {
    pub fn get(&self, name: &str) -> Option<f64> {
        self.0.iter().find(|(key, _)| key == name).map(|(_, n)| *n)
    }

    pub fn add(&mut self, name: &str, amount: f64) {
        self.set(name, self.get(name).unwrap_or(0.0) + amount);
    }

    fn set(&mut self, name: &str, value: f64) {
        if let Some((_, n)) = self.0.iter_mut().find(|(key, _)| key == name) {
            *n = value;
            return;
        }
        let at = match position(name) {
            Some(new) => self
                .0
                .iter()
                .position(|(key, _)| position(key).is_none_or(|old| old > new)),
            None => None,
        };
        self.0
            .insert(at.unwrap_or(self.0.len()), (name.to_string(), value));
    }

    pub fn iter(&self) -> impl Iterator<Item = (&str, f64)> {
        self.0.iter().map(|(name, n)| (name.as_str(), *n))
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub fn from_raw(raw: &Raw) -> Counts {
        let mut counts = Counts::default();
        if let Raw::Object(fields) = raw {
            for (name, value) in fields {
                if let Some(n) = value.number() {
                    // Written twice: the last one counts, as in any JSON reader.
                    counts.set(name, n);
                }
            }
        }
        counts
    }
}

impl<N: Into<String>> FromIterator<(N, f64)> for Counts {
    fn from_iter<I: IntoIterator<Item = (N, f64)>>(items: I) -> Counts {
        let mut counts = Counts::default();
        for (name, n) in items {
            counts.add(&name.into(), n);
        }
        counts
    }
}

impl Serialize for Counts {
    fn serialize<S: Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
        out.collect_map(self.iter().map(|(name, n)| (name, Number(n))))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_that_are_numbers_come_first() {
        let counts: Counts = [
            ("YouTube", 1.0),
            ("2048", 1.0),
            ("X", 1.0),
            ("7", 1.0),
            ("007", 1.0),
            ("2048", 2.0),
        ]
        .into_iter()
        .collect();
        let names: Vec<_> = counts.iter().collect();
        assert_eq!(
            names,
            [
                ("7", 1.0),
                ("2048", 3.0),
                ("YouTube", 1.0),
                ("X", 1.0),
                ("007", 1.0)
            ]
        );
    }
}
