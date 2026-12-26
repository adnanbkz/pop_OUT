// Prevents an extra black console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod hotkeys;
mod lifecycle;
mod notify;
mod overlay;
mod platform;
mod revive;
mod storage;
mod tray;

use overlay::{ExpandedLayout, OverlayState, PetPosition};
use platform::shield::{ShieldApplyResult, ShieldPlan, ShieldStatus};
use platform::{ActiveWindowInfo, PlatformInfo, RunningAppInfo, SystemEvent};
use serde::Serialize;
use serde_json::Value;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, Size, State, WindowEvent};
use tray::TrayLabels;

struct AppPrefs {
    minimize_to_tray: AtomicBool,
    /// The window was not shown at the start: at sign-in, or if it was in the tray before a crash.
    stayed_hidden: AtomicBool,
    /// It was the sign-in, and the page has not asked yet.
    at_login: AtomicBool,
    /// The main window is the small one. The page forgets it when it is loaded again.
    compact: AtomicBool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct OverlayActionEvent {
    action: String,
    target: Option<String>,
}

#[tauri::command]
fn load_state(app: AppHandle) -> Result<storage::LoadedState, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app_data_dir failed: {e}"))?;
    Ok(storage::read_state(&dir))
}

#[tauri::command]
fn save_state(app: AppHandle, json: String) -> Result<(), String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app_data_dir failed: {e}"))?;
    storage::write_state_atomic(&dir, &json)
}

/// Save after a deletion (history reset, pet removed, preset deleted): no older copy keeps it.
/// `drop_damaged_copies`: also delete damaged files kept aside, and reports of crashes (Reset local
/// history only).
#[tauri::command]
fn save_state_forgetting(
    app: AppHandle,
    json: String,
    drop_damaged_copies: bool,
) -> Result<(), String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app_data_dir failed: {e}"))?;
    if drop_damaged_copies {
        platform::forget_crashes(&app.config().identifier);
    }
    storage::write_state_forgetting_old_copies(&dir, &json, drop_damaged_copies)
}

#[tauri::command]
fn load_session(app: AppHandle) -> Result<Option<String>, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app_data_dir failed: {e}"))?;
    Ok(storage::read_session(&dir))
}

#[tauri::command]
fn save_session(app: AppHandle, json: Option<String>) -> Result<(), String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app_data_dir failed: {e}"))?;
    storage::write_session(&dir, json.as_deref())
}

#[tauri::command]
fn exit_ready(gate: State<'_, lifecycle::ExitGate>) {
    lifecycle::ui_saved(&gate);
}

/// The system, and what can be done here now. The page shows nothing that cannot be done.
#[tauri::command]
fn platform_info() -> PlatformInfo {
    platform::info()
}

#[tauri::command]
fn get_active_window() -> ActiveWindowInfo {
    platform::query_active_window()
}

#[tauri::command]
fn is_user_busy() -> bool {
    platform::user_is_busy()
}

#[tauri::command]
fn watch_user_return(enabled: bool) {
    platform::watch_user_return(enabled);
}

#[tauri::command]
fn list_running_apps() -> Vec<RunningAppInfo> {
    platform::list_running_apps()
}

#[tauri::command]
fn sync_desktop_pet(
    app: AppHandle,
    overlay_state: State<'_, Mutex<OverlayState>>,
    state: Value,
) -> Result<(), String> {
    overlay::sync_desktop_pet(&app, &overlay_state, state)
}

#[tauri::command]
fn show_overlay(
    app: AppHandle,
    overlay_state: State<'_, Mutex<OverlayState>>,
    payload: Value,
) -> Result<u64, String> {
    overlay::show_overlay_bubble(&app, &overlay_state, payload)
}

#[tauri::command]
fn dismiss_overlay_bubble(
    app: AppHandle,
    overlay_state: State<'_, Mutex<OverlayState>>,
    show_id: Option<u64>,
) -> Result<(), String> {
    overlay::dismiss_bubble(&app, &overlay_state, show_id)
}

