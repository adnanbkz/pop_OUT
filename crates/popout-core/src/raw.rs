//! Any JSON value, before we trust it. Saved files can be old, edited by hand or damaged, so every
//! shape is read from here field by field: what makes no sense is left out and nothing can fail.
use crate::js::Number;
use serde::de::{Deserialize, Deserializer, MapAccess, SeqAccess, Visitor};
use serde::ser::{Serialize, Serializer};
use std::fmt;

#[derive(Clone, Debug, PartialEq, Default)]
pub enum Raw {
    #[default]
    Null,
    Bool(bool),
    Number(f64),
    Text(String),
    List(Vec<Raw>),
    Object(Vec<(String, Raw)>),
}

static NULL: Raw = Raw::Null;

impl Raw {
    /// A field of an object, or null when there is none. Written twice, the last one counts.
    pub fn get(&self, name: &str) -> &Raw {
        let Raw::Object(fields) = self else {
            return &NULL;
        };
        fields
            .iter()
            .rev()
            .find(|(key, _)| key == name)
            .map_or(&NULL, |(_, value)| value)
    }

    /// Is this field written, even as null?
    pub fn has(&self, name: &str) -> bool {
        matches!(self, Raw::Object(fields) if fields.iter().any(|(key, _)| key == name))
    }

    pub fn is_null(&self) -> bool {
        *self == Raw::Null
    }

    pub fn is_object(&self) -> bool {
        matches!(self, Raw::Object(_))
    }

    pub fn number(&self) -> Option<f64> {
        match self {
            Raw::Number(n) if n.is_finite() => Some(*n),
            _ => None,
        }
    }

    pub fn text(&self) -> Option<&str> {
        match self {
            Raw::Text(text) => Some(text),
            _ => None,
        }
    }

    pub fn bool(&self) -> Option<bool> {
        match self {
            Raw::Bool(b) => Some(*b),
            _ => None,
        }
    }

    pub fn list(&self) -> Option<&[Raw]> {
        match self {
            Raw::List(items) => Some(items),
            _ => None,
        }
    }

    /// What `if (value)` does in JavaScript.
    pub fn is_truthy(&self) -> bool {
        match self {
            Raw::Null => false,
            Raw::Bool(b) => *b,
            Raw::Number(n) => *n != 0.0 && !n.is_nan(),
            Raw::Text(text) => !text.is_empty(),
            Raw::List(_) | Raw::Object(_) => true,
        }
    }

    pub fn number_or(&self, other: f64) -> f64 {
        self.number().unwrap_or(other)
    }

    pub fn text_or(&self, other: &str) -> String {
        self.text().unwrap_or(other).to_string()
    }

    /// The texts of a list; anything else in it is left out.
    pub fn texts(&self) -> Vec<String> {
        self.items(|item| item.text().map(str::to_string))
    }

    /// The entries of a list that `read` understands.
    pub fn items<T>(&self, read: impl Fn(&Raw) -> Option<T>) -> Vec<T> {
        self.list()
            .unwrap_or_default()
            .iter()
            .filter_map(read)
            .collect()
    }
}

struct AnyValue;

impl<'de> Visitor<'de> for AnyValue {
    type Value = Raw;

    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("any value")
    }
    fn visit_unit<E>(self) -> Result<Raw, E> {
        Ok(Raw::Null)
    }
    fn visit_none<E>(self) -> Result<Raw, E> {
        Ok(Raw::Null)
    }
    fn visit_some<D: Deserializer<'de>>(self, from: D) -> Result<Raw, D::Error> {
        Raw::deserialize(from)
    }
    fn visit_bool<E>(self, v: bool) -> Result<Raw, E> {
        Ok(Raw::Bool(v))
    }
    fn visit_i64<E>(self, v: i64) -> Result<Raw, E> {
        Ok(Raw::Number(v as f64))
    }
    fn visit_u64<E>(self, v: u64) -> Result<Raw, E> {
        Ok(Raw::Number(v as f64))
    }
    fn visit_f64<E>(self, v: f64) -> Result<Raw, E> {
        Ok(Raw::Number(v))
    }
    fn visit_str<E>(self, v: &str) -> Result<Raw, E> {
        Ok(Raw::Text(v.to_string()))
    }
    fn visit_string<E>(self, v: String) -> Result<Raw, E> {
        Ok(Raw::Text(v))
    }
    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<Raw, A::Error> {
        let mut items = Vec::new();
        while let Some(item) = seq.next_element()? {
            items.push(item);
        }
        Ok(Raw::List(items))
    }
    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Raw, A::Error> {
        let mut fields = Vec::new();
        while let Some(field) = map.next_entry()? {
            fields.push(field);
        }
        Ok(Raw::Object(fields))
    }
}

impl<'de> Deserialize<'de> for Raw {
    fn deserialize<D: Deserializer<'de>>(from: D) -> Result<Raw, D::Error> {
        from.deserialize_any(AnyValue)
    }
}

impl Serialize for Raw {
    fn serialize<S: Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
        match self {
            Raw::Null => out.serialize_none(),
            Raw::Bool(b) => out.serialize_bool(*b),
            Raw::Number(n) => Number(*n).serialize(out),
            Raw::Text(text) => out.serialize_str(text),
            Raw::List(items) => out.collect_seq(items),
            Raw::Object(fields) => {
                out.collect_map(fields.iter().map(|(name, value)| (name, value)))
            }
        }
    }
}
