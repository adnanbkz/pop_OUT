//! Runs the cases of `rules/cases`, the same files every platform checks. See `rules/README.md`.
use popout_core::call::{call, Memory};
use popout_core::raw::Raw;
use serde_json::{json, Map, Value};
use std::fs;
use std::path::Path;
use std::thread;

/// Calls a rule through the same door as the apps, with JSON on both sides.
struct Caller(Memory);

impl Caller {
    fn new(zone: &Value) -> Caller {
        let mut caller = Caller(Memory::default());
        caller.call("setZone", &json!([zone])).unwrap();
        caller
    }

    fn call(&mut self, name: &str, args: &Value) -> Result<Value, String> {
        let args: Vec<Raw> =
            serde_json::from_value(args.clone()).map_err(|error| error.to_string())?;
        let mut out = Vec::new();
        call(
            name,
            &args,
            &mut self.0,
            &mut serde_json::Serializer::new(&mut out),
        )
        .map_err(|e| e.to_string())?;
        serde_json::from_slice(&out).map_err(|error| error.to_string())
    }

    fn must(&mut self, name: &str, args: Value) -> Value {
        self.call(name, &args)
            .unwrap_or_else(|error| panic!("{name}: {error}"))
    }
}

/// The same value always gives the same text: names in order and numbers as JavaScript writes them.
fn canonical(value: &Value, out: &mut String) {
    match value {
        Value::Array(items) => {
            out.push('[');
            for (i, item) in items.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                canonical(item, out);
            }
            out.push(']');
        }
        Value::Object(fields) => {
            let mut names: Vec<&String> = fields.keys().collect();
            names.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
            out.push('{');
            for (i, name) in names.into_iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push_str(&Value::from(name.as_str()).to_string());
                out.push(':');
                canonical(&fields[name], out);
            }
            out.push('}');
        }
        Value::Number(n) => {
            out.push_str(&n.as_f64().map_or(String::new(), |n| (n + 0.0).to_string()))
        }
        other => out.push_str(&other.to_string()),
    }
}

fn text_of(value: &Value) -> String {
    let mut out = String::new();
    canonical(value, &mut out);
    out
}

/// 32-bit FNV-1a of that text.
fn digest(value: &Value) -> String {
    let hash = text_of(value).bytes().fold(0x811c_9dc5_u32, |hash, b| {
        (hash ^ u32::from(b)).wrapping_mul(0x0100_0193)
    });
    format!("{hash:08x}")
}

/// Does `got` hold everything in `want`? Fields it does not mention can be anything.
fn has(got: &Value, want: &Value) -> bool {
    match (got, want) {
        (Value::Object(got), Value::Object(want)) => want
            .iter()
            .all(|(name, want)| has(got.get(name).unwrap_or(&Value::Null), want)),
        (Value::Array(got), Value::Array(want)) => {
            got.len() == want.len() && got.iter().zip(want).all(|(got, want)| has(got, want))
        }
        _ => text_of(got) == text_of(want),
    }
}

/// Puts shared values where the arguments say `{"$": "name"}`.
fn fill(value: &Value, shared: &Map<String, Value>) -> Value {
    match value {
        Value::Array(items) => items.iter().map(|item| fill(item, shared)).collect(),
        Value::Object(fields) => {
            let Some(name) = fields.get("$").and_then(Value::as_str) else {
                return Value::Object(
                    fields
                        .iter()
                        .map(|(name, v)| (name.clone(), fill(v, shared)))
                        .collect(),
                );
            };
            let known = shared
                .get(name)
                .unwrap_or_else(|| panic!("nothing is called {name}"));
            let mut out = fill(known, shared);
            if let (Some(out), Some(with)) = (
                out.as_object_mut(),
                fields.get("with").and_then(Value::as_object),
            ) {
                out.extend(with.iter().map(|(name, v)| (name.clone(), fill(v, shared))));
            }
            out
        }
        other => other.clone(),
    }
}

fn without(value: &Value, names: &Value) -> Value {
    let mut out = value.clone();
    if let (Some(fields), Some(names)) = (out.as_object_mut(), names.as_array()) {
        fields.retain(|name, _| !names.iter().any(|other| other == name));
    }
    out
}

#[derive(Default)]
struct Report {
    count: usize,
    failures: Vec<String>,
}

