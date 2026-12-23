//! Every rule by its TypeScript name, with plain values in and out. The browser binding, the test
//! cases shared by all platforms and any app that prefers JSON come in through here.
use crate::counts::Counts;
use crate::js::Number;
use crate::raw::Raw;
use crate::title::EdgeProfiles;
use crate::today::{FinishAnswer, Task};
use crate::types::{
    ActiveWindow, BlockMode, BrainEvent, DailyStat, Lang, Preset, RecentTask, Sees, Session,
    Settings, Status,
};
use crate::watch::Watch;
use crate::zone::Zone;
use crate::{
    diary, engine, history, matching, moments, recent, shield, timeline, title, today, tone, watch,
};
use serde::ser::{Serialize, Serializer};
use std::fmt;

/// What stays between calls: the local time zone, the Edge profiles seen so far and the last check.
/// Only in memory. A session does not live here: it goes in and out of every call.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Memory {
    pub zone: Zone,
    pub profiles: EdgeProfiles,
    pub watch: Watch,
}

#[derive(Debug)]
pub enum CallError<E> {
    UnknownFunction,
    /// This argument (from 1) is not what the function needs.
    BadArgument(usize, &'static str),
    Output(E),
}

impl<E: fmt::Display> fmt::Display for CallError<E> {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            CallError::UnknownFunction => f.write_str("there is no such function"),
            CallError::BadArgument(at, what) => write!(f, "argument {at} is not a {what}"),
            CallError::Output(error) => error.fmt(f),
        }
    }
}

struct Args<'a>(&'a [Raw]);

type Bad = (usize, &'static str);

impl<'a> Args<'a> {
    fn raw(&self, at: usize) -> &'a Raw {
        const NULL: &Raw = &Raw::Null;
        self.0.get(at).unwrap_or(NULL)
    }
    fn text(&self, at: usize) -> Result<&'a str, Bad> {
        self.raw(at).text().ok_or((at, "text"))
    }
    fn number(&self, at: usize) -> Result<f64, Bad> {
        self.raw(at).number().ok_or((at, "number"))
    }
    fn yes(&self, at: usize) -> bool {
        self.raw(at).is_truthy()
    }
    fn session(&self, at: usize) -> Result<Session, Bad> {
        self.maybe_session(at).ok_or((at, "session"))
    }
    fn maybe_session(&self, at: usize) -> Option<Session> {
        Session::from_raw(self.raw(at))
    }
    fn settings(&self, at: usize) -> Settings {
        Settings::from_raw(self.raw(at))
    }
    fn preset(&self, at: usize) -> Result<Preset, Bad> {
        self.maybe_preset(at).ok_or((at, "preset"))
    }
    fn maybe_preset(&self, at: usize) -> Option<Preset> {
        Preset::from_raw(self.raw(at))
    }
    fn presets(&self, at: usize) -> Vec<Preset> {
        self.raw(at).items(Preset::from_raw)
    }
    fn window(&self, at: usize) -> Result<ActiveWindow, Bad> {
        self.maybe_window(at).ok_or((at, "window"))
    }
    fn maybe_window(&self, at: usize) -> Option<ActiveWindow> {
        ActiveWindow::from_raw(self.raw(at))
    }
    fn history(&self, at: usize) -> Vec<DailyStat> {
        self.raw(at).items(DailyStat::from_raw)
    }
    fn tasks(&self, at: usize) -> Vec<Task> {
        self.raw(at).items(Task::from_raw)
    }
    fn recent(&self, at: usize) -> Result<RecentTask, Bad> {
        RecentTask::from_raw(self.raw(at)).ok_or((at, "recent task"))
    }
    fn status(&self, at: usize) -> Result<Status, Bad> {
        self.text(at)
            .ok()
            .and_then(Status::from_text)
            .ok_or((at, "status"))
    }
    fn minutes_or_default(&self, at: usize) -> f64 {
        self.raw(at).number_or(engine::DEFAULT_IDLE_MINUTES)
    }
}

/// Runs a rule by name and writes its answer to `out`.
pub fn call<S: Serializer>(
    name: &str,
    args: &[Raw],
    memory: &mut Memory,
    out: S,
) -> Result<S::Ok, CallError<S::Error>> {
    let a = Args(args);
    match answer(name, &a, memory, out) {
        Ok(written) => written.map_err(CallError::Output),
        Err(None) => Err(CallError::UnknownFunction),
        Err(Some((at, what))) => Err(CallError::BadArgument(at + 1, what)),
    }
}