#[tauri::command]
fn set_overlay_expanded(
    app: AppHandle,
    overlay_state: State<'_, Mutex<OverlayState>>,
    expanded: bool,
    height: Option<u32>,
) -> Result<ExpandedLayout, String> {
    overlay::set_expanded(&app, &overlay_state, expanded, height)
}

/// The pet's page measured the bubble it was sent: make room for it.
#[tauri::command]
fn fit_overlay_bubble(
    app: AppHandle,
    overlay_state: State<'_, Mutex<OverlayState>>,
    show_id: u64,
    height: u32,
) -> Result<Option<ExpandedLayout>, String> {
    overlay::fit_bubble(&app, &overlay_state, show_id, height)
}

#[tauri::command]
fn reset_pet_position(
    app: AppHandle,
    overlay_state: State<'_, Mutex<OverlayState>>,
    corner: String,
    pet_size: String,
) -> Result<Option<PetPosition>, String> {
    overlay::reset_pet_position(&app, &overlay_state, corner, pet_size)
}

#[tauri::command]
fn overlay_action(
    app: AppHandle,
    overlay_state: State<'_, Mutex<OverlayState>>,
    action: String,
    target: Option<String>,
) -> Result<(), String> {
    if action == "open-main" {
        tray::show_main_window(&app);
        return Ok(());
    }
    let is_ready = action == "ready";
    app.emit_to("main", "overlay-action", OverlayActionEvent { action, target })
        .map_err(|e| format!("emit overlay-action failed: {e}"))?;
    if is_ready {
        overlay::page_ready(&app, &overlay_state)?;
    }
    Ok(())
}

#[tauri::command]
fn update_tray(
    app: AppHandle,
    tooltip: String,
    labels: TrayLabels,
    has_session: bool,
    is_paused: Option<bool>,
    has_nudge: Option<bool>,
) -> Result<(), String> {
    let state = tray::TrayState {
        has_session,
        is_paused: is_paused.unwrap_or(false),
        has_nudge: has_nudge.unwrap_or(false),
        recent: labels.recent.len().min(tray::MAX_RECENT),
    };
    tray::update_tray_state(&app, &tooltip, &labels, state)
}

/// Turn the global shortcuts on ("ctrl-alt-shift", "ctrl-alt") or off; returns the commands whose
/// combination the system refused (another app already has it). Waits on the system thread, so it
/// runs off the main thread.
#[tauri::command]
async fn set_hotkeys(mode: String) -> Vec<String> {
    let combo = hotkeys::combo_for(&mode);
    tauri::async_runtime::spawn_blocking(move || platform::set_hotkeys(combo))
        .await
        .map(hotkeys::failed_actions)
        .unwrap_or_default()
}

/// A notification of the system instead of the pet's bubble (the pet is hidden). Returns false when
/// the system won't show it, so the page lets the pet speak. Button clicks come back to the main
/// window as "toast-action"; a click on the toast itself opens the window.
#[tauri::command]
fn show_toast(
    app: AppHandle,
    tag: String,
    title: String,
    text: String,
    buttons: Vec<notify::ToastButton>,
    silent: bool,
) -> bool {
    let notice = notify::Notice { tag, title, text, buttons, silent };
    let app_id = app.config().identifier.clone();
    let handle = app.clone();
    platform::show_notice(&app_id, &notice, move |arguments| {
        match notify::toast_action(&arguments) {
            Some(notify::TOAST_OPEN) => tray::show_main_window(&handle),
            Some(action) => {
                let _ = handle.emit_to("main", "toast-action", action);
            }
            None => {}
        }
    })
}

#[tauri::command]
fn hide_toast(app: AppHandle, tag: String) {
    platform::remove_notice(&app.config().identifier, &tag);
}

