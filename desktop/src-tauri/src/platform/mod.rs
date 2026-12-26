// What pop_OUT needs from the system it runs on: one list of functions, the same for Windows, Linux
// and macOS. The rest of the app only knows this file. Each system answers in a file of its own,
// with a function of the same name for each one here:
//
//   windows.rs  the native Win32 event hooks (win32.rs), notifications (toast.rs), network block (shield.rs)
//   linux.rs    crates/popout-linux
//   macos.rs    crates/popout-macos
//
// Nothing here polls: every system tells us when something happens. What a system cannot do, it says
// in `info()`, and the window hides it or explains it.
use crate::hotkeys::Combo;
use crate::notify::Notice;
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

// The network block exists on Windows only. Its rules (what may be blocked) are checked everywhere,
// but on the other systems nothing uses them.
#[cfg_attr(not(windows), allow(dead_code))]
pub mod shield;
#[cfg(windows)]
mod toast;
#[cfg(windows)]
mod win32;

#[cfg(target_os = "linux")]
#[path = "linux.rs"]
mod system;
#[cfg(target_os = "macos")]
#[path = "macos.rs"]
mod system;
#[cfg(windows)]
#[path = "windows.rs"]
mod system;

#[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
compile_error!("pop_OUT runs on Windows, Linux and macOS");

/// How much the system tells about the window in front (the same three as in popout-core).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(windows, allow(dead_code))]
pub enum Sees {
    /// The app and the title of its window.
    Titles,
    /// Only the app: a browser is one app, whatever page it is on.
    Apps,
    /// Not even the app: the session is a timer the user runs.
    Nothing,
}

/// The system, and what pop_OUT can do on it here and now. The window asks for it when it loads
/// (`platform_info`) and gets it again when it changes ("platform-changed").
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PlatformInfo {
    /// "windows", "linux" or "macos".
    pub system: &'static str,
    pub sees: Sees,
    /// Tell how long nobody has touched the computer.
    pub idle: bool,
    /// Put the pet's window anywhere, above the others.
    pub floating_pet: bool,
    /// Stop websites and addresses from loading. Windows only.
    pub network_block: bool,
    /// An icon next to the clock.
    pub tray: bool,
    /// Start when the user signs in.
    pub autostart: bool,
    /// Minimize the window of a blocked app.
    pub put_away: bool,
    /// Ask a blocked app to close.
    pub close_apps: bool,
    /// Bring the last work window to the front.
    pub go_back: bool,
    /// Shortcuts that work with another app in front.
    pub hotkeys: bool,
    /// The system's own notifications.
    pub notices: bool,
    /// Buttons in them.
    pub notice_buttons: bool,
    /// The pet's window died too many times: it stays in the main one until pop_OUT starts again.
    pub pet_failed: bool,
}

static PET_FAILED: AtomicBool = AtomicBool::new(false);

/// From now on `info()` says so.
pub fn pet_failed() {
    PET_FAILED.store(true, Ordering::Relaxed);
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ActiveWindowInfo {
    pub process_name: String,
    pub window_title: String,
    pub exe_path: String,
    pub is_self: bool,
    pub idle_seconds: u64,
    pub timestamp: u64,
    /// What the system could tell this time. It can change while pop_OUT runs.
    pub sees: Sees,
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
#[cfg(any(windows, test))]
pub(crate) fn title_watch_pid(foreground_pid: u32, own_pid: u32) -> Option<u32> {
    (foreground_pid != 0 && foreground_pid != own_pid).then_some(foreground_pid)
}

/// The window in front when Windows reports a change: the one there `now`, or the `reported` one if
/// there is none yet (0). They can differ: when the pet comes out Windows names it, although the app
/// the person is using stays in front.
#[cfg(any(windows, test))]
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
#[cfg(any(windows, test))]
pub fn basename_from_path(path: &str) -> String {
    path.rsplit(['\\', '/'])
        .next()
        .unwrap_or("")
        .trim()
        .to_string()
}

/// Filter and deduplicate visible applications by lowercase process name.
#[cfg(any(windows, test))]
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

#[cfg(any(windows, test))]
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

// ---------- the list ----------

/// The first thing pop_OUT does, before any window exists: Linux chooses here how to draw them.
pub fn prepare() {
    system::prepare();
}

/// Which windows of tauri.conf.json Tauri opens by itself: all of them, except the pet's on a Mac (see
/// macos.rs).
pub fn choose_windows(config: &mut tauri::Config) {
    #[cfg(target_os = "macos")]
    system::leave_the_pet_to_us(config);
    #[cfg(not(target_os = "macos"))]
    let _ = config;
}

/// What can be done here, now. Cheap: it is asked each time a window is closed.
pub fn info() -> PlatformInfo {
    let pet_failed = PET_FAILED.load(Ordering::Relaxed);
    let here = system::info();
    PlatformInfo { pet_failed, floating_pet: here.floating_pet && !pet_failed, ..here }
}

/// Once, when the app is up and before anything is shown: files another version left in `dir`, and the
/// pet's window made one that floats.
pub fn set_up(app: &tauri::AppHandle, dir: Option<&Path>) {
    system::set_up(app, dir);
}

/// Whether one process draws both windows, as on a Mac (see macos.rs). Then they end together. Not once the
/// pet has been given up.
pub fn pet_shares_process() -> bool {
    #[cfg(target_os = "macos")]
    return system::pet_shares_process() && !PET_FAILED.load(Ordering::Relaxed);
    #[cfg(not(target_os = "macos"))]
    false
}

/// Changes the pet's window for another one, in the process that draws the main window now. False if it
/// could not. Only for when `pet_shares_process`, and not on the main thread.
pub fn open_pet_again(app: &tauri::AppHandle) -> bool {
    #[cfg(target_os = "macos")]
    return system::open_pet_again(app);
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        false
    }
}

/// Tells revive.rs when the process that draws a window ends. A Mac tells it through Tauri: see main.rs.
#[cfg(not(target_os = "macos"))]
pub fn watch_pages(app: &tauri::AppHandle) {
    system::watch_pages(app);
}

/// The computer is shutting down, and that ends the processes that draw the windows too. Only Windows
/// has to know: it starts pop_OUT again, and the others only load a page.
pub fn computer_is_closing() -> bool {
    #[cfg(windows)]
    return win32::computer_is_closing();
    #[cfg(not(windows))]
    false
}

/// Where a window that is minimized or maximized goes when it is not any more, in the system's own
/// numbers. Only for `put_behind`, and only on Windows, where pop_OUT starts again by itself.
pub fn place_behind(window: &tauri::WebviewWindow) -> Option<[i32; 4]> {
    #[cfg(windows)]
    return win32::place_behind(window.hwnd().ok()?.0);
    #[cfg(not(windows))]
    {
        let _ = window;
        None
    }
}

/// Puts a hidden window there, before it is minimized or maximized again.
pub fn put_behind(window: &tauri::WebviewWindow, place: [i32; 4]) {
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        win32::put_behind(hwnd.0, place);
    }
    #[cfg(not(windows))]
    let _ = (window, place);
}

