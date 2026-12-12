use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusSnapshot {
    revision: u64,
    available: bool,
    backend: Option<&'static str>,
    active: Option<String>,
    last_external: Option<String>,
    /// Every app with an open window, for the picker. Sorted, each app once, pop_OUT left out.
    open_apps: Vec<String>,
    /// No keyboard or mouse input for the "away" delay.
    idle: bool,
    /// The screen is locked or covered by the screensaver.
    locked: bool,
    /// An idle detector runs, so the "away" setting has an effect.
    idle_available: bool,
    #[serde(skip)]
    session_locked: bool,
    #[serde(skip)]
    screensaver_active: bool,
}

/// One change reported by an idle or screen-lock detector.
#[derive(Clone, Copy, Debug)]
pub enum Presence {
    IdleDetector(bool),
    Idle(bool),
    SessionLocked(bool),
    ScreenSaver(bool),
}

impl FocusSnapshot {
    /// Applies one detector reading. Returns false when nothing changed, so no event is sent.
    fn apply(
        &mut self,
        backend: Option<&'static str>,
        active: Option<String>,
        open_apps: Vec<String>,
    ) -> bool {
        if self.backend == backend && self.active == active && self.open_apps == open_apps {
            return false;
        }
        // Remember the last real app so the picker can still offer it after you switch back.
        if active.is_some() {
            self.last_external.clone_from(&active);
        }
        self.revision += 1;
        self.backend = backend;
        self.available = backend.is_some();
        self.active = active;
        self.open_apps = open_apps;
        true
    }

    /// Applies an idle or lock change. Returns false when what the UI sees did not change.
    fn apply_presence(&mut self, change: Presence) -> bool {
        let before = (self.idle, self.locked, self.idle_available);
        match change {
            Presence::IdleDetector(available) => {
                self.idle_available = available;
                self.idle &= available;
            }
            Presence::Idle(idle) => self.idle = idle && self.idle_available,
            Presence::SessionLocked(locked) => self.session_locked = locked,
            Presence::ScreenSaver(active) => self.screensaver_active = active,
        }
        // Several sources can report a lock; the screen counts as locked while any of them says so.
        self.locked = self.session_locked || self.screensaver_active;
        if (self.idle, self.locked, self.idle_available) == before {
            return false;
        }
        self.revision += 1;
        true
    }
}

/// How long without input counts as "away". Matches the Windows app's default.
const DEFAULT_AWAY_MS: u32 = 5 * 60_000;

type ArmIdle = Box<dyn Fn(u32) + Send>;

struct AwaySetting {
    timeout_ms: u32,
    detectors: Vec<ArmIdle>,
}

impl Default for AwaySetting {
    fn default() -> Self {
        Self {
            timeout_ms: DEFAULT_AWAY_MS,
            detectors: Vec::new(),
        }
    }
}

#[derive(Default)]
pub struct FocusState {
    snapshot: Mutex<FocusSnapshot>,
    away: Mutex<AwaySetting>,
}

#[tauri::command]
pub fn focus_snapshot(state: State<'_, FocusState>) -> FocusSnapshot {
    state.snapshot.lock().unwrap().clone()
}

fn away_timeout_ms(minutes: u32) -> u32 {
    minutes.clamp(1, 60) * 60_000
}

/// Changes the "away" delay. Idle detectors are re-armed with it; changing the setting takes a
/// click, so the user is active at that moment and every detector starts from "not idle".
#[tauri::command]
pub async fn set_away_minutes(app: AppHandle, minutes: u32) {
    let timeout = away_timeout_ms(minutes);
    let _ = tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<FocusState>();
        let mut away = state.away.lock().unwrap();
        if away.timeout_ms != timeout {
            away.timeout_ms = timeout;
            for arm in &away.detectors {
                arm(timeout);
            }
        }
    })
    .await;
}

/// Arms an idle detector now with the current delay, and again whenever the setting changes.
#[cfg(target_os = "linux")]
fn on_away_setting(app: &AppHandle, arm: impl Fn(u32) + Send + 'static) {
    let state = app.state::<FocusState>();
    let mut away = state.away.lock().unwrap();
    arm(away.timeout_ms);
    away.detectors.push(Box::new(arm));
}

/// The names pop_OUT's own window can have. Desktops report it differently: the binary name on
/// native Wayland, a capitalized X11 class ("Pop-out-desktop") under XWayland, and possibly the
/// app identifier. pop_OUT must never count itself as a work app or as a distraction.
pub struct OwnIds(Vec<String>);

impl OwnIds {
    pub fn new(identifier: &str, exe_name: Option<String>) -> Self {
        let mut ids = vec![
            env!("CARGO_PKG_NAME").to_lowercase(),
            identifier.to_lowercase(),
            "pop_out".to_owned(),
        ];
        ids.extend(exe_name.map(|name| name.to_lowercase()));
        ids.sort();
        ids.dedup();
        Self(ids)
    }

    fn contains(&self, id: &str) -> bool {
        self.0.iter().any(|own| own.eq_ignore_ascii_case(id))
    }
}