impl Report {
    fn check(&mut self, is_right: bool, place: impl Fn() -> String, got: &Value, want: &Value) {
        self.count += 1;
        if !is_right {
            let (got, want) = (text_of(got), text_of(want));
            // Only the part around the first difference: a whole session is too long to read.
            let same = got
                .chars()
                .zip(want.chars())
                .take_while(|(a, b)| a == b)
                .count();
            let part = |text: &str| {
                text.chars()
                    .skip(same.saturating_sub(60))
                    .take(200)
                    .collect::<String>()
            };
            self.failures.push(format!(
                "{}\n   got …{}\n  want …{}",
                place(),
                part(&got),
                part(&want)
            ));
        }
    }
}

fn list<'a>(value: &'a Value, name: &str) -> &'a [Value] {
    value[name].as_array().map_or(&[], Vec::as_slice)
}

fn run_groups(name: &str, file: &Value, report: &mut Report) {
    for group in list(file, "groups") {
        let mut caller = Caller::new(&file["zones"][group["zone"].as_str().unwrap_or("none")]);
        let mut shared = file["shared"].as_object().cloned().unwrap_or_default();
        for (i, case) in list(group, "calls").iter().enumerate() {
            let function = case["fn"].as_str().unwrap();
            let place = || format!("{name} › {} › {} {function}", group["name"], i + 1);
            let got = match caller.call(function, &fill(&case["args"], &shared)) {
                Ok(got) => got,
                Err(error) => {
                    report.check(false, place, &json!(error), &Value::Null);
                    continue;
                }
            };
            for (name, path) in case["keep"].as_object().into_iter().flatten() {
                let path = path.as_str().unwrap_or_default();
                shared.insert(
                    name.clone(),
                    if path.is_empty() {
                        got.clone()
                    } else {
                        got[path].clone()
                    },
                );
            }
            if let Some(want) = case.get("has") {
                let want = fill(want, &shared);
                report.check(has(&got, &want), place, &got, &want);
            }
            if let Some(want) = case.get("digest") {
                report.check(digest(&got) == want.as_str().unwrap(), place, &got, want);
            }
            if let Some(want) = case.get("want") {
                let want = fill(want, &shared);
                report.check(text_of(&got) == text_of(&want), place, &got, &want);
            }
        }
    }
}

fn run_looks(name: &str, file: &Value, report: &mut Report) {
    let shared = file["shared"].as_object().cloned().unwrap_or_default();
    for group in list(file, "looks") {
        // In order and with one memory: an Edge profile learned from one title changes the next ones.
        let mut caller = Caller::new(&Value::Null);
        let preset = fill(&group["preset"], &shared);
        for row in list(group, "rows") {
            let (process, title, want) = (&row[0], &row[1], &row[2]);
            let win = json!({ "processName": process, "windowTitle": title });
            let seen = caller.must(
                "evaluateActiveWindow",
                json!([win, preset, group["tempAllowed"]]),
            );
            let clean = caller.must("cleanBrowserTitle", json!([title]));
            let part = |value: &Value| value.as_str().map_or(value.to_string(), str::to_string);
            let parts = [
                &seen["verdict"],
                &seen["explicitlyBlocked"],
                &seen["target"],
                &seen["statsKey"],
                &clean,
            ]
            .map(part);
            let got = json!(parts.join(" ¦ "));
            report.check(
                got == *want,
                || format!("{name} › {} › {process} {title}", group["name"]),
                &got,
                want,
            );
        }
    }
}

