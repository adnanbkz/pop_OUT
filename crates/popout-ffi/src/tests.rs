//! The rules have their own tests. These check that nothing changes on the way to the other side.
use super::*;
use popout_core::types as core;

const NOW: i64 = 1_798_020_000_000; // 23 December 2026, 10:00 UTC
const MADRID: ClockChange = ClockChange {
    from: 0,
    minutes_ahead: 60,
};

fn preset() -> Preset {
    popout_core::matching::default_presets(core::Lang::En)
        .swap_remove(0)
        .cross()
}

fn settings(tone: Option<Tone>) -> RuleSettings {
    RuleSettings {
        presets: vec![preset()],
        grace_seconds: 8,
        nudge_repeat_seconds: 60,
        idle_minutes: 2.0,
        block_mode: BlockMode::Shield,
        tone,
    }
}

fn window(process: &str, title: &str, idle_seconds: i64) -> ActiveWindow {
    ActiveWindow {
        process_name: process.to_string(),
        window_title: title.to_string(),
        is_self: false,
        idle_seconds,
    }
}

fn session_from(json: &str) -> Session {
    let raw: Raw = serde_json::from_str(json).unwrap();
    core::Session::from_raw(&raw).unwrap().cross()
}

/// The whole session, also what `session_to_json` leaves out.
fn json(session: &Session) -> String {
    let session: core::Session = session.clone().cross();
    serde_json::to_string(&session).unwrap()
}

#[test]
fn a_whole_afternoon_is_the_same_with_types_and_with_json() {
    let windows = [
        window("code.exe", "main.rs", 0),
        window("chrome.exe", "Something - YouTube - Google Chrome", 1),
        window("unknown.exe", "What is this", 3),
        window("explorer.exe", "", 0),
        window("code.exe", "main.rs", 500),
        window("discord.exe", "Friends", 0),
    ];
    for tone in [None, Some(Tone::Soft), Some(Tone::Firm)] {
        let typed = Rules::new(vec![MADRID]);
        let text = Rules::new(vec![MADRID]);
        let settings = settings(tone);
        let sent: core::Settings = settings.clone().cross();
        let sent = serde_json::to_string(&sent).unwrap();
        let mut session =
            typed.create_session(preset(), "Report".into(), 120, NOW, Some("t1".into()));
        let (mut now, mut events) = (NOW, 0);
        for step in 0..600 {
            now += [900, 5_000, 21_000, 47_000, 130_000][step * 7 % 5];
            if step % 97 == 96 {
                session = typed.pause_session(session, (step % 2 == 0).then_some(5), now, 2.0);
            }
            let win = &windows[step * 5 % 11 % windows.len()];
            let args = format!(
                r#"[{}, {sent}, {{"processName":"{}","windowTitle":"{}","isSelf":false,"idleSeconds":{}}}, {now}]"#,
                json(&session),
                win.process_name,
                win.window_title,
                win.idle_seconds,
            );
            let deadline =
                typed.next_deadline(session.clone(), settings.clone(), Some(win.clone()), now);
            let other = text
                .call_json("nextDeadlineMs".into(), args.clone())
                .unwrap();
            let expected = deadline.map_or("null".to_string(), |d| {
                format!(
                    r#"{{"delayMs":{},"checkIdle":{}}}"#,
                    d.delay_ms, d.check_idle
                )
            });
            assert_eq!(other, expected);

            let out = typed.evaluate_tick(session, settings.clone(), Some(win.clone()), now);
            let other = text.call_json("evaluateTick".into(), args).unwrap();
            let raw: Raw = serde_json::from_str(&other).unwrap();
            let expected: Session = core::Session::from_raw(raw.get("session")).unwrap().cross();
            assert_eq!(out.session, expected, "step {step}");
            assert_eq!(
                out.events,
                list::<_, BrainEvent>(raw.get("events").items(core::BrainEvent::from_raw))
            );
            events += out.events.len();
            session = out.session;
            if session.done {
                session = typed.create_session(preset(), "Next".into(), 45, now, None);
            }
        }
        assert!(events > 50, "{events} events");
    }
}

