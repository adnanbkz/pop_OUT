// Windows' side of the list in mod.rs. The work is in win32.rs (windows, idle time, sleep, shortcuts,
// sign-in), toast.rs (notifications) and shield.rs (network block).
use super::{
    dedupe_running_apps, shield, toast, win32, ActiveWindowInfo, PlatformInfo, RunningAppInfo, Sees,
    SystemEvent,
};
use crate::hotkeys::{windows_modifiers, Combo};
use crate::notify::{toast_xml, windows_time_after, Notice};
use crate::revive::{window_died, Death};
use std::path::{Path, PathBuf};
use tauri::Manager;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_PROCESS_FAILED_KIND, COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED,
    COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED, COREWEBVIEW2_PROCESS_FAILED_KIND_UNKNOWN_PROCESS_EXITED,
};
use webview2_com::ProcessFailedEventHandler;

pub fn prepare() {}

pub fn info() -> PlatformInfo {
    PlatformInfo {
        system: "windows",
        sees: Sees::Titles,
        idle: true,
        floating_pet: true,
        network_block: shield::IS_HERE,
        tray: true,
        autostart: true,
        put_away: true,
        close_apps: true,
        go_back: true,
        hotkeys: true,
        notices: true,
        notice_buttons: true,
        pet_failed: false,
    }
}

pub fn set_up(_app: &tauri::AppHandle, _dir: Option<&Path>) {}

/// WebView2 tells it of both windows when what they share ends.
pub fn watch_pages(app: &tauri::AppHandle) {
    for label in ["main", "overlay"] {
        let Some(window) = app.get_webview_window(label) else {
            continue;
        };
        let app = app.clone();
        let _ = window.with_webview(move |page| {
            let on_death = ProcessFailedEventHandler::create(Box::new(move |_, event| {
                let Some(event) = event else {
                    return Ok(());
                };
                let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND_UNKNOWN_PROCESS_EXITED;
                // SAFETY: WebView2 has just given the event, and writes one number.
                unsafe { event.ProcessFailedKind(&mut kind)? };
                if let Some(death) = death_of(kind) {
                    window_died(&app, label, death);
                }
                Ok(())
            }));
            // SAFETY: the window is there, and this is its thread. It is watched until it ends.
            let _ = unsafe { page.controller().CoreWebView2().and_then(|page| page.add_ProcessFailed(&on_death, &mut 0)) };
        });
    }
}

/// None for what WebView2 starts again by itself (graphics, sound, network) and for a page that is only
/// slow: Microsoft's documentation of the event says which are which.
fn death_of(kind: COREWEBVIEW2_PROCESS_FAILED_KIND) -> Option<Death> {
    match kind {
        COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED => Some(Death::Page),
        COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED => Some(Death::Browser),
        _ => None,
    }
}

/// WebView2 keeps its reports here, sent or not, and never deletes them for us.
pub fn forget_crashes(app_id: &str) {
    let folder = |name: &str| std::env::var_os(name).filter(|dir| !dir.is_empty()).map(PathBuf::from);
    let Some(data) = own_browser_data(folder("WEBVIEW2_USER_DATA_FOLDER"), folder("LOCALAPPDATA"), app_id) else {
        return;
    };
    empty_crashes(&data);
}

/// `data` is where it really is. A folder inside that only points to another one can have somebody
/// else's files, so nothing is deleted there.
fn empty_crashes(data: &Path) {
    for name in ["reports", "attachments"] {
        let folder = data.join("EBWebView").join("Crashpad").join(name);
        if folder.canonicalize().is_ok_and(|real| real == folder) {
            crate::storage::empty_folder(&folder);
        }
    }
}

/// Where WebView2 keeps pop_OUT's things, if that is only pop_OUT's. `moved` is WebView2's own way to use
/// another folder, which can be for every app of this PC: without pop_OUT's name in it, the reports there
/// may be of others. What counts is where it really is, after any ".." and any folder that only points to
/// another.
fn own_browser_data(moved: Option<PathBuf>, local: Option<PathBuf>, app_id: &str) -> Option<PathBuf> {
    let dir = moved.or_else(|| local.map(|local| local.join(app_id)))?;
    dir.canonicalize().ok().filter(|dir| dir.components().any(|part| part.as_os_str() == app_id))
}

pub fn on_run_event(_app: &tauri::AppHandle, _event: &tauri::RunEvent) {}

pub fn query_active_window() -> ActiveWindowInfo {
    win32::query_active_window()
}

pub fn list_running_apps() -> Vec<RunningAppInfo> {
    dedupe_running_apps(win32::list_running_apps())
}

pub fn start_window_monitor<F>(on_change: F)
where
    F: Fn(ActiveWindowInfo) + Send + Sync + 'static,
{
    win32::start_window_monitor(on_change);
}

pub fn start_system_monitor<F>(on_event: F)
where
    F: Fn(SystemEvent) + Send + Sync + 'static,
{
    win32::start_system_monitor(on_event);
}

/// It leaves Action Center after its lifetime (in Windows time) or on restart.
pub fn show_notice<F>(app_id: &str, notice: &Notice, on_click: F) -> bool
where
    F: Fn(String) + Send + 'static,
{
    let xml = toast_xml(&notice.title, &notice.text, &notice.buttons, notice.silent);
    let since_epoch = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    let expires_at = windows_time_after(since_epoch, notice.lifetime());
    toast::show(app_id, &notice.tag, &xml, expires_at, on_click)
}