/// One history from start to end, as the app for the computer lives it: it looks when something in
/// front changes, and when the rules say it is time to look again. The same as `play` in run-cases.mjs.
fn play(file: &Value, history: &Value) -> Value {
    let mut caller = Caller::new(&file["zones"][history["zone"].as_str().unwrap()]);
    let mut settings = file["shared"]["settings"].clone();
    for (name, value) in history["settings"].as_object().unwrap() {
        settings[name] = value.clone();
    }
    let preset = settings["presets"][0].clone();
    let start = history["start"].as_f64().unwrap();
    let mut s = caller.must(
        "createSession",
        json!([
            preset["id"],
            history["name"],
            history["goalMin"],
            start,
            preset
        ]),
    );
    let (mut says, mut goal) = (Vec::new(), Value::Null);
    let (mut win, mut away_since) = (Value::Null, None);
    let mut now = start;
    let mut look = |caller: &mut Caller, s: &mut Value, win: &mut Value, away: Option<f64>, now| {
        win["idleSeconds"] = json!(away.map_or(0.0, |since: f64| (now - since) / 1000.0));
        let out = caller.must("evaluateTick", json!([s, settings, win, now]));
        *s = out["session"].clone();
        for event in list(&out, "events") {
            let at = (now - start) / 1000.0;
            match event["kind"].as_str() {
                Some("distracted") => says.push(json!([
                    at,
                    if event["soft"] == true {
                        "asks"
                    } else {
                        "tells"
                    }
                ])),
                Some("done") => goal = json!(at),
                _ => {}
            }
        }
    };
    let end = [json!([history["end"], "end"])];
    for moment in list(history, "moments").iter().chain(&end) {
        let at = start + moment[0].as_f64().unwrap() * 1000.0;
        loop {
            let next = caller.must("nextDeadlineMs", json!([s, settings, win, now]));
            match next["delayMs"].as_f64() {
                Some(delay) if now + delay < at => now += delay,
                _ => break,
            }
            look(&mut caller, &mut s, &mut win, away_since, now);
        }
        if s["done"] == true {
            break;
        }
        now = at;
        let what = moment[1].as_str().unwrap();
        if what == "break" {
            s = caller.must(
                "pauseSession",
                json!([s, moment[2], now, settings["idleMinutes"]]),
            );
            continue;
        }
        if what != "end" {
            away_since = (what == "nobody").then_some(now);
        }
        if let Some(seen) = file["shared"].get(what) {
            win = seen.clone();
        }
        look(&mut caller, &mut s, &mut win, away_since, now);
    }
    let focus: Map<String, Value> = s["focusByDay"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(day, ms)| (day.clone(), json!(ms.as_f64().unwrap() / 1000.0)))
        .collect();
    json!({ "says": says, "focus": focus, "goal": goal })
}

fn run_histories(name: &str, file: &Value, report: &mut Report) {
    for history in list(file, "histories") {
        let got = play(file, history);
        let want = &history["want"];
        report.check(
            text_of(&got) == text_of(want),
            || format!("{name} › {}", history["name"]),
            &got,
            want,
        );
    }
}

/// The only trace the new rules may leave in a walk through listed windows.
fn plain(session: &Value) -> Value {
    without(session, &json!(["detourBlocked"]))
}

/// One random session. After every step the whole state goes to `on_step`.
fn walk(
    file: &Value,
    walk: &Value,
    tone: Option<&str>,
    mut on_step: impl FnMut(usize, &Value),
) -> Value {
    let settings_of = |name: &Value| {
        let mut settings = fill(&json!({ "$": name }), file["shared"].as_object().unwrap());
        if let Some(tone) = tone {
            settings["tone"] = json!(tone);
        }
        settings
    };
    let mut caller = Caller::new(&file["zones"][walk["zone"].as_str().unwrap()]);
    let mut settings = settings_of(&walk["settings"]);
    let (mut preset_id, mut goal, mut now) = (
        walk["start"][0].clone(),
        walk["start"][1].clone(),
        walk["start"][2].as_f64().unwrap(),
    );
    let start =
        |caller: &mut Caller, settings: &Value, preset_id: &Value, goal: &Value, now: f64| {
            let preset = list(settings, "presets")
                .iter()
                .find(|preset| preset["id"] == *preset_id);
            caller.must(
                "createSession",
                json!([preset_id, walk["name"], goal, now, preset]),
            )
        };
    let mut s = start(&mut caller, &settings, &preset_id, &goal, now);
    let mut win = Value::Null;
    let mut history = json!([]);
    let mut asleep = false;
    for (i, step) in list(walk, "steps").iter().enumerate() {
        let is_look = step[0].is_number();
        now += step[usize::from(!is_look)].as_f64().unwrap();
        let mut out = Value::Null;
        match step[0].as_str().unwrap_or("look") {
            "look" => {
                win = match step[1].as_u64() {
                    Some(at) => file["shared"]["windows"][at as usize].clone(),
                    None => Value::Null,
                };
                if !win.is_null() {
                    win["idleSeconds"] = step.get(2).cloned().unwrap_or(json!(0));
                }
                if asleep {
                    s = caller.must("skipUnobservedTime", json!([s, now]));
                }
                asleep = false;
                let seen = caller.must("evaluateTick", json!([s, settings, win, now]));
                s = seen["session"].clone();
                out = without(&seen, &json!(["session"]));
            }
            "pause" => {
                s = caller.must(
                    "pauseSession",
                    json!([s, step[2], now, settings["idleMinutes"]]),
                )
            }
            "resume" => s = caller.must("resumeSession", json!([s, now])),
            "allow" => s = caller.must("allowTargetInSession", json!([s, s["currentTarget"]])),
            "forget" => s = caller.must("forgetSessionHistory", json!([s, settings, now])),
            "settings" => settings = settings_of(&step[2]),
            "sleep" => {
                s = caller.must("checkpointSession", json!([s, settings, now]));
                asleep = true;
            }
            "restart" => {
                let saved = caller.must("sessionForDisk", json!([s, step[2]]));
                let restored = caller.must("restoreSession", json!([saved, now, null]));
                let resumed = !restored["session"].is_null();
                if resumed {
                    s = restored["session"].clone();
                }
                out = json!({ "resumed": resumed, "bank": plain(&restored["bank"]), "discard": restored["discard"] });
            }
            "next" => {
                history = caller.must(
                    "mergeSessionIntoHistory",
                    json!([history, s, s["done"], now]),
                );
                out = history.clone();
                (preset_id, goal) = (step[2][0].clone(), step[2][1].clone());
                s = start(&mut caller, &settings, &preset_id, &goal, now);
            }
            other => panic!("unknown step {other}"),
        }
        let seen = json!({
            "s": plain(&s),
            "out": out,
            "deadline": caller.must("nextDeadlineMs", json!([s, settings, win, now])),
            "nudge": caller.must("secondsUntilNudge", json!([s, settings, now])),
            "live": caller.must("liveFocusedMs", json!([s, now, settings["idleMinutes"]])),
        });
        on_step(i, &seen);
    }
    history = caller.must(
        "mergeSessionIntoHistory",
        json!([history, s, s["done"], now]),
    );
    json!({
        "session": plain(&s),
        "insights": caller.must("computeInsights", json!([history, now])),
        "recap": caller.must("recapOf", json!([s["timeline"]])),
        "top": caller.must("topDetour", json!([s["distractions"]])),
        "score": caller.must("focusScorePercent", json!([s])),
        "history": history,
    })
}

