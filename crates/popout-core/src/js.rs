//! The few places where JavaScript and Rust disagree about text and numbers. The Windows app is
//! written in TypeScript, and the rules must give the same answer to the last digit.
use crate::letters::RANGES;
use serde::Serializer;
use std::cmp::Ordering;

/// JavaScript's `Number.MAX_SAFE_INTEGER`: how a pause without an end is saved.
pub const MAX_SAFE_INTEGER: f64 = 9_007_199_254_740_991.0;

/// What `\s` and `trim()` take for a space (Rust's own list differs in two characters).
pub fn is_space(c: char) -> bool {
    matches!(
        c,
        '\t'..='\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}' | '\u{2028}' | '\u{2029}' | '\u{202f}'
            | '\u{205f}' | '\u{3000}' | '\u{feff}'
    )
}

pub fn trim(text: &str) -> &str {
    text.trim_matches(is_space)
}

pub fn trim_end(text: &str) -> &str {
    text.trim_end_matches(is_space)
}

pub fn trim_start(text: &str) -> &str {
    text.trim_start_matches(is_space)
}

/// `\p{L}` or `\p{N}`.
pub fn is_letter_or_number(c: char) -> bool {
    if c.is_ascii() {
        return c.is_ascii_alphanumeric();
    }
    let code = c as u32;
    let after = RANGES.partition_point(|&(first, _)| first <= code);
    after > 0 && RANGES[after - 1].1 >= code
}

/// `text.length`: JavaScript counts an emoji as two.
pub fn length(text: &str) -> usize {
    text.encode_utf16().count()
}

/// `text.slice(0, units)`. A character that would be cut in half is left out.
pub fn cut(text: &str, units: usize) -> &str {
    let mut used = 0;
    for (at, c) in text.char_indices() {
        used += c.len_utf16();
        if used > units {
            return &text[..at];
        }
    }
    text
}

/// The order of JavaScript's `sort()` and `<` on text.
pub fn compare(a: &str, b: &str) -> Ordering {
    a.encode_utf16().cmp(b.encode_utf16())
}

/// `Math.round`: halves go up, also below zero.
pub fn round(x: f64) -> f64 {
    let floor = x.floor();
    if x - floor >= 0.5 {
        floor + 1.0
    } else {
        floor
    }
}

/// Whole numbers are written without ".0", as `JSON.stringify` does.
pub fn number<S: Serializer>(value: &f64, out: S) -> Result<S::Ok, S::Error> {
    let v = *value;
    if !v.is_finite() {
        out.serialize_none()
    } else if v.fract() == 0.0 && v.abs() <= MAX_SAFE_INTEGER {
        out.serialize_i64(v as i64)
    } else {
        out.serialize_f64(v)
    }
}

pub fn maybe_number<S: Serializer>(value: &Option<f64>, out: S) -> Result<S::Ok, S::Error> {
    match value {
        Some(v) => number(v, out),
        None => out.serialize_none(),
    }
}

/// A number inside a list or a map, where a field attribute cannot be used.
pub struct Number(pub f64);

impl serde::Serialize for Number {
    fn serialize<S: Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
        number(&self.0, out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn letters_are_the_ones_javascript_knows() {
        assert!(is_letter_or_number('a') && is_letter_or_number('9') && is_letter_or_number('é'));
        assert!(is_letter_or_number('文') && is_letter_or_number('ع') && is_letter_or_number('½'));
        // An Arabic vowel mark: Rust calls it alphabetic, JavaScript does not call it a letter.
        assert!('\u{64b}'.is_alphabetic() && !is_letter_or_number('\u{64b}'));
        assert!(
            !is_letter_or_number('_')
                && !is_letter_or_number('😀')
                && !is_letter_or_number('\u{10ffff}')
        );
    }

    #[test]
    fn text_is_measured_and_cut_in_javascript_units() {
        assert_eq!(length("a😀"), 3);
        assert_eq!(cut("a😀b", 3), "a😀");
        assert_eq!(cut("a😀b", 2), "a");
        assert_eq!(cut("abc", 9), "abc");
        assert_eq!(trim("\u{feff} a\u{85} "), "a\u{85}");
    }

    #[test]
    fn halves_round_up() {
        assert_eq!(round(2.5), 3.0);
        assert_eq!(round(-2.5), -2.0);
        assert_eq!(round(0.499_999_999_999_999_94), 0.0);
    }
}
