// macOS' side of the list in mod.rs. The work is in crates/popout-macos; this file turns its answers
// into the ones the app uses, and does the little that needs Tauri.
use super::{now_millis, ActiveWindowInfo, PlatformInfo, RunningAppInfo, Sees, SystemEvent, AUTOSTART_ARG};
use crate::hotkeys::{Combo, HOTKEYS};
use crate::lifecycle::request_graceful_exit;
use crate::notify::{known_buttons, Notice};
use crate::overlay::OverlayState;
use popout_macos::{Event, Front, Shortcut, WentBack};
use std::ffi::c_void;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Mutex};
use std::time::Duration;
use tauri::menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::{AppHandle, Config, Manager, WebviewWindowBuilder, WindowEvent};

/// The rules know Windows' lock screen: neither work nor a detour, so the clock stops.
const LOCK_SCREEN: &str = "lockapp.exe";

pub fn prepare() {}

pub fn info() -> PlatformInfo {
    let can = popout_macos::abilities();
    PlatformInfo {
        system: "macos",
        sees: sees(can.sees_apps),
        idle: can.idle,
        floating_pet: can.floating_pet,
        network_block: super::shield::IS_HERE,
        tray: can.tray,
        autostart: can.autostart,
        put_away: can.put_away,
        close_apps: can.close_apps,
        go_back: can.go_back,
        hotkeys: can.hotkeys,
        notices: can.notices,
        notice_buttons: can.notice_buttons,
        pet_failed: false,
    }
}

/// Never titles: reading them needs a permission this version does not ask for.
fn sees(apps: bool) -> Sees {
    if apps {
        Sees::Apps
    } else {
        Sees::Nothing
    }
}

/// The app keeps its icon in the Dock and the menu at the top all the time. Closing the window only
/// hides it, as on Windows: the pet and the icon in the menu bar stay.
pub fn set_up(app: &AppHandle, dir: Option<&Path>) {
    popout_macos::keep_the_clock_on_time();
    if let Err(e) = open_the_pet(app) {
        eprintln!("pop_OUT: could not open the window of the pet: {e}");
        // It stays in the main window, or it would speak where nobody can hear it.
        super::pet_failed();
    }
    float_the_pet(app);
    let quitting = app.clone();
    popout_macos::watch_quit(move || request_graceful_exit(&quitting));
    if let Err(e) = set_menu(app, dir) {
        // Tauri's own menu stays, in English.
        eprintln!("pop_OUT: could not set the menu: {e}");
    }
}

/// Tauri would open the window of the pet with a process of its own, and at the start the two could wait
/// for each other for ever (see `page_beside`). Opened here, it shares the one of the main window.
pub fn leave_the_pet_to_us(config: &mut Config) {
    for window in &mut config.app.windows {
        window.create = window.label != "overlay";
    }
}

/// The pet's window was opened with the process of the main one.
static SHARES_PROCESS: AtomicBool = AtomicBool::new(false);

pub fn pet_shares_process() -> bool {
    SHARES_PROCESS.load(Ordering::Relaxed)
}

/// After a crash, when the main window has already been told to load again.
pub fn open_pet_again(app: &AppHandle) -> bool {
    if let Some(old) = app.get_webview_window("overlay") {
        // Tauri gives its name to another one only when it has gone, and that takes a turn of the main thread.
        let (tell, told) = mpsc::channel();
        old.on_window_event(move |event| {
            if matches!(event, WindowEvent::Destroyed) {
                let _ = tell.send(());
            }
        });
        let _ = app.run_on_main_thread(move || {
            popout_macos::let_pet_go();
            let _ = old.destroy();
        });
        if told.recv_timeout(Duration::from_secs(10)).is_err() {
            eprintln!("pop_OUT: the old window of the pet does not go");
            return false;
        }
    }
    let (tell, told) = mpsc::channel();
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let opened = open_the_pet(&handle);
        float_the_pet(&handle);
        let _ = tell.send(opened);
    });
    match told.recv() {
        Ok(Ok(())) => true,
        Ok(Err(e)) => {
            eprintln!("pop_OUT: could not open the window of the pet again: {e}");
            false
        }
        // The app is closing.
        Err(_) => false,
    }
}

