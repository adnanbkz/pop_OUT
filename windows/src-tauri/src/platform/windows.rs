// Windows' side of the list in mod.rs. The work is in win32.rs (windows, idle time, sleep, shortcuts,
// sign-in), toast.rs (notifications) and shield.rs (network block).
use super::{
    dedupe_running_apps, shield, toast, win32, ActiveWindowInfo, PlatformInfo, RunningAppInfo, Sees,
    SystemEvent,
};
use crate::hotkeys::{windows_modifiers, Combo};
use crate::notify::{toast_xml, windows_time_after, Notice};
use std::path::Path;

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
    }
}

pub fn set_up(_app: &tauri::AppHandle, _dir: Option<&Path>) {}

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