/// Deletes what WebView2 wrote about its crashes: such a report can hold a task or the title of a
/// window, and nobody reads it. Windows only: the web views of the others keep none.
pub fn forget_crashes(app_id: &str) {
    #[cfg(windows)]
    system::forget_crashes(app_id);
    #[cfg(not(windows))]
    let _ = app_id;
}

/// What happens to the whole app that has no window of its own (a click on the Dock, Cmd+Q).
pub fn on_run_event(app: &tauri::AppHandle, event: &tauri::RunEvent) {
    system::on_run_event(app, event);
}

/// The window in front.
pub fn query_active_window() -> ActiveWindowInfo {
    system::query_active_window()
}

/// The apps with a window open, each once.
pub fn list_running_apps() -> Vec<RunningAppInfo> {
    system::list_running_apps()
}

/// Calls `on_change` each time another window comes to the front or its title changes.
pub fn start_window_monitor<F>(on_change: F)
where
    F: Fn(ActiveWindowInfo) + Send + Sync + 'static,
{
    system::start_window_monitor(on_change);
}

/// OS notifications pop_OUT reacts to. The system pushes all of them; nothing polls.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[cfg_attr(windows, allow(dead_code))]
pub enum SystemEvent {
    /// The PC is about to sleep or hibernate (ms timestamp).
    Suspend(u64),
    /// The PC woke up (ms timestamp).
    Resume(u64),
    /// The user is back: moved the mouse after being idle, or unlocked the session.
    UserReturned,
    /// The system is shutting down or signing out. The handler may block briefly to save.
    EndSession,
    /// Monitors were added, removed, rearranged or changed resolution.
    DisplayChanged,
    /// One of the user's global shortcuts was pressed: the command it stands for (see hotkeys.rs).
    Hotkey(&'static str),
    /// `info()` gives another answer now. Never on Windows.
    InfoChanged,
}

pub fn start_system_monitor<F>(on_event: F)
where
    F: Fn(SystemEvent) + Send + Sync + 'static,
{
    system::start_system_monitor(on_event);
}

/// Show a notification of the system (see notify.rs). `on_click` gets the id of the button, or
/// TOAST_OPEN. False when the system won't show one for pop_OUT (on Windows: not installed with a
/// Start menu shortcut, or notifications are off); the pet speaks then.
pub fn show_notice<F>(app_id: &str, notice: &Notice, on_click: F) -> bool
where
    F: Fn(String) + Send + 'static,
{
    system::show_notice(app_id, notice, on_click)
}

/// Take a notification away, also from the list of old ones.
pub fn remove_notice(app_id: &str, tag: &str) {
    system::remove_notice(app_id, tag);
}

/// Register the global shortcuts (None removes them). Returns a bit per shortcut the system refused.
pub fn set_hotkeys(combo: Option<Combo>) -> u32 {
    system::set_hotkeys(combo)
}

/// Tell once (`UserReturned`) when somebody touches the computer again; false stops it.
pub fn watch_user_return(enabled: bool) {
    system::watch_user_return(enabled);
}

/// Added to the command that starts pop_OUT at sign-in, so that launch starts quietly in the tray
/// instead of opening the main window over whatever the user is doing.
pub const AUTOSTART_ARG: &str = "--autostart";

/// The command saved under HKCU\...\Run: the quoted path to pop_OUT plus AUTOSTART_ARG.
#[cfg(any(windows, test))]
pub fn autostart_command(exe: &str) -> String {
    format!("\"{exe}\" {AUTOSTART_ARG}")
}

/// True when this copy was started at sign-in (the command above).
pub fn is_autostart_launch<I, S>(args: I) -> bool
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    args.into_iter().skip(1).any(|a| a.as_ref() == AUTOSTART_ARG)
}

