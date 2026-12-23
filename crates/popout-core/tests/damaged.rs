//! Saved files can be old, half written or edited by hand. Whatever comes in, a rule answers or
//! says which argument is wrong: it never panics, never hangs and always gives JSON back.
use popout_core::call::{call, CallError, Memory};
use popout_core::raw::Raw;
use serde_json::{json, Value};
use std::fs;
use std::path::Path;
use std::time::{Duration, Instant};

/// Always the same sequence, so a failure can be repeated.
struct Chance(u64);

impl Chance {
    fn up_to(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % n.max(1) as u64) as usize
    }
}

fn nonsense(chance: &mut Chance) -> Value {
    let values = [
        json!(null),
        json!(true),
        json!(0),
        json!(-1),
        json!(0.5),
        json!(1e300),
        json!(-1e300),
        json!(9_007_199_254_740_991_i64),
        json!(8.64e15),
        json!(""),
        json!(" "),
        json!("constructor"),
        json!("__proto__"),
        json!("paused"),
        json!("2026-12-23"),
        json!("😀é\u{200b}\u{0} - Microsoft Edge"),
        json!("a - ".repeat(3000)),
        json!([]),
        json!([[], {}]),
        json!({}),
        json!({ "kind": "milestone", "7": -7 }),
    ];
    values[chance.up_to(values.len())].clone()
}

/// Changes, removes or repeats one thing somewhere inside.
fn damage(value: &mut Value, chance: &mut Chance) {
    match value {
        Value::Array(items) if !items.is_empty() && chance.up_to(5) > 0 => {
            let at = chance.up_to(items.len());
            match chance.up_to(12) {
                0 => drop(items.remove(at)),
                1 => items.push(items[at].clone()),
                _ => damage(&mut items[at], chance),
            }
        }
        Value::Object(fields) if !fields.is_empty() && chance.up_to(8) > 0 => {
            let name = fields
                .keys()
                .nth(chance.up_to(fields.len()))
                .cloned()
                .unwrap_or_default();
            if chance.up_to(12) == 0 {
                fields.remove(&name);
            } else {
                damage(&mut fields[&name], chance);
            }
        }
        other => *other = nonsense(chance),
    }
}

fn fill(value: &Value, shared: &Value) -> Value {
    match value {
        Value::Array(items) => items.iter().map(|item| fill(item, shared)).collect(),
        Value::Object(fields) => match fields.get("$").and_then(Value::as_str) {
            Some(name) => fill(&shared[name], shared),
            None => Value::Object(
                fields
                    .iter()
                    .map(|(name, v)| (name.clone(), fill(v, shared)))
                    .collect(),
            ),
        },
        other => other.clone(),
    }
}

/// The arguments of the shared cases, with a session wherever they use the answer of an earlier call.
fn examples() -> Vec<(String, Value)> {
    let mut out = Vec::new();
    for entry in
        fs::read_dir(Path::new(env!("CARGO_MANIFEST_DIR")).join("../../rules/cases")).unwrap()
    {
        let mut file: Value =
            serde_json::from_str(&fs::read_to_string(entry.unwrap().path()).unwrap()).unwrap();
        file["shared"]["s"] = json!({
            "presetId": "small", "task": "a", "goalMin": 25, "focusedMs": 60_000, "distractedMs": 5, "status": "distracted",
            "since": 1.7e12, "lastTick": 1.7e12, "startedAt": 1.7e12, "tempAllowed": ["x"], "distractions": { "YouTube": 1 },
            "timeline": [["focus", 5]], "focusByDay": { "2026-12-23": 5 }, "lastNudgeAt": 1.7e12, "currentTarget": "YouTube",
        });
        for group in file["groups"].as_array().into_iter().flatten() {
            for case in group["calls"].as_array().into_iter().flatten() {
                out.push((
                    case["fn"].as_str().unwrap().to_string(),
                    fill(&case["args"], &file["shared"]),
                ));
            }
        }
    }
    out
}

#[test]
fn nothing_makes_a_rule_panic_or_hang() {
    let examples = examples();
    let mut chance = Chance(0x2026_1223);
    let mut memory = Memory::default();
    let mut answers = 0;
    for round in 0..60 {
        for (name, args) in &examples {
            let mut args = args.clone();
            for _ in 0..=round % 4 {
                damage(&mut args, &mut chance);
            }
            let raw: Vec<Raw> = match serde_json::from_value(args.clone()) {
                Ok(raw) => raw,
                Err(_) => continue, // the list of arguments itself was replaced
            };
            let started = Instant::now();
            let mut out = Vec::new();
            match call(
                name,
                &raw,
                &mut memory,
                &mut serde_json::Serializer::new(&mut out),
            ) {
                Ok(()) => {
                    answers += 1;
                    assert!(
                        serde_json::from_slice::<Value>(&out).is_ok(),
                        "{name} gave something else than JSON"
                    );
                }
                Err(CallError::BadArgument(at, _)) => assert!(at <= 6),
                Err(error) => panic!("{name}: {error}"),
            }
            assert!(
                started.elapsed() < Duration::from_secs(2),
                "{name} took too long with {:.300}",
                args.to_string()
            );
        }
    }
    assert!(
        answers > 50_000,
        "only {answers} answers: the damage is too strong to test anything"
    );
}

/// Numbers that JSON cannot write, but a binding could pass.
#[test]
fn impossible_numbers_are_not_a_problem() {
    let odd = [
        f64::NAN,
        f64::INFINITY,
        f64::NEG_INFINITY,
        f64::MAX,
        f64::MIN_POSITIVE,
        -0.0,
    ];
    for (name, args) in examples().iter().step_by(7) {
        for number in odd {
            let mut raw: Vec<Raw> = serde_json::from_value(args.clone()).unwrap();
            for arg in &mut raw {
                match arg {
                    Raw::Number(n) => *n = number,
                    Raw::Object(fields) => {
                        for (_, value) in fields
                            .iter_mut()
                            .filter(|(_, value)| matches!(value, Raw::Number(_)))
                        {
                            *value = Raw::Number(number);
                        }
                    }
                    _ => {}
                }
            }
            let mut out = Vec::new();
            if call(
                name,
                &raw,
                &mut Memory::default(),
                &mut serde_json::Serializer::new(&mut out),
            )
            .is_ok()
            {
                assert!(
                    serde_json::from_slice::<Value>(&out).is_ok(),
                    "{name} gave something else than JSON"
                );
            }
        }
    }
}
