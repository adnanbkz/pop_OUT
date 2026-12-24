// Cross-platform abstraction for OS window tracking, idle detection, and autostart.
// On Windows, backed by native Win32 event hooks (SetWinEventHook + GetLastInputInfo)
// with zero polling loops. On non-Windows hosts, provides a clean no-op stub so
// unit tests and cross-platform builds remain clean.
use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};

pub mod shield;
#[cfg(windows)]
mod toast;

#[cfg(windows)]
mod win32;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ActiveWindowInfo {
    pub process_name: String,
    pub window_title: String,
    pub exe_path: String,
    pub is_self: bool,
    pub idle_seconds: u64,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RunningAppInfo {
    pub process_name: String,
    pub window_title: String,
    pub exe_path: String,
}

pub fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Which process the window-title hook should listen to, given the app now in front:
/// that app, or none when it is pop_OUT itself (its own titles don't matter) or unknown (0).
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn title_watch_pid(foreground_pid: u32, own_pid: u32) -> Option<u32> {
    (foreground_pid != 0 && foreground_pid != own_pid).then_some(foreground_pid)
}

/// The window in front when Windows reports a change: the one there `now`, or the `reported` one if
/// there is none yet (0). They can differ: when the pet comes out Windows names it, although the app
/// the person is using stays in front.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn window_in_front(reported: isize, now: isize) -> isize {
    if now == 0 {
        reported
    } else {
        now
    }
}

/// True when the main window does not know yet that `info` is in front. `heard` is the last (program,
/// title) it was told or got when it asked: both count, because it keeps the last answer either way.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn is_news(heard: &mut (String, String), info: &ActiveWindowInfo) -> bool {
    let key = (info.process_name.clone(), info.window_title.clone());
    let news = *heard != key;
    *heard = key;
    news
}

/// The window somebody is using, to remember it when Windows reports a change: the one in front `now`,
/// or the `reported` one if they pressed the pet right after. Never the pet; None if there is no other.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn window_to_remember(reported: isize, now: isize, pet: isize) -> Option<isize> {
    [now, reported].into_iter().find(|&window| window != 0 && window != pet)
}

/// Extract the executable file name (e.g. "Code.exe") from a full Windows or Unix path.
pub fn basename_from_path(path: &str) -> String {
    path.rsplit(['\\', '/'])
        .next()
        .unwrap_or("")
        .trim()
        .to_string()
}

/// Filter and deduplicate visible applications by lowercase process name.
pub fn dedupe_running_apps(apps: Vec<RunningAppInfo>) -> Vec<RunningAppInfo> {
    let mut seen = std::collections::HashSet::new();
    let mut out = Vec::new();
    for app in apps {
        let key = app.process_name.to_lowercase();
        if key.is_empty() || is_shell_noise(&key) {
            continue;
        }
        if seen.insert(key) {
            out.push(app);
        }
    }
    out.sort_by_key(|a| a.process_name.to_lowercase());
    out
}

fn is_shell_noise(proc_lower: &str) -> bool {
    matches!(
        proc_lower,
        "textinputhost.exe"
            | "searchhost.exe"
            | "searchapp.exe"
            | "shellexperiencehost.exe"
            | "startmenuexperiencehost.exe"
            | "systemsettings.exe"
            | "applicationframehost.exe"
            | "dwm.exe"
            | "pop-out-windows.exe"
            | "pop_out.exe"
    )
}

pub fn query_active_window() -> ActiveWindowInfo {
    #[cfg(windows)]
    {
        win32::query_active_window()
    }
    #[cfg(not(windows))]
    {
        ActiveWindowInfo {
            process_name: String::new(),
            window_title: String::new(),
            exe_path: String::new(),
            is_self: false,
            idle_seconds: 0,
            timestamp: now_millis(),
        }
    }
}

pub fn list_running_apps() -> Vec<RunningAppInfo> {
    #[cfg(windows)]
    {
        dedupe_running_apps(win32::list_running_apps())
    }
    #[cfg(not(windows))]
    {
        Vec::new()
    }
}