pub fn remove_notice(app_id: &str, tag: &str) {
    toast::remove(app_id, tag);
}

pub fn set_hotkeys(combo: Option<Combo>) -> u32 {
    win32::set_hotkeys(combo.map_or(0, windows_modifiers))
}

pub fn watch_user_return(enabled: bool) {
    win32::watch_user_return(enabled);
}

pub fn get_autostart() -> bool {
    win32::get_autostart()
}

pub fn set_autostart(enabled: bool) -> bool {
    win32::set_autostart(enabled)
}

pub fn record_allowed_window() {
    win32::record_allowed_window();
}

pub fn open_folder(dir: &Path) -> Result<(), String> {
    let explorer = shield::explorer_program()?;
    std::process::Command::new(explorer)
        .arg(dir)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("could not open the folder: {e}"))
}

pub fn open_page(address: &str) -> Result<(), String> {
    win32::open_page(address)
}

pub fn keep_keyboard(work: impl FnOnce()) {
    win32::keep_keyboard(work);
}

pub fn return_to_work() -> &'static str {
    win32::return_to_work()
}

pub fn user_is_busy() -> bool {
    win32::user_is_busy()
}

pub fn foreground_monitor_center() -> Option<(i32, i32)> {
    win32::foreground_monitor_center()
}

pub fn enforce_window_shield(expected_process: &str, close_app: bool) -> bool {
    win32::enforce_window_shield(expected_process, close_app)
}

pub fn tray_icon_side() -> i32 {
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSMICON};
    // SAFETY: only reads a system setting.
    unsafe { GetSystemMetrics(SM_CXSMICON) }
}

#[cfg(test)]
mod tests {
    use super::*;

    // Its folder can be moved to one that other apps use too, and their reports are not ours to delete.
    #[test]
    fn only_a_folder_of_pop_out_is_emptied() {
        let id = "io.github.adnanbkz.popout";
        assert_eq!(own_browser_data(None, None, id), None);

        let dir = std::env::temp_dir().join(format!("pop_out_browser_{}", std::process::id()));
        let (ours, other) = (dir.join(id), dir.join(format!("{id}.other")));
        for folder in [&ours, &other] {
            std::fs::create_dir_all(folder).unwrap();
        }
        let of = |moved: Option<PathBuf>| own_browser_data(moved, Some(dir.clone()), id);
        assert_eq!(of(None), ours.canonicalize().ok());
        assert_eq!(own_browser_data(None, Some(dir.join("not there")), id), None);
        assert_eq!(of(Some(ours.clone())), ours.canonicalize().ok());
        for not_ours in [&dir, &other, &ours.join("..").join(format!("{id}.other")), &dir.join("not there").join(id)] {
            assert_eq!(of(Some(not_ours.clone())), None, "{not_ours:?}");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_folder_that_points_to_another_one_is_not_emptied() {
        let dir = std::env::temp_dir().join(format!("pop_out_crashes_{}", std::process::id()));
        let id = "io.github.adnanbkz.popout";
        // The other one has the same folders: it can be of another app that is made in the same way.
        let (ours, other) = (dir.join("moved here").join(id), dir.join("other app"));
        let crashes = |data: &Path, name: &str| data.join("EBWebView").join("Crashpad").join(name);
        for folder in [crashes(&ours, "attachments"), crashes(&other, "reports"), crashes(&other, "attachments")] {
            std::fs::create_dir_all(&folder).unwrap();
            std::fs::write(folder.join("one"), "a task").unwrap();
        }
        let points_to = |link: &Path, folder: &Path| {
            let made = std::process::Command::new("cmd").args(["/C", "mklink", "/J"]).args([link, folder]).output().unwrap();
            assert!(made.status.success(), "{made:?}");
        };
        let empty = |local: &Path| own_browser_data(None, Some(local.to_path_buf()), id).map(|data| empty_crashes(&data));
        let kept = |why: &str| {
            for name in ["reports", "attachments"] {
                assert!(crashes(&other, name).join("one").exists(), "{why}: somebody else's {name}");
            }
        };
        points_to(&crashes(&ours, "reports"), &crashes(&other, "reports"));
        // The whole folder of pop_OUT can live on another disk: what is inside is still its own.
        let local = dir.join("local");
        std::fs::create_dir_all(&local).unwrap();
        points_to(&local.join(id), &ours);
        assert_eq!(empty(&local), Some(()));
        kept("the folder of the reports");
        assert!(!crashes(&ours, "attachments").join("one").exists(), "its own");

        let (browser, whole) = (dir.join("browser"), dir.join("whole"));
        std::fs::create_dir_all(browser.join(id)).unwrap();
        points_to(&browser.join(id).join("EBWebView"), &other.join("EBWebView"));
        assert_eq!(empty(&browser), Some(()));
        kept("the folder of the browser");
        std::fs::create_dir_all(&whole).unwrap();
        points_to(&whole.join(id), &other);
        assert_eq!(empty(&whole), None);
        kept("the whole folder");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn only_a_dead_page_or_browser_is_mended_and_webview2_does_the_rest() {
        let mended: Vec<_> = (0..=9).filter_map(|kind| death_of(COREWEBVIEW2_PROCESS_FAILED_KIND(kind)).map(|d| (kind, d))).collect();
        assert_eq!(mended, [(0, Death::Browser), (1, Death::Page)], "2 is a slow page, 6 the graphics");
        assert_eq!(death_of(COREWEBVIEW2_PROCESS_FAILED_KIND(99)), None, "one that WebView2 does not have yet");
    }
}