fn answer<S: Serializer>(
    name: &str,
    a: &Args,
    memory: &mut Memory,
    out: S,
) -> Result<Result<S::Ok, S::Error>, Option<Bad>> {
    let Memory {
        zone,
        profiles,
        watch,
    } = memory;
    Ok(match name {
        // What the caller has to tell us once.
        "setZone" => {
            *zone = Zone::from_raw(a.raw(0));
            out.serialize_none()
        }
        "constants" => CONSTANTS.serialize(out),
        "forgetLearnedBrowserProfiles" => {
            profiles.forget();
            out.serialize_none()
        }

        // Session
        "defaultSettings" => engine::default_settings(lang(a, 0)).serialize(out),
        "createSession" => engine::create_session(
            a.text(0)?,
            a.text(1)?,
            a.number(2)?,
            a.number(3)?,
            a.maybe_preset(4).as_ref(),
            a.raw(5).text(),
        )
        .serialize(out),
        "pauseSession" => {
            let minutes = a.raw(1).number();
            engine::pause_session(
                &a.session(0)?,
                minutes,
                a.number(2)?,
                a.minutes_or_default(3),
                zone,
            )
            .serialize(out)
        }
        "resumeSession" => engine::resume_session(&a.session(0)?, a.number(1)?).serialize(out),
        "allowTargetInSession" => {
            engine::allow_target_in_session(&a.session(0)?, a.text(1)?).serialize(out)
        }
        "idleThresholdMs" => num(
            engine::idle_threshold_ms(&a.session(0)?, &a.settings(1)),
            out,
        ),
        "maxObservedGapMs" => num(engine::max_observed_gap_ms(a.number(0)?), out),
        "evaluateTick" => engine::evaluate_tick(
            &a.session(0)?,
            &a.settings(1),
            a.maybe_window(2).as_ref(),
            a.number(3)?,
            zone,
            profiles,
        )
        .serialize(out),
        "evaluateTickWithVerdict" => {
            let verdict = matching::WindowEvaluation::from_raw(a.raw(3)).ok_or((3, "verdict"))?;
            let win = a.maybe_window(2);
            engine::evaluate_tick_with_verdict(
                &a.session(0)?,
                &a.settings(1),
                win.as_ref(),
                &verdict,
                a.number(4)?,
                zone,
            )
            .serialize(out)
        }
        "secondsUntilNudge" => maybe_num(
            engine::seconds_until_nudge(&a.session(0)?, &a.settings(1), a.number(2)?),
            out,
        ),
        "nextDeadlineMs" => {
            let win = a.maybe_window(2);
            engine::next_deadline_ms(&a.session(0)?, &a.settings(1), win.as_ref(), a.number(3)?)
                .serialize(out)
        }
        "liveFocusedMs" => num(
            engine::live_focused_ms(&a.session(0)?, a.number(1)?, a.minutes_or_default(2)),
            out,
        ),
        "checkpointSession" => {
            engine::checkpoint_session(&a.session(0)?, &a.settings(1), a.number(2)?, zone)
                .serialize(out)
        }
        "skipUnobservedTime" => {
            engine::skip_unobserved_time(&a.session(0)?, a.number(1)?).serialize(out)
        }
        "sessionForDisk" => engine::session_for_disk(&a.session(0)?, a.yes(1)).serialize(out),
        "restoreSession" => {
            engine::restore_session(a.raw(0), a.number(1)?, a.raw(2).number()).serialize(out)
        }
        "focusScorePercent" => num(engine::focus_score_percent(&a.session(0)?), out),
        "markAsleep" => {
            watch.mark_asleep();
            out.serialize_none()
        }
        "resetForNewSession" => {
            watch.reset_for_new_session();
            out.serialize_none()
        }
        "checkWindow" => {
            let win = a.maybe_window(2);
            watch
                .check(
                    &a.session(0)?,
                    &a.settings(1),
                    win.as_ref(),
                    a.number(3)?,
                    zone,
                    profiles,
                )
                .serialize(out)
        }
        "countShieldBlock" => {
            let raw = a.raw(1);
            let intercept = engine::ShieldIntercept {
                process_name: raw.get("processName").text_or(""),
                target: raw.get("target").text_or(""),
                is_browser: raw.get("isBrowser").is_truthy(),
            };
            watch::count_shield_block(&a.session(0)?, &intercept).serialize(out)
        }

        // Calendar and statistics
        "localDateKey" => zone.date_key(a.number(0)?).serialize(out),
        "localDateKeyDaysAgo" => zone
            .date_key_days_ago(a.number(0)?, a.number(1)?)
            .serialize(out),
        "splitAcrossDays" => {
            let parts = zone.split_across_days(a.number(0)?, a.number(1)?);
            out.collect_seq(parts.into_iter().map(|(day, ms)| (day, Number(ms))))
        }
        "scrubLegacyDistractions" => {
            history::scrub_legacy_distractions(&a.history(0), &a.presets(1)).serialize(out)
        }
        "forgetSessionHistory" => {
            history::forget_session_history(&a.session(0)?, &a.settings(1), a.number(2)?, zone)
                .serialize(out)
        }
        "focusForHistoryMs" => num(history::focus_for_history_ms(&a.session(0)?, a.yes(1)), out),
        "focusOnDayMs" => num(
            history::focus_on_day_ms(&a.session(0)?, a.yes(1), a.text(2)?),
            out,
        ),
        "mergeSessionIntoHistory" => history::merge_session_into_history(
            &a.history(0),
            &a.session(1)?,
            a.yes(2),
            a.number(3)?,
            zone,
        )
        .serialize(out),
        "computeInsights" => {
            history::compute_insights(&a.history(0), a.number(1)?, zone).serialize(out)
        }
        "daysInARow" => num(
            diary::days_in_a_row(&a.history(0), a.number(1)?, zone) as f64,
            out,
        ),
        "weekOf" => diary::week_of(
            &a.history(0),
            a.number(1)?,
            a.number(2)?,
            a.number(3)?,
            zone,
        )
        .serialize(out),
        "computeDiary" => diary::compute_diary(&a.history(0), a.number(1)?, zone).serialize(out),

        // Tasks of the day
        "todayList" => today::today_list(&a.tasks(0), a.text(1)?, zone).serialize(out),
        "addTask" => {
            let task = a.raw(1);
            let (Some(id), Some(text)) = (task.get("id").text(), task.get("text").text()) else {
                return Err(Some((1, "task with an id and a text")));
            };
            today::add_task(&a.tasks(0), id, text, a.text(2)?).serialize(out)
        }
        "setTaskDone" => {
            today::set_task_done(&a.tasks(0), a.text(1)?, a.yes(2), a.number(3)?).serialize(out)
        }
        "renameTask" => today::rename_task(&a.tasks(0), a.text(1)?, a.text(2)?).serialize(out),
        "removeTask" => today::remove_task(&a.tasks(0), a.text(1)?).serialize(out),
        "moveTask" => today::move_task(&a.tasks(0), a.text(1)?, a.number(2)?).serialize(out),
        "creditTask" => today::credit_task(
            &a.tasks(0),
            a.text(1)?,
            a.number(2)?,
            a.text(3)?,
            a.number(4)?,
            a.text(5)?,
            a.number(6).or_else(|_| a.number(2))?,
        )
        .serialize(out),
        "workedOnDay" => {
            let task = Task::from_raw(a.raw(0)).ok_or((0, "task"))?;
            num(today::worked_on_day(&task, a.text(1)?), out)
        }
        "forgetPast" => today::forget_past(&a.tasks(0)).serialize(out),
        "cleanTasks" => today::clean_tasks(a.raw(0), a.number(1)?).serialize(out),
        "carriedDays" => {
            let task = Task::from_raw(a.raw(0)).ok_or((0, "task"))?;
            num(today::carried_days(&task, a.text(1)?), out)
        }
        "answerFinish" => {
            let answer = match a.text(2)? {
                "yes" => FinishAnswer::Yes,
                "almost" => FinishAnswer::Almost,
                "later" => FinishAnswer::Later,
                _ => return Err(Some((2, "known answer"))),
            };
            today::answer_finish(&a.tasks(0), a.text(1)?, answer, a.number(3)?).serialize(out)
        }
        "stopSession" => {
            today::stop_session(&a.session(0)?, &a.settings(1), a.number(2)?, zone).serialize(out)
        }
        "toneOfSaved" => tone::tone_of_saved(a.raw(0)).serialize(out),

        // Windows and presets
        "normalizeEntry" => {
            title::normalize_entry(a.raw(0).text().unwrap_or_default()).serialize(out)
        }
        "normalizeProcess" => title::normalize_process(a.text(0)?).serialize(out),
        "isBrowserProcess" => out.serialize_bool(matching::is_browser_process(a.text(0)?)),
        "cleanBrowserTitle" => {
            let reserved = matching::reserved_of(a.maybe_preset(1).as_ref());
            title::clean_browser_title(a.text(0)?, &reserved, profiles).serialize(out)
        }
        "isNeutralWindow" => out.serialize_bool(matching::is_neutral_window(
            &a.window(0)?,
            a.maybe_preset(1).as_ref(),
            profiles,
        )),
        "friendlyTarget" => {
            matching::friendly_target(&a.window(0)?, a.maybe_preset(1).as_ref(), profiles)
                .serialize(out)
        }
        "evaluateActiveWindow" => matching::evaluate_active_window(
            &a.window(0)?,
            &a.preset(1)?,
            &a.raw(2).texts(),
            profiles,
        )
        .serialize(out),
        "isSafeDetourLabel" => out.serialize_bool(matching::is_safe_detour_label(a.text(0)?)),
        "defaultPresets" => matching::default_presets(lang(a, 0)).serialize(out),
        "entriesForWindow" => matching::entries_for_window(
            a.text(0)?,
            a.text(1)?,
            a.maybe_preset(2).as_ref(),
            Sees::from_text(a.raw(3).text()),
            profiles,
        )
        .serialize(out),
        "entriesForDetour" => matching::entries_for_detour(a.text(0)?).serialize(out),
        "sameEntry" => out.serialize_bool(matching::is_same_entry(a.text(0)?, a.text(1)?)),
        "teachPreset" => {
            let entries = matching::PresetEntries::from_raw(a.raw(1));
            matching::teach_preset(&a.preset(0)?, &entries, a.text(2)? == "allow").serialize(out)
        }
        "presetTreats" => {
            matching::preset_treats(&a.preset(0)?, &matching::PresetEntries::from_raw(a.raw(1)))
                .serialize(out)
        }

        // Focus Shield
        "isProtectedProcess" => out.serialize_bool(shield::is_protected_process(a.text(0)?)),
        "isProtectedDomain" => out.serialize_bool(shield::is_protected_domain(a.text(0)?)),
        "validateIpOrCidr" => {
            // Saved lists can hold anything: what is not text is not an address.
            shield::IpAnswer(shield::validate_ip_or_cidr(
                a.raw(0).text().unwrap_or_default(),
            ))
            .serialize(out)
        }
        "extractBlockDomains" => shield::extract_block_domains(&a.raw(0).texts()).serialize(out),
        "buildShieldPlan" => shield::build_shield_plan(&a.preset(0)?, a.number(1)?).serialize(out),
        "sessionShieldPlan" => {
            shield::session_shield_plan(&a.preset(0)?, a.number(1)?, a.number(2)?).serialize(out)
        }
        "restoredSessionShieldPlan" => {
            let mode = a
                .text(1)
                .ok()
                .and_then(BlockMode::from_text)
                .ok_or((1, "block mode"))?;
            let (session, preset) = (a.maybe_session(0), a.maybe_preset(3));
            shield::restored_session_shield_plan(
                session.as_ref(),
                mode,
                a.yes(2),
                preset.as_ref(),
                a.number(4)?,
            )
            .serialize(out)
        }
        "shieldPlanAfterTeaching" => {
            let installed = shield::InstalledShield::from_raw(a.raw(0));
            shield::shield_plan_after_teaching(&installed, &a.preset(1)?, a.number(2)?)
                .serialize(out)
        }

        // The bar at the end, recent tasks and when a bubble may show
        "addToTimeline" => {
            let mut list = a.raw(0).items(crate::types::segment_from_raw);
            timeline::add_to_timeline(&mut list, a.status(1)?, a.number(2)?);
            list.serialize(out)
        }
        "cleanTimeline" => timeline::clean_timeline(a.raw(0)).serialize(out),
        "recapKind" => timeline::recap_kind(a.status(0)?).serialize(out),
        "recapOf" => {
            timeline::recap_of(&a.raw(0).items(crate::types::segment_from_raw)).serialize(out)
        }
        "topDetour" => timeline::top_detour(&Counts::from_raw(a.raw(0))).serialize(out),
        "rememberTask" => {
            recent::remember_task(&a.raw(0).items(RecentTask::from_raw), &a.recent(1)?)
                .serialize(out)
        }
        "cleanRecentTasks" => recent::clean_recent_tasks(a.raw(0)).serialize(out),
        "recentToStart" => recent::recent_to_start(&a.recent(0)?, &a.presets(1)).serialize(out),
        "withoutMissingPresets" => {
            let saved = a.raw(0);
            let list = saved
                .get("recentTasks")
                .list()
                .map(|_| saved.get("recentTasks").items(RecentTask::from_raw));
            let tasks = saved.get("tasks");
            let tasks = tasks.list().map(|_| tasks.items(Task::from_raw));
            let last = saved.get("lastPresetId").text_or("");
            let (last, list) =
                recent::without_missing_presets(&last, list.as_deref(), &a.presets(1));
            Cleaned {
                last_preset_id: last,
                recent_tasks: list,
                tasks: tasks.map(|tasks| today::forget_missing_presets(&tasks, &a.presets(1))),
            }
            .serialize(out)
        }
        "shortTask" => {
            recent::short_task(a.text(0)?, a.raw(1).number_or(32.0) as usize).serialize(out)
        }
        "keepNudgeMirror" => {
            let is_kept = moments::keep_nudge_mirror(a.maybe_session(1).as_ref());
            is_kept.then_some(a.raw(0)).serialize(out)
        }
        "needsBusyCheck" => out.serialize_bool(moments::needs_busy_check(a.text(0)?, a.yes(1))),
        "planBubble" => moments::plan_bubble(a.text(0)?, a.yes(1), a.yes(2)).serialize(out),
        "releaseHeld" => {
            moments::release_held(BrainEvent::from_raw(a.raw(0)), a.maybe_session(1).as_ref())
                .serialize(out)
        }
        "wantsMotivationTimer" => out.serialize_bool(moments::wants_motivation_timer(
            &a.settings(0),
            a.maybe_session(1).as_ref(),
        )),
        "mayShowScheduledMotivation" => out.serialize_bool(moments::may_show_scheduled_motivation(
            &a.settings(0),
            a.maybe_session(1).as_ref(),
        )),
        _ => return Err(None),
    })
}