pub fn start_window_monitor<F>(on_change: F)
where
    F: Fn(ActiveWindowInfo) + Send + Sync + 'static,
{
    #[cfg(windows)]
    {
        win32::start_window_monitor(on_change);
    }
    #[cfg(not(windows))]
    {
        let _ = on_change;
    }
}

/// OS notifications pop_OUT reacts to. Windows pushes all of them; nothing polls.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[cfg_attr(not(windows), allow(dead_code))]
pub enum SystemEvent {
    /// The PC is about to sleep or hibernate (ms timestamp).
    Suspend(u64),
    /// The PC woke up (ms timestamp).
    Resume(u64),
    /// The user is back: moved the mouse after being idle, or unlocked the session.
    UserReturned,
    /// Windows is shutting down or signing out. The handler may block briefly to save.
    EndSession,
    /// Monitors were added, removed, rearranged or changed resolution.
    DisplayChanged,
    /// One of the user's global shortcuts was pressed: the command it stands for (see hotkeys.rs).
    Hotkey(&'static str),
}

pub fn start_system_monitor<F>(on_event: F)
where
    F: Fn(SystemEvent) + Send + Sync + 'static,
{
    #[cfg(windows)]
    {
        win32::start_system_monitor(on_event);
    }
    #[cfg(not(windows))]
    {
        let _ = on_event;
    }
}

/// Show a Windows notification (see notify.rs) that leaves Action Center at `expires_at` (Windows
/// time) or on restart. False when Windows won't show one for pop_OUT (not installed with a Start
/// menu shortcut, or notifications are off); the pet speaks then.
pub fn show_toast<F>(app_id: &str, tag: &str, xml: &str, expires_at: i64, on_click: F) -> bool
where
    F: Fn(String) + Send + 'static,
{
    #[cfg(windows)]
    {
        toast::show(app_id, tag, xml, expires_at, on_click)
    }
    #[cfg(not(windows))]
    {
        let _ = (app_id, tag, xml, expires_at, on_click);
        false
    }
}

/// Take a Windows notification away (screen and Action Center).
pub fn remove_toast(app_id: &str, tag: &str) {
    #[cfg(windows)]
    {
        toast::remove(app_id, tag);
    }
    #[cfg(not(windows))]
    {
        let _ = (app_id, tag);
    }
}

/// Register the global shortcuts (None removes them). Returns a bit per shortcut Windows refused.
pub fn set_hotkeys(modifiers: Option<u32>) -> u32 {
    #[cfg(windows)]
    {
        win32::set_hotkeys(modifiers.unwrap_or(0))
    }
    #[cfg(not(windows))]
    {
        let _ = modifiers;
        0
    }
}

pub fn watch_user_return(enabled: bool) {
    #[cfg(windows)]
    {
        win32::watch_user_return(enabled);
    }
    #[cfg(not(windows))]
    {
        let _ = enabled;
    }
}

/// Added to the "start with Windows" command, so a launch at sign-in starts quietly in the tray
/// instead of opening the main window over whatever the user is doing.
pub const AUTOSTART_ARG: &str = "--autostart";

/// The command saved under HKCU\...\Run: the quoted path to pop_OUT plus AUTOSTART_ARG.
pub fn autostart_command(exe: &str) -> String {
    format!("\"{exe}\" {AUTOSTART_ARG}")
}

/// True when Windows started this copy at sign-in (the Run entry above).
pub fn is_autostart_launch<I, S>(args: I) -> bool
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    args.into_iter().skip(1).any(|a| a.as_ref() == AUTOSTART_ARG)
}

pub fn get_autostart() -> bool {
    #[cfg(windows)]
    {
        win32::get_autostart()
    }
    #[cfg(not(windows))]
    {
        false
    }
}

pub fn set_autostart(enabled: bool) -> bool {
    #[cfg(windows)]
    {
        win32::set_autostart(enabled)
    }
    #[cfg(not(windows))]
    {
        let _ = enabled;
        false
    }
}