#[test]
fn every_field_survives_the_trip() {
    let full = r#"{"presetId":"project","taskId":"t","task":"😀 A","goalMin":25,"focusedMs":1,"distractedMs":2,
        "status":"paused","since":3,"lastTick":4,"startedAt":5,"currentTarget":"a","currentProcess":"b","currentTitle":"c",
        "distractions":{"YouTube":2,"X":2},"targetVisits":{"Z":1,"A":1},"shieldBlocks":6,"tempAllowed":["X"],
        "streakNudges":7,"totalNudges":8,"lastNudgeAt":9,"lastMilestone":3,"pausedUntil":9007199254740991,"done":true,
        "presetSnapshot":{"id":"p","name":"P","emoji":"e","apps":["a"],"browserKeywords":["b"],"blockedKeywords":["c"],
        "blockedIps":["1.1.1.1"],"allowUnknownBrowsers":true,"allowUnknownApps":false},"idleChecks":2,"pauseReminded":true,
        "pendingBack":true,"driftMs":10,"onTaskMs":11,"detourBlocked":true,"lastDetour":"d","focusByDay":{"2026-12-23":1},
        "timeline":[["focus",1000],["idle",2000]],"networkBlockOn":true,"forgottenFocusMs":12,"forgottenNudges":13}"#;
    let there = json(&session_from(full));
    let tight: String = full.split("\n        ").collect();
    assert_eq!(there, tight);
}

#[test]
fn saving_and_restoring() {
    let rules = Rules::new(vec![MADRID]);
    let mut session = rules.create_session(preset(), "Report".into(), 25, NOW, None);
    let video = window("chrome.exe", "Private thing - YouTube - Google Chrome", 0);
    session = rules
        .evaluate_tick(session, settings(None), Some(video), NOW + 1_000)
        .session;
    let saved = rules.session_to_json(session.clone(), true);
    assert!(!saved.contains("Private"));
    let back = rules.restore_session(saved.clone(), NOW + 60_000, None);
    assert_eq!(back.session.map(|s| s.started_at), Some(NOW));
    // Already in the history, too old, damaged, and nothing.
    assert!(
        rules
            .restore_session(saved.clone(), NOW + 60_000, Some(NOW))
            .discard
    );
    let late = rules.restore_session(saved.clone(), NOW + 7_200_000, None);
    assert!(late.session.is_none() && late.bank.is_some());
    assert!(
        rules
            .restore_session(saved[..90].to_string(), NOW, None)
            .discard
    );
    assert!(!rules.restore_session("null".into(), NOW, None).discard);
}

#[test]
fn days_follow_the_zone_given() {
    let rules = Rules::new(vec![]);
    let late = NOW + 13 * 3_600_000 + 1_800_000; // 23:30 UTC
    assert_eq!(rules.local_date_key(late), "2026-12-23");
    rules.set_zone(vec![MADRID]);
    assert_eq!(rules.local_date_key(late), "2026-12-24");
    let args = format!("[{late}]");
    assert_eq!(
        rules.call_json("localDateKey".into(), args).unwrap(),
        "\"2026-12-24\""
    );
}

#[test]
fn numbers_at_the_limit_do_not_fail() {
    let rules = Rules::new(vec![ClockChange {
        from: i64::MIN,
        minutes_ahead: i32::MAX,
    }]);
    for now in [i64::MIN, -1, 0, i64::MAX] {
        let session = rules.create_session(preset(), "a".repeat(100_000), i64::MAX, now, None);
        for later in [i64::MIN, 0, i64::MAX] {
            let win = window("code.exe", "", i64::MAX);
            let out = rules.evaluate_tick(
                session.clone(),
                settings(Some(Tone::Soft)),
                Some(win),
                later,
            );
            rules.next_deadline(out.session.clone(), settings(None), None, later);
            rules.stop_session(out.session, settings(None), later);
        }
        rules.week_of(vec![], now, i64::MIN, i64::MAX);
        rules.compute_diary(vec![], now);
    }
}

#[test]
fn a_wrong_call_says_why() {
    let rules = Rules::new(vec![]);
    let reason = |name: &str, args: &str| {
        rules
            .call_json(name.into(), args.into())
            .unwrap_err()
            .to_string()
    };
    assert_eq!(reason("nope", "[]"), "nope: there is no such function");
    assert_eq!(
        reason("resumeSession", "[null, 5]"),
        "resumeSession: argument 1 is not a session"
    );
    assert_eq!(
        reason("resumeSession", "{"),
        "resumeSession: the arguments are not a JSON list"
    );
}