/// Started at sign-in: the window stays hidden, but only if there is a tray to open it from.
fn starts_hidden() -> bool {
    platform::is_autostart_launch(std::env::args()) && platform::info().tray
}

/// True when the window stayed hidden in the tray. It is what was done at the start, not asked again: on
/// Linux the panel can come or go in the meantime, and the pet would say that it waits up there with the
/// window open, or with nowhere to wait.
#[tauri::command]
fn stayed_hidden(prefs: State<'_, AppPrefs>) -> bool {
    prefs.stayed_hidden.load(Ordering::Relaxed) && platform::info().tray
}

/// True when that was because pop_OUT was started at sign-in. Said once: a page that is loaded again
/// after a crash was not started by the sign-in, and the pet would say so.
#[tauri::command]
fn launched_at_login(prefs: State<'_, AppPrefs>) -> bool {
    prefs.at_login.swap(false, Ordering::Relaxed) && platform::info().tray
}

#[tauri::command]
fn get_autostart() -> bool {
    platform::get_autostart()
}

#[tauri::command]
fn set_autostart(enabled: bool) -> bool {
    platform::set_autostart(enabled)
}

#[tauri::command]
fn record_allowed_window() {
    platform::record_allowed_window();
}

#[tauri::command]
fn return_to_work() -> &'static str {
    platform::return_to_work()
}

/// "See my data": the folder with everything pop_OUT keeps, in the file explorer.
#[tauri::command]
fn open_data_folder(app: AppHandle) -> Result<(), String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app_data_dir failed: {e}"))?;
    platform::open_folder(&dir)
}

/// The whole privacy policy, on the project's page. It is the only address the app knows, and the
/// window can only choose its language: a page could never make it open another one.
const POLICY: &str = "https://github.com/adnanbkz/pop_OUT/blob/main/docs/PRIVACY.md";

/// "Read the whole policy": in the person's own browser. The app goes on without a connection.
#[tauri::command]
fn open_policy(spanish: bool) -> Result<(), String> {
    if spanish {
        platform::open_page(&format!("{POLICY}#pol%C3%ADtica-de-privacidad"))
    } else {
        platform::open_page(POLICY)
    }
}

/// The press on the pet's window is over (its page says so).
#[tauri::command]
fn give_back_keyboard() {
    platform::give_back_keyboard();
}

#[tauri::command]
fn enforce_window_shield(expected_process: String, close_app: bool) -> bool {
    platform::enforce_window_shield(&expected_process, close_app)
}

#[tauri::command]
fn get_shield_status(app: AppHandle) -> Result<ShieldStatus, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app_data_dir failed: {e}"))?;
    Ok(platform::shield::get_shield_status(&dir))
}

// The two commands below wait for the UAC prompt and several netsh runs. Plain (sync) commands
// run on the main thread, which would freeze both windows meanwhile, so these are async and do
// the waiting on a worker thread.
#[tauri::command]
async fn apply_os_shield(app: AppHandle, plan: ShieldPlan) -> Result<ShieldApplyResult, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app_data_dir failed: {e}"))?;
    tauri::async_runtime::spawn_blocking(move || platform::shield::apply_os_shield(&dir, plan))
        .await
        .map_err(|e| format!("shield task failed: {e}"))
}

#[tauri::command]
async fn clear_os_shield(app: AppHandle) -> Result<ShieldApplyResult, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app_data_dir failed: {e}"))?;
    tauri::async_runtime::spawn_blocking(move || platform::shield::clear_os_shield(&dir))
        .await
        .map_err(|e| format!("shield task failed: {e}"))
}

#[tauri::command]
fn set_minimize_to_tray(prefs: State<'_, AppPrefs>, enabled: bool) {
    prefs.minimize_to_tray.store(enabled, Ordering::Relaxed);
}