pub fn record_allowed_window() {
    #[cfg(windows)]
    {
        win32::record_allowed_window();
    }
}

/// Opens a folder in the file explorer (the real one, not whatever PATH says).
pub fn open_folder(dir: &std::path::Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        let explorer = shield::explorer_program()?;
        std::process::Command::new(explorer)
            .arg(dir)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("could not open the folder: {e}"))
    }
    #[cfg(not(windows))]
    {
        let _ = dir;
        Err("not available here".into())
    }
}

/// Does `work` (showing the pet) and leaves the keyboard with the window that had it.
pub fn keep_keyboard(work: impl FnOnce()) {
    #[cfg(windows)]
    {
        win32::keep_keyboard(work);
    }
    #[cfg(not(windows))]
    {
        work();
    }
}

/// Tells the pet's window apart from every other one (see give_back_keyboard).
#[cfg(windows)]
pub fn set_pet_window(hwnd: isize) {
    win32::set_pet_window(hwnd);
}

/// The press on the pet is over: the window somebody was using gets the keyboard back. Only Windows gives
/// it to the pet; on the other systems its window is made in a way that never takes it.
pub fn give_back_keyboard() {
    #[cfg(windows)]
    {
        win32::give_back_keyboard();
    }
}

/// Brings the last work window to the front. "same": it already is; "gone": it was closed;
/// "refused": Windows did not allow it.
pub fn return_to_work() -> &'static str {
    #[cfg(windows)]
    {
        win32::return_to_work()
    }
    #[cfg(not(windows))]
    {
        "gone"
    }
}

/// Values of Windows' QUERY_USER_NOTIFICATION_STATE that mean "don't pop up now": the PC is
/// locked or on the screen saver (1), a full-screen app or presentation settings are on (2), a
/// full-screen game or video runs (3), presentation mode is on (4), or Windows' "quiet time"
/// (6: the first hour on a new account or after a Windows upgrade, when apps are asked to hold
/// notifications). Windows uses the same answer to hold back its own notifications.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn notification_state_is_busy(state: i32) -> bool {
    matches!(state, 1..=4 | 6)
}

/// True while the user is in a full-screen app, a game or a presentation. Asked only when a
/// bubble is about to show, never on a timer.
pub fn user_is_busy() -> bool {
    #[cfg(windows)]
    {
        win32::user_is_busy()
    }
    #[cfg(not(windows))]
    {
        false
    }
}

/// Center of the monitor showing the window in front (the one the user is working in), so a
/// walking nudge can go where the user is looking. None when Windows can't tell.
pub fn foreground_monitor_center() -> Option<(i32, i32)> {
    #[cfg(windows)]
    {
        win32::foreground_monitor_center()
    }
    #[cfg(not(windows))]
    {
        None
    }
}