/// The numbers and names an app needs too. Bindings keep their own copy, and their tests compare it
/// with this one.
#[derive(serde::Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
struct Constants {
    back_on_track_ms: Number,
    max_nudges: Number,
    max_nudges_soft: Number,
    unlisted_grace: Number,
    pause_reminder_ms: Number,
    idle_recheck_ms: [Number; 3],
    resume_window_ms: Number,
    intercept_repeat_ms: Number,
    shield_plan_margin_ms: Number,
    timeline_limit: usize,
    recent_limit: usize,
    max_tray_recent: usize,
    max_task_text: usize,
    max_open_tasks: usize,
    other_site_key: &'static str,
    other_app_key: &'static str,
    other_legacy_key: &'static str,
}

const CONSTANTS: Constants = Constants {
    back_on_track_ms: Number(engine::BACK_ON_TRACK_MS),
    max_nudges: Number(engine::MAX_NUDGES),
    max_nudges_soft: Number(tone::MAX_NUDGES_SOFT),
    unlisted_grace: Number(tone::UNLISTED_GRACE),
    pause_reminder_ms: Number(tone::PAUSE_REMINDER_MS),
    idle_recheck_ms: [
        Number(engine::IDLE_RECHECK_MS[0]),
        Number(engine::IDLE_RECHECK_MS[1]),
        Number(engine::IDLE_RECHECK_MS[2]),
    ],
    resume_window_ms: Number(engine::RESUME_WINDOW_MS),
    intercept_repeat_ms: Number(watch::INTERCEPT_REPEAT_MS),
    shield_plan_margin_ms: Number(shield::SHIELD_PLAN_MARGIN_MS),
    timeline_limit: timeline::TIMELINE_LIMIT,
    recent_limit: recent::RECENT_LIMIT,
    max_tray_recent: recent::MAX_TRAY_RECENT,
    max_task_text: today::MAX_TASK_TEXT,
    max_open_tasks: today::MAX_OPEN_TASKS,
    other_site_key: matching::OTHER_SITE_KEY,
    other_app_key: matching::OTHER_APP_KEY,
    other_legacy_key: matching::OTHER_LEGACY_KEY,
};

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Cleaned {
    last_preset_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    recent_tasks: Option<Vec<RecentTask>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    tasks: Option<Vec<Task>>,
}

/// An unknown language is English, as everywhere in the apps.
fn lang(a: &Args, at: usize) -> Lang {
    a.raw(at)
        .text()
        .and_then(Lang::from_text)
        .unwrap_or_default()
}

fn num<S: Serializer>(value: f64, out: S) -> Result<S::Ok, S::Error> {
    crate::js::number(&value, out)
}

fn maybe_num<S: Serializer>(value: Option<f64>, out: S) -> Result<S::Ok, S::Error> {
    crate::js::maybe_number(&value, out)
}