/// Turns a raw app ID or X11 class into the name shown in the picker, or None when it is
/// empty, malformed or pop_OUT itself.
fn clean_app_id(raw: &str, own: &OwnIds) -> Option<String> {
    let id = raw.trim();
    if id.is_empty() || id.chars().any(char::is_control) || own.contains(id) {
        None
    } else {
        Some(id.to_owned())
    }
}

/// The picker's list of open apps: cleaned like the active app, each app once (X11 and Wayland
/// can report one app in different cases), sorted alphabetically.
fn open_app_list(ids: impl IntoIterator<Item = String>, own: &OwnIds) -> Vec<String> {
    let mut apps: Vec<String> = Vec::new();
    for id in ids {
        if let Some(id) = clean_app_id(&id, own) {
            if !apps.iter().any(|seen| seen.eq_ignore_ascii_case(&id)) {
                apps.push(id);
            }
        }
    }
    apps.sort_by_key(|id| id.to_lowercase());
    apps
}

/// WM_CLASS holds two NUL-terminated strings: the instance name, then the application class.
/// pop_OUT uses the class because it stays the same across windows of one app.
fn parse_wm_class(value: &[u8]) -> Option<String> {
    let class = value.split(|byte| *byte == 0).nth(1)?;
    Some(String::from_utf8_lossy(class).into_owned())
}

/// Picks the detector. XDG_SESSION_TYPE wins; without it, a Wayland socket means Wayland.
fn is_wayland_session(session_type: &str, has_wayland_socket: bool) -> bool {
    session_type == "wayland" || (session_type != "x11" && has_wayland_socket)
}

#[cfg(target_os = "linux")]
fn update(app: &AppHandle, change: impl FnOnce(&mut FocusSnapshot) -> bool) {
    let state = app.state::<FocusState>();
    let mut current = state.snapshot.lock().unwrap();
    if !change(&mut current) {
        return;
    }
    let snapshot = current.clone();
    drop(current);
    let _ = app.emit("active-app", snapshot);
}

#[cfg(target_os = "linux")]
fn publish(
    app: &AppHandle,
    backend: Option<&'static str>,
    active: Option<String>,
    open_apps: Vec<String>,
) {
    update(app, |snapshot| snapshot.apply(backend, active, open_apps));
}

#[cfg(target_os = "linux")]
pub fn set_presence(app: &AppHandle, change: Presence) {
    update(app, |snapshot| snapshot.apply_presence(change));
}

#[cfg(target_os = "linux")]
mod wayland;

#[cfg(target_os = "linux")]
mod x11;

pub fn start(app: AppHandle) {
    #[cfg(target_os = "linux")]
    {
        let exe_name = std::env::current_exe().ok().and_then(|path| {
            path.file_name()
                .map(|name| name.to_string_lossy().into_owned())
        });
        let own = OwnIds::new(&app.config().identifier, exe_name);
        std::thread::spawn(move || {
            let session = std::env::var("XDG_SESSION_TYPE").unwrap_or_default();
            let socket = std::env::var_os("WAYLAND_DISPLAY").is_some()
                || std::env::var_os("WAYLAND_SOCKET").is_some();
            let _ = if is_wayland_session(&session, socket) {
                wayland::watch(&app, &own)
            } else {
                x11::watch(&app, &own)
            };
            // The display connection is gone: fall back to a manual timer that never looks idle.
            publish(&app, None, None, Vec::new());
            set_presence(&app, Presence::IdleDetector(false));
        });
    }
    #[cfg(not(target_os = "linux"))]
    let _ = app;
}

#[cfg(test)]
mod tests {
    use super::*;

    fn own() -> OwnIds {
        OwnIds::new("io.github.adnanbkz.popout", Some("pop-out-desktop".into()))
    }

    #[test]
    fn own_window_is_never_an_app_under_any_name() {
        let own = own();
        for name in [
            "pop-out-desktop",
            "Pop-out-desktop",
            "io.github.adnanbkz.popout",
            "pop_OUT",
            "  pop-out-desktop  ",
        ] {
            assert_eq!(clean_app_id(name, &own), None, "{name}");
        }
        assert_eq!(clean_app_id(" editor ", &own), Some("editor".into()));
    }

    #[test]
    fn a_renamed_binary_is_still_recognized() {
        let own = OwnIds::new("io.github.adnanbkz.popout", Some("pop-out.AppImage".into()));
        assert_eq!(clean_app_id("POP-OUT.APPIMAGE", &own), None);
    }

    #[test]
    fn empty_or_control_character_ids_are_ignored() {
        let own = own();
        assert_eq!(clean_app_id("", &own), None);
        assert_eq!(clean_app_id("   ", &own), None);
        assert_eq!(clean_app_id("bad\nname", &own), None);
        assert_eq!(clean_app_id("tab\tname", &own), None);
    }