pub fn enforce_window_shield(expected_process: &str, close_app: bool) -> bool {
    #[cfg(windows)]
    {
        win32::enforce_window_shield(expected_process, close_app)
    }
    #[cfg(not(windows))]
    {
        let _ = (expected_process, close_app);
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn going_back_to_a_window_is_news_after_asking_about_another() {
        let window = |program: &str, title: &str| ActiveWindowInfo {
            process_name: program.into(),
            window_title: title.into(),
            exe_path: String::new(),
            is_self: false,
            idle_seconds: 0,
            timestamp: 0,
        };
        let (work, ours) = (window("Code.exe", "main.rs"), window("pop-out.exe", "pop_OUT"));
        let mut heard = Default::default();
        assert!(is_news(&mut heard, &work));
        assert!(!is_news(&mut heard, &work), "the same window twice");
        // Windows did not say that pop_OUT came to the front, but a session that starts asks.
        is_news(&mut heard, &ours);
        assert!(is_news(&mut heard, &work), "or the session would go on \"between windows\"");
        assert!(is_news(&mut heard, &window("Code.exe", "other.rs")), "another title");
    }

    #[test]
    fn the_pet_is_never_the_window_somebody_is_using() {
        const PET: isize = 7;
        // They change to another window: that one.
        assert_eq!(window_to_remember(20, 20, PET), Some(20));
        // They press the pet: nothing new, so the one from before stays.
        assert_eq!(window_to_remember(PET, PET, PET), None);
        // They change windows and press the pet at once, before this hears of the change.
        assert_eq!(window_to_remember(20, PET, PET), Some(20));
        // The pet comes out by itself, and the app they use stays in front.
        assert_eq!(window_to_remember(PET, 20, PET), Some(20));
        // Between two windows there is a moment with none.
        assert_eq!(window_to_remember(PET, 0, PET), None);
        assert_eq!(window_to_remember(20, 0, PET), Some(20));
    }

    #[test]
    fn a_launch_at_sign_in_is_recognised_and_starts_quietly() {
        assert_eq!(
            autostart_command("C:\\Program Files\\pop_OUT\\pop_OUT.exe"),
            "\"C:\\Program Files\\pop_OUT\\pop_OUT.exe\" --autostart"
        );
        assert!(is_autostart_launch(["pop_OUT.exe", "--autostart"]));
        assert!(!is_autostart_launch(["pop_OUT.exe"]));
        assert!(!is_autostart_launch(["--autostart"]), "the program path itself never counts");
        assert!(!is_autostart_launch(["pop_OUT.exe", "--autostart-now"]));
    }

    #[test]
    fn full_screen_presentation_and_lock_screen_count_as_busy() {
        // QUNS_NOT_PRESENT, QUNS_BUSY, QUNS_RUNNING_D3D_FULL_SCREEN, QUNS_PRESENTATION_MODE,
        // QUNS_QUIET_TIME
        for busy in [1, 2, 3, 4, 6] {
            assert!(notification_state_is_busy(busy), "{busy}");
        }
        // QUNS_ACCEPTS_NOTIFICATIONS, QUNS_APP, and an unknown value
        for free in [5, 7, 0] {
            assert!(!notification_state_is_busy(free), "{free}");
        }
    }

    #[test]
    fn title_hook_follows_only_the_app_in_front() {
        assert_eq!(title_watch_pid(4242, 100), Some(4242));
        assert_eq!(title_watch_pid(100, 100), None);
        assert_eq!(title_watch_pid(0, 100), None);
    }

    #[test]
    fn news_about_another_window_does_not_hide_the_one_in_front() {
        assert_eq!(window_in_front(1, 1), 1);
        assert_eq!(window_in_front(1, 2), 2);
        assert_eq!(window_in_front(1, 0), 1);
    }

    #[test]
    fn extracts_windows_exe_basename() {
        assert_eq!(
            basename_from_path(r"C:\Program Files\Microsoft VS Code\Code.exe"),
            "Code.exe"
        );
        assert_eq!(basename_from_path("/usr/bin/code"), "code");
        assert_eq!(basename_from_path(""), "");
    }

    #[test]
    fn dedupes_and_filters_shell_noise() {
        let raw = vec![
            RunningAppInfo {
                process_name: "Code.exe".into(),
                window_title: "Window 1".into(),
                exe_path: String::new(),
            },
            RunningAppInfo {
                process_name: "code.exe".into(),
                window_title: "Window 2".into(),
                exe_path: String::new(),
            },
            RunningAppInfo {
                process_name: "TextInputHost.exe".into(),
                window_title: "Windows Input".into(),
                exe_path: String::new(),
            },
            RunningAppInfo {
                process_name: "Discord.exe".into(),
                window_title: "#general".into(),
                exe_path: String::new(),
            },
        ];
        let res = dedupe_running_apps(raw);
        assert_eq!(res.len(), 2);
        assert_eq!(res[0].process_name, "Code.exe");
        assert_eq!(res[1].process_name, "Discord.exe");
    }
}