/// Out of the way: next to the clock, or just minimized where there is no tray to come back from.
#[tauri::command]
fn hide_main_window(app: AppHandle) -> Result<(), String> {
    let Some(win) = app.get_webview_window("main") else {
        return Ok(());
    };
    if platform::info().tray {
        win.hide().map_err(|e| format!("hide main failed: {e}"))
    } else {
        win.minimize().map_err(|e| format!("minimize main failed: {e}"))
    }
}

#[tauri::command]
fn set_compact_mode(app: AppHandle, compact: bool) -> Result<(), String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_string())?;

    app.state::<AppPrefs>().compact.store(compact, Ordering::Relaxed);
    if compact {
        let _ = win.set_min_size(Some(Size::Logical(LogicalSize::new(320.0, 96.0))));
        let _ = win.set_size(Size::Logical(LogicalSize::new(380.0, 96.0)));
        let _ = win.set_always_on_top(true);
    } else {
        let _ = win.set_always_on_top(false);
        let _ = win.set_min_size(Some(Size::Logical(LogicalSize::new(620.0, 560.0))));
        let _ = win.set_size(Size::Logical(LogicalSize::new(940.0, 680.0)));
        let _ = win.center();
    }
    Ok(())
}

/// For a page that is loaded again: the window kept its size.
#[tauri::command]
fn is_compact(prefs: State<'_, AppPrefs>) -> bool {
    prefs.compact.load(Ordering::Relaxed)
}