pub fn get_autostart() -> bool {
    system::get_autostart()
}

/// Returns how it is afterwards.
pub fn set_autostart(enabled: bool) -> bool {
    system::set_autostart(enabled)
}

/// The window in front is the work: `return_to_work` goes back to it.
pub fn record_allowed_window() {
    system::record_allowed_window();
}

/// Opens a folder in the file explorer (the real one, not whatever PATH says).
pub fn open_folder(dir: &Path) -> Result<(), String> {
    system::open_folder(dir)
}

/// Opens a web page in the browser the person uses.
pub fn open_page(address: &str) -> Result<(), String> {
    system::open_page(address)
}

/// Does `work` (showing the pet) and leaves the keyboard with the window that had it.
pub fn keep_keyboard(work: impl FnOnce()) {
    system::keep_keyboard(work);
}

/// Gives the pet's window this size, also where the system would rather have it bigger.
pub fn size_pet(pet: &tauri::WebviewWindow, size: tauri::PhysicalSize<u32>) {
    #[cfg(target_os = "linux")]
    system::insist_on_size(pet, size);
    let _ = pet.set_size(size);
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

/// Brings the last work window to the front. "done"; "same": it already is; "gone": it was closed;
/// "refused": the system did not allow it.
pub fn return_to_work() -> &'static str {
    system::return_to_work()
}

/// Values of Windows' QUERY_USER_NOTIFICATION_STATE that mean "don't pop up now": the PC is
/// locked or on the screen saver (1), a full-screen app or presentation settings are on (2), a
/// full-screen game or video runs (3), presentation mode is on (4), or Windows' "quiet time"
/// (6: the first hour on a new account or after a Windows upgrade, when apps are asked to hold
/// notifications). Windows uses the same answer to hold back its own notifications.
#[cfg(any(windows, test))]
pub(crate) fn notification_state_is_busy(state: i32) -> bool {
    matches!(state, 1..=4 | 6)
}

/// True while the user is in a full-screen app, a game or a presentation. Asked only when a
/// bubble is about to show, never on a timer.
pub fn user_is_busy() -> bool {
    system::user_is_busy()
}

/// Center of the monitor showing the window in front (the one the user is working in), so a
/// walking nudge can go where the user is looking. None when the system can't tell.
pub fn foreground_monitor_center() -> Option<(i32, i32)> {
    system::foreground_monitor_center()
}

/// Minimizes (or closes) the window in front if it is still one of this program. True if it was told to.
pub fn enforce_window_shield(expected_process: &str, close_app: bool) -> bool {
    system::enforce_window_shield(expected_process, close_app)
}

/// How many pixels wide the tray draws its icon.
pub fn tray_icon_side() -> i32 {
    system::tray_icon_side()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_window_is_told_the_system_and_what_it_can_do() {
        let info = info();
        assert_eq!(info.system, std::env::consts::OS);
        assert_eq!(info.network_block, cfg!(windows), "administrator rights are asked for on Windows only");
        let sent = serde_json::to_value(info).unwrap();
        for key in [
            "system", "sees", "idle", "floatingPet", "networkBlock", "tray", "autostart", "putAway", "closeApps",
            "goBack", "hotkeys", "notices", "noticeButtons", "petFailed",
        ] {
            assert!(sent.get(key).is_some(), "{key} (see desktop/src/shared/platform.ts)");
        }
        let sees = [Sees::Titles, Sees::Apps, Sees::Nothing].map(|s| serde_json::to_value(s).unwrap());
        assert_eq!(sees, ["titles", "apps", "nothing"], "the words popout-core knows");
    }

    #[test]
    #[cfg(windows)]
    fn windows_can_do_everything() {
        let sent = serde_json::to_value(info()).unwrap();
        assert_eq!(sent["sees"], "titles");
        let cannot: Vec<_> = sent.as_object().unwrap().iter().filter(|(_, v)| **v == false).map(|(k, _)| k).collect();
        assert_eq!(cannot, ["petFailed"]);
    }

    #[test]
    fn going_back_to_a_window_is_news_after_asking_about_another() {
        let window = |program: &str, title: &str| ActiveWindowInfo {
            process_name: program.into(),
            window_title: title.into(),
            exe_path: String::new(),
            is_self: false,
            idle_seconds: 0,
            timestamp: 0,
            sees: Sees::Titles,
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