fn open_the_pet(app: &AppHandle) -> tauri::Result<()> {
    let Some(config) = app.config().app.windows.iter().find(|window| window.label == "overlay") else {
        return Ok(());
    };
    let mut pet = WebviewWindowBuilder::from_config(app, config)?;
    let (tell, told) = mpsc::channel();
    if let Some(main) = app.get_webview_window("main") {
        // On the main thread, where this runs, the answer comes at once.
        let _ = main.with_webview(move |page| {
            let _ = tell.send(page.inner() as usize);
        });
    }
    let mut shares = false;
    if let Ok(page) = told.try_recv() {
        // SAFETY: Tauri has just given it as the page of the main window, which is not closed before the app.
        if let Some(beside) = unsafe { popout_macos::page_beside(page as *mut c_void) } {
            pet = pet.with_webview_configuration(beside);
            shares = true;
        }
    }
    pet.build()?;
    SHARES_PROCESS.store(shares, Ordering::Relaxed);
    Ok(())
}

fn float_the_pet(app: &AppHandle) {
    let Some(window) = app.get_webview_window("overlay").and_then(|pet| pet.ns_window().ok()) else {
        return;
    };
    let app = app.clone();
    let is_speaking = move || {
        app.try_state::<Mutex<OverlayState>>().is_some_and(|state| match state.try_lock() {
            Ok(pet) => pet.bubble.open || pet.bubble.walking,
            // Something is being changed there: better seen than silent.
            Err(_) => true,
        })
    };
    // SAFETY: Tauri has just given it as the window of the pet.
    unsafe { popout_macos::float_pet(window, is_speaking) };
}

const QUIT: &str = "mac-quit";
const MINIMIZE: &str = "mac-minimize";
const CLOSE: &str = "mac-close";

/// The menu at the top of the screen. Without Edit, Cmd+C and Cmd+V do nothing in a Mac app. Quit,
/// Minimize and Close are ours: macOS' own Quit would not save first, and the other two only work
/// on windows with macOS' own title bar.
fn set_menu(app: &AppHandle, dir: Option<&Path>) -> tauri::Result<()> {
    // The menu is made before the window has read the language, so a change of it is seen here the next
    // time pop_OUT starts.
    let words = popout_macos::menu_words(dir.and_then(crate::storage::saved_language).as_deref());
    let item = |id: &str, text: &str, keys: &str| MenuItemBuilder::with_id(id, text).accelerator(keys).build(app);
    let pop_out = SubmenuBuilder::new(app, "pop_OUT")
        .about_with_text(words.about, None)
        .separator()
        .hide_with_text(words.hide)
        .hide_others_with_text(words.hide_others)
        .show_all_with_text(words.show_all)
        .separator()
        .item(&item(QUIT, words.quit, "Cmd+Q")?)
        .build()?;
    let edit = SubmenuBuilder::new(app, words.edit)
        .undo_with_text(words.undo)
        .redo_with_text(words.redo)
        .separator()
        .cut_with_text(words.cut)
        .copy_with_text(words.copy)
        .paste_with_text(words.paste)
        .select_all_with_text(words.select_all)
        .build()?;
    let window = SubmenuBuilder::new(app, words.window)
        .item(&item(MINIMIZE, words.minimize, "Cmd+M")?)
        .item(&item(CLOSE, words.close, "Cmd+W")?)
        .build()?;
    app.set_menu(MenuBuilder::new(app).items(&[&pop_out, &edit, &window]).build()?)?;
    app.on_menu_event(|app, event| {
        // The keys of a menu work whichever window is in use, and this one may not be it (About).
        let window = app.get_webview_window("main").filter(|main| main.is_focused().unwrap_or(false));
        match (event.id().as_ref(), window) {
            (QUIT, _) => request_graceful_exit(app),
            (MINIMIZE, Some(window)) => drop(window.minimize()),
            (CLOSE, Some(window)) => drop(window.close()),
            _ => {}
        }
    });
    Ok(())
}

/// A click on the icon in the Dock brings the window back, as with any other Mac app.
pub fn on_run_event(app: &AppHandle, event: &tauri::RunEvent) {
    if let tauri::RunEvent::Reopen { .. } = event {
        crate::tray::show_main_window(app);
    }
}

fn window(front: Front) -> ActiveWindowInfo {
    ActiveWindowInfo {
        process_name: if front.locked { LOCK_SCREEN.to_string() } else { front.app },
        window_title: String::new(),
        exe_path: String::new(),
        is_self: front.is_self,
        idle_seconds: front.idle_seconds,
        timestamp: now_millis(),
        // Also where apps are not seen: the lock is.
        sees: sees(front.locked || popout_macos::abilities().sees_apps),
    }
}