/// The walks are most of the work, so they are shared between a few threads.
fn run_walks(name: &str, file: &Value, report: &mut Report) {
    let walks = list(file, "walks");
    let parts: Vec<Report> = thread::scope(|scope| {
        let jobs: Vec<_> = walks
            .chunks(walks.len().div_ceil(4).max(1))
            .map(|some| scope.spawn(move || run_some_walks(name, file, some)))
            .collect();
        jobs.into_iter().map(|job| job.join().unwrap()).collect()
    });
    for part in parts {
        report.count += part.count;
        report.failures.extend(part.failures);
    }
}

fn run_some_walks(name: &str, file: &Value, walks: &[Value]) -> Report {
    let mut report = Report::default();
    for w in walks {
        // Through listed windows only, the rules of 0.4 must not change anything.
        let tones: &[Option<&str>] = if w["listedOnly"] == true {
            &[None, Some("normal"), Some("firm")]
        } else {
            &[None]
        };
        for &tone in tones {
            let mut broken = false;
            let digests = w["digests"].as_str().unwrap();
            let end = walk(file, w, tone, |i, seen| {
                let want = &digests[i * 4..i * 4 + 4];
                // The steps after a wrong one are wrong too: one failure is enough.
                let is_right = broken || digest(seen).starts_with(want);
                report.check(
                    is_right,
                    || format!("{name} › {} › step {} {tone:?}", w["name"], i + 1),
                    seen,
                    &json!(want),
                );
                broken |= !is_right;
            });
            report.check(
                broken || digest(&end) == w["end"],
                || format!("{name} › {} › end", w["name"]),
                &end,
                &w["end"],
            );
        }
    }
    report
}

#[test]
fn every_case_gives_the_same_answer() {
    let folder = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../rules/cases");
    let mut report = Report::default();
    for entry in fs::read_dir(folder).expect("the cases are in rules/cases") {
        let path = entry.unwrap().path();
        let name = path.file_stem().unwrap().to_string_lossy().to_string();
        let file: Value = serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        let before = report.count;
        run_groups(&name, &file, &mut report);
        run_looks(&name, &file, &mut report);
        run_histories(&name, &file, &mut report);
        run_walks(&name, &file, &mut report);
        println!("{name}: {} checks", report.count - before);
    }
    println!("{} checks", report.count);
    let shown = report
        .failures
        .iter()
        .take(20)
        .cloned()
        .collect::<Vec<_>>()
        .join("\n");
    assert!(
        shown.is_empty(),
        "{} failures, the first ones:\n{shown}",
        report.failures.len()
    );
}
