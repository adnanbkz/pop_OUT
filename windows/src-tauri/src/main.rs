// Prevents an extra black console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod overlay;
mod platform;
mod storage;
mod tray;

use platform::{ActiveWindowInfo, RunningAppInfo};
use serde::Serialize;
use serde_json::Value;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, Size, State, WindowEvent,
};
use tray::TrayLabels;

struct AppPrefs {
    minimize_to_tray: AtomicBool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct OverlayActionEvent {
    action: String,
    target: Option<String>,
}

#[tauri::command]
fn load_state(app: AppHandle) -> Result<Option<String>, String> {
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

#[tauri::command]
fn get_active_window() -> ActiveWindowInfo {
    platform::query_active_window()
}

#[tauri::command]
fn list_running_apps() -> Vec<RunningAppInfo> {
    platform::list_running_apps()
}

#[tauri::command]
fn show_overlay(app: AppHandle, payload: Value) -> Result<(), String> {
    overlay::show_overlay_window(&app, payload)
}

#[tauri::command]
fn hide_overlay(app: AppHandle) -> Result<(), String> {
    overlay::hide_overlay_window(&app)
}

#[tauri::command]
fn overlay_action(app: AppHandle, action: String, target: Option<String>) -> Result<(), String> {
    app.emit_to("main", "overlay-action", OverlayActionEvent { action, target })
        .map_err(|e| format!("emit overlay-action failed: {e}"))
}

#[tauri::command]
fn update_tray(
    app: AppHandle,
    tooltip: String,
    labels: TrayLabels,
    has_session: bool,
) -> Result<(), String> {
    tray::update_tray_state(&app, &tooltip, &labels, has_session)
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
fn set_minimize_to_tray(prefs: State<'_, AppPrefs>, enabled: bool) {
    prefs.minimize_to_tray.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
fn hide_main_window(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        win.hide().map_err(|e| format!("hide main failed: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
fn set_compact_mode(app: AppHandle, compact: bool) -> Result<(), String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_string())?;

    if compact {
        let _ = win.set_min_size(Some(Size::Logical(LogicalSize::new(300.0, 74.0))));
        let _ = win.set_size(Size::Logical(LogicalSize::new(364.0, 78.0)));
        let _ = win.set_always_on_top(true);
    } else {
        let _ = win.set_always_on_top(false);
        let _ = win.set_min_size(Some(Size::Logical(LogicalSize::new(620.0, 560.0))));
        let _ = win.set_size(Size::Logical(LogicalSize::new(940.0, 680.0)));
        let _ = win.center();
    }
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .manage(AppPrefs {
            minimize_to_tray: AtomicBool::new(true),
        })
        .setup(|app| {
            tray::init_tray(app.handle())?;

            // Start zero-polling Win32 foreground & browser-tab event monitor
            let handle = app.handle().clone();
            platform::start_window_monitor(move |info| {
                let _ = handle.emit_to("main", "win-active-changed", info);
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    let prefs = window.state::<AppPrefs>();
                    if prefs.minimize_to_tray.load(Ordering::Relaxed) {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            load_state,
            save_state,
            get_active_window,
            list_running_apps,
            show_overlay,
            hide_overlay,
            overlay_action,
            update_tray,
            get_autostart,
            set_autostart,
            set_minimize_to_tray,
            hide_main_window,
            set_compact_mode,
        ])
        .run(tauri::generate_context!())
        .expect("could not launch pop_OUT for Windows");
}