pub fn query_active_window() -> ActiveWindowInfo {
    window(popout_macos::front())
}

pub fn list_running_apps() -> Vec<RunningAppInfo> {
    popout_macos::open_apps()
        .into_iter()
        .map(|app| RunningAppInfo {
            process_name: app,
            window_title: String::new(),
            exe_path: String::new(),
        })
        .collect()
}

pub fn start_window_monitor<F>(on_change: F)
where
    F: Fn(ActiveWindowInfo) + Send + Sync + 'static,
{
    popout_macos::watch_front(move |front| on_change(window(front)));
}

pub fn start_system_monitor<F>(on_event: F)
where
    F: Fn(SystemEvent) + Send + Sync + 'static,
{
    popout_macos::watch_system(move |event| {
        on_event(match event {
            Event::Sleep(at) => SystemEvent::Suspend(at),
            Event::Wake(at) => SystemEvent::Resume(at),
            Event::Returned => SystemEvent::UserReturned,
            Event::SessionEnding => SystemEvent::EndSession,
            Event::ScreensChanged => SystemEvent::DisplayChanged,
            Event::AbilitiesChanged => SystemEvent::InfoChanged,
            Event::Shortcut(at) => match HOTKEYS.get(at) {
                Some((_, _, action)) => SystemEvent::Hotkey(action),
                None => return,
            },
        });
    });
}

pub fn show_notice<F>(_app_id: &str, notice: &Notice, on_click: F) -> bool
where
    F: Fn(String) + Send + 'static,
{
    let buttons = known_buttons(&notice.buttons);
    let notice = popout_macos::Notice {
        tag: notice.tag.clone(),
        title: notice.title.clone(),
        text: notice.text.clone(),
        buttons: buttons.iter().map(|b| (b.id.clone(), b.label.clone())).collect(),
        silent: notice.silent,
        seconds: notice.lifetime().as_secs(),
    };
    popout_macos::show_notice(&notice, move |pressed| on_click(pressed.to_string()))
}

pub fn remove_notice(_app_id: &str, tag: &str) {
    popout_macos::remove_notice(tag);
}

pub fn set_hotkeys(combo: Option<Combo>) -> u32 {
    let shift = combo == Some(Combo::CtrlAltShift);
    let all = HOTKEYS.map(|(_, letter, _)| Shortcut { letter: char::from(letter as u8), shift });
    let refused = popout_macos::set_shortcuts(if combo.is_some() { &all } else { &[] });
    refused.into_iter().fold(0, |mask, at| mask | 1 << at)
}

pub fn watch_user_return(enabled: bool) {
    popout_macos::watch_return(enabled);
}

pub fn get_autostart() -> bool {
    popout_macos::autostart()
}

pub fn set_autostart(enabled: bool) -> bool {
    let exe = std::env::current_exe().ok();
    let command = exe.map(|exe| [exe.to_string_lossy().into_owned(), AUTOSTART_ARG.to_string()]);
    popout_macos::set_autostart(command.as_ref().filter(|_| enabled).map(|c| c.as_slice()))
}

pub fn record_allowed_window() {
    popout_macos::remember_work();
}

pub fn open_folder(dir: &Path) -> Result<(), String> {
    popout_macos::open_folder(dir)
}

pub fn open_page(address: &str) -> Result<(), String> {
    popout_macos::open_page(address)
}

/// The pet's window never takes the keyboard on a Mac.
pub fn keep_keyboard(work: impl FnOnce()) {
    work();
}

pub fn return_to_work() -> &'static str {
    match popout_macos::go_back() {
        WentBack::Done => "done",
        WentBack::Same => "same",
        WentBack::Gone => "gone",
        WentBack::Refused => "refused",
    }
}

pub fn user_is_busy() -> bool {
    popout_macos::is_busy()
}

pub fn foreground_monitor_center() -> Option<(i32, i32)> {
    popout_macos::screen_in_front()
}

pub fn enforce_window_shield(expected_process: &str, close_app: bool) -> bool {
    popout_macos::put_away(expected_process, close_app)
}

/// The menu bar draws it 18 points high; the bigger picture is for its sharper screens.
pub fn tray_icon_side() -> i32 {
    48
}