fn main() {
    if let Some(code) = platform::shield::maybe_handle_cli_shield_args() {
        std::process::exit(code);
    }
    platform::prepare();
    let mut context = tauri::generate_context!();
    platform::choose_windows(context.config_mut());
    // Before WebView2 opens, which may be writing there later.
    platform::forget_crashes(&context.config().identifier);
    let comeback = revive::Comeback::read();

    let builder = tauri::Builder::default();
    // Tauri would load the page again by itself, also one that dies again and again.
    #[cfg(target_os = "macos")]
    let builder = builder.on_web_content_process_terminate(|page| {
        revive::window_died(page.app_handle(), page.label(), revive::Death::Page);
    });
    builder
        // Registered first: launching pop_OUT again (Start menu, autostart plus a manual start)
        // hands over to the running copy, which comes to the front, and the new process exits.
        // Two copies would each have a tray icon, hooks and pet, and overwrite each other's state.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            // Another sign-in launch while already running: stay in the tray.
            if !platform::is_autostart_launch(&argv) {
                tray::show_main_window(app);
            }
        }))
        .manage(AppPrefs {
            minimize_to_tray: AtomicBool::new(true),
            stayed_hidden: AtomicBool::new(comeback.hidden()),
            at_login: AtomicBool::new(false),
            compact: AtomicBool::new(comeback.compact()),
        })
        .manage(Mutex::new(comeback.deaths()))
        .manage(Mutex::new(OverlayState::default()))
        .manage(lifecycle::ExitGate::default())
        .setup(move |app| {
            // Temp files a network-block change cut short left behind (they list blocked sites).
            // A second copy of the app never gets here: single-instance ends it first.
            let dir = app.path().app_data_dir().ok();
            if let Some(dir) = &dir {
                platform::shield::remove_leftover_files(dir);
            }
            platform::set_up(app.handle(), dir.as_deref());
            #[cfg(not(target_os = "macos"))]
            platform::watch_pages(app.handle());
            if platform::info().tray {
                tray::init_tray(app.handle())?;
            }

            // The main window starts hidden (tauri.conf.json). Started by hand: show it now.
            // Started at sign-in: stay in the tray; the page says so once (see app.ts).
            // Started again on its own (see revive.rs): as it was.
            if !comeback.put_window_back(app.handle()) {
                if !starts_hidden() {
                    tray::show_main_window(app.handle());
                } else {
                    let prefs = app.state::<AppPrefs>();
                    prefs.stayed_hidden.store(true, Ordering::Relaxed);
                    prefs.at_login.store(true, Ordering::Relaxed);
                }
            }

            #[cfg(windows)]
            if let Some(pet) = app.get_webview_window("overlay").and_then(|win| win.hwnd().ok()) {
                platform::set_pet_window(pet.0 as isize);
            }

            // Start the event monitor of the window in front and its browser tab (no polling)
            let handle = app.handle().clone();
            platform::start_window_monitor(move |info| {
                let _ = handle.emit_to("main", "win-active-changed", info);
            });

            // Sleep/wake, shutdown and "user is back" notifications (no polling).
            let handle = app.handle().clone();
            platform::start_system_monitor(move |event| match event {
                SystemEvent::Suspend(at) => {
                    let _ = handle.emit_to("main", "power-suspend", at);
                }
                SystemEvent::Resume(at) => {
                    let _ = handle.emit_to("main", "power-resume", at);
                }
                SystemEvent::UserReturned => {
                    let _ = handle.emit_to("main", "user-returned", ());
                }
                SystemEvent::EndSession => lifecycle::save_before_shutdown(&handle),
                // Same path as the tray menu: the main window knows what each command does.
                SystemEvent::Hotkey(action) => {
                    let _ = handle.emit_to("main", "tray-command", action);
                }
                SystemEvent::InfoChanged => {
                    let app = handle.clone();
                    let _ = handle.run_on_main_thread(move || {
                        let _ = tray::follow_panel(&app);
                        let _ = app.emit_to("main", "platform-changed", platform::info());
                    });
                }
                SystemEvent::DisplayChanged => {
                    let handle = handle.clone();
                    // Off this thread, and a moment later, so the system has finished moving things.
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_millis(500));
                        let state = handle.state::<Mutex<OverlayState>>();
                        overlay::relayout_after_display_change(&handle, &state);
                    });
                }
            });
            // Until here nobody was listening, and the panel may have come or gone since the icon was
            // put there. Without this, the window could stay hidden with nothing to open it from.
            let _ = tray::follow_panel(app.handle());

            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::CloseRequested { api, .. } => {
                if window.label() == "main" {
                    let prefs = window.state::<AppPrefs>();
                    api.prevent_close();
                    if prefs.minimize_to_tray.load(Ordering::Relaxed) && platform::info().tray {
                        let _ = window.hide();
                    } else {
                        // Quit, but let the UI save the running session first.
                        lifecycle::request_graceful_exit(window.app_handle());
                    }
                } else if window.label() == "overlay" {
                    api.prevent_close();
                    let _ = window.hide();
                    // Hidden outside apply_layout: the next layout must show it again in full.
                    if let Ok(mut st) = window.state::<Mutex<OverlayState>>().lock() {
                        st.applied = None;
                    }
                }
            }
            WindowEvent::Moved(pos) if window.label() == "overlay" => {
                let overlay_state = window.state::<Mutex<OverlayState>>();
                overlay::handle_overlay_moved(window.app_handle(), &overlay_state, *pos);
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            load_state,
            save_state,
            save_state_forgetting,
            load_session,
            save_session,
            exit_ready,
            platform_info,
            get_active_window,
            is_user_busy,
            watch_user_return,
            list_running_apps,
            sync_desktop_pet,
            show_overlay,
            dismiss_overlay_bubble,
            set_overlay_expanded,
            fit_overlay_bubble,
            reset_pet_position,
            overlay_action,
            set_hotkeys,
            stayed_hidden,
            launched_at_login,
            show_toast,
            hide_toast,
            update_tray,
            get_autostart,
            set_autostart,
            record_allowed_window,
            enforce_window_shield,
            return_to_work,
            give_back_keyboard,
            open_data_folder,
            open_policy,
            get_shield_status,
            apply_os_shield,
            clear_os_shield,
            set_minimize_to_tray,
            hide_main_window,
            set_compact_mode,
            is_compact,
        ])
        .build(context)
        .expect("could not launch pop_OUT")
        .run(|app, event| platform::on_run_event(app, &event));
}