    #[test]
    fn wm_class_uses_the_application_class() {
        assert_eq!(parse_wm_class(b"code\0Code\0"), Some("Code".into()));
        assert_eq!(parse_wm_class(b"navigator\0firefox\0"), Some("firefox".into()));
        // A class with no instance part, or no class at all.
        assert_eq!(parse_wm_class(b"\0Term\0"), Some("Term".into()));
        assert_eq!(parse_wm_class(b"onlyinstance"), None);
        assert_eq!(parse_wm_class(b""), None);
    }

    #[test]
    fn session_type_picks_the_detector() {
        assert!(is_wayland_session("wayland", false));
        assert!(!is_wayland_session("x11", true));
        assert!(is_wayland_session("", true));
        assert!(is_wayland_session("tty", true));
        assert!(!is_wayland_session("", false));
    }

    #[test]
    fn identical_readings_do_not_send_an_event() {
        let mut snapshot = FocusSnapshot::default();
        assert!(snapshot.apply(Some("wayland"), Some("editor".into()), Vec::new()));
        assert_eq!(snapshot.revision, 1);
        assert!(!snapshot.apply(Some("wayland"), Some("editor".into()), Vec::new()));
        assert_eq!(snapshot.revision, 1);
    }

    #[test]
    fn last_external_survives_switching_back_to_pop_out() {
        let mut snapshot = FocusSnapshot::default();
        snapshot.apply(Some("x11"), Some("Code".into()), Vec::new());
        snapshot.apply(Some("x11"), None, Vec::new());
        assert!(snapshot.available);
        assert_eq!(snapshot.active, None);
        assert_eq!(snapshot.last_external.as_deref(), Some("Code"));
    }

    #[test]
    fn losing_the_detector_marks_detection_unavailable() {
        let mut snapshot = FocusSnapshot::default();
        snapshot.apply(Some("wayland"), Some("editor".into()), Vec::new());
        assert!(snapshot.apply(None, None, Vec::new()));
        assert!(!snapshot.available);
        assert_eq!(snapshot.backend, None);
    }

    #[test]
    fn opening_or_closing_an_app_sends_one_event() {
        let mut snapshot = FocusSnapshot::default();
        let open = || vec!["editor".to_owned(), "foot".to_owned()];
        assert!(snapshot.apply(Some("wayland"), Some("editor".into()), open()));
        assert_eq!(snapshot.open_apps, open());
        assert!(!snapshot.apply(Some("wayland"), Some("editor".into()), open()));
        assert!(snapshot.apply(Some("wayland"), Some("editor".into()), vec!["editor".into()]));
        assert_eq!(snapshot.revision, 2);
    }

    #[test]
    fn open_apps_are_listed_once_sorted_and_without_pop_out() {
        let ids = [
            "foot", "Firefox", "pop-out-desktop", "firefox", " code ", "", "Pop-out-desktop",
        ];
        let apps = open_app_list(ids.map(String::from), &own());
        assert_eq!(apps, ["code", "Firefox", "foot"]);
        assert!(open_app_list(Vec::new(), &own()).is_empty());
    }

    #[test]
    fn going_idle_and_coming_back_each_send_one_event() {
        let mut snapshot = FocusSnapshot::default();
        assert!(snapshot.apply_presence(Presence::IdleDetector(true)));
        assert!(snapshot.idle_available);
        assert!(snapshot.apply_presence(Presence::Idle(true)));
        assert!(snapshot.idle);
        let revision = snapshot.revision;
        assert!(!snapshot.apply_presence(Presence::Idle(true)));
        assert_eq!(snapshot.revision, revision);
        assert!(snapshot.apply_presence(Presence::Idle(false)));
        assert!(!snapshot.idle);
    }

    #[test]
    fn idle_needs_a_running_detector() {
        let mut snapshot = FocusSnapshot::default();
        // A reading without a detector is ignored.
        assert!(!snapshot.apply_presence(Presence::Idle(true)));
        assert!(!snapshot.idle);
        snapshot.apply_presence(Presence::IdleDetector(true));
        snapshot.apply_presence(Presence::Idle(true));
        // Losing the detector clears idle, so a session can't stay paused forever.
        assert!(snapshot.apply_presence(Presence::IdleDetector(false)));
        assert!(!snapshot.idle);
        assert!(!snapshot.idle_available);
    }

    #[test]
    fn the_screen_is_locked_while_any_source_says_so() {
        let mut snapshot = FocusSnapshot::default();
        assert!(snapshot.apply_presence(Presence::SessionLocked(true)));
        assert!(snapshot.locked);
        // The screensaver starts too: still locked, nothing new for the UI.
        assert!(!snapshot.apply_presence(Presence::ScreenSaver(true)));
        // logind unlocks first; the screensaver still covers the screen.
        assert!(!snapshot.apply_presence(Presence::SessionLocked(false)));
        assert!(snapshot.locked);
        assert!(snapshot.apply_presence(Presence::ScreenSaver(false)));
        assert!(!snapshot.locked);
    }

    #[test]
    fn the_away_delay_stays_between_one_minute_and_an_hour() {
        assert_eq!(away_timeout_ms(5), 300_000);
        assert_eq!(away_timeout_ms(0), 60_000);
        assert_eq!(away_timeout_ms(10_000), 3_600_000);
    }
}
