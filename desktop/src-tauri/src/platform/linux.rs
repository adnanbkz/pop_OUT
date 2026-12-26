// Linux' side of the list in mod.rs. The work is in crates/popout-linux; this file turns its answers
// into the ones the app uses, and does the little that needs Tauri or its window toolkit.
use super::{now_millis, ActiveWindowInfo, PlatformInfo, RunningAppInfo, Sees, SystemEvent, AUTOSTART_ARG};
use crate::hotkeys::{Combo, HOTKEYS};
use crate::notify::{known_buttons, Notice, LAST_WORDS};
use crate::revive::{window_died, Death};
use popout_linux::{Event, Front, Shortcut, WentBack};
use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
use std::path::Path;
use std::sync::{Arc, OnceLock};
use tauri::Manager;

/// The rules know Windows' lock screen: neither work nor a detour, so the clock stops.
const LOCK_SCREEN: &str = "lockapp.exe";

/// For what the desktop asks at any moment: "show your window".
static APP: OnceLock<tauri::AppHandle> = OnceLock::new();

pub fn prepare() {
    if let Some(said) = popout_linux::say_last_words() {
        std::process::exit(i32::from(!said));
    }
    // Before Tauri's own check of the same: this one also sees a copy of version 0.3, which may still
    // be open after an update and keeps its files in the same folder.
    if popout_linux::hand_over(super::is_autostart_launch(std::env::args())) {
        std::process::exit(0);
    }
    // On Wayland no app may choose where its windows go, so the pet could not float. Through XWayland
    // it can. It has to be said before GTK starts.
    if let Some(display) = popout_linux::choose_display(|name| std::env::var(name).ok()) {
        std::env::set_var("GDK_BACKEND", display);
    }
}

pub fn info() -> PlatformInfo {
    let can = popout_linux::abilities();
    PlatformInfo {
        system: "linux",
        sees: sees(can.sees),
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

fn sees(sees: popout_linux::Sees) -> Sees {
    match sees {
        popout_linux::Sees::Titles => Sees::Titles,
        popout_linux::Sees::Apps => Sees::Apps,
        popout_linux::Sees::Nothing => Sees::Nothing,
    }
}

pub fn set_up(app: &tauri::AppHandle, dir: Option<&Path>) {
    let _ = APP.set(app.clone());
    if let Some(dir) = dir {
        keep_private(dir);
        // Before anything reads this folder: 0.3 kept its files in it too.
        let language = popout_linux::saved::language_of(|name| std::env::var(name).ok());
        let brought = crate::storage::bring_over(dir, |[settings, session, today]| {
            let old = popout_linux::saved::OldFiles { settings, session, today };
            popout_linux::saved::bring_over(&old, now_millis(), &language).map(|new| (new.state, new.session))
        });
        if let Err(why) = brought {
            // Nothing is lost: the page has it all the same, and the next start tries again.
            eprintln!("pop_OUT could not bring over what version 0.3 saved: {why}");
        }
    }
    if let Some(command) = start_command() {
        popout_linux::repair_autostart(&command);
    }
    if let Some(gtk) = app.get_webview_window("overlay").and_then(|pet| pet.gtk_window().ok()) {
        use gtk::prelude::GtkWindowExt;
        // Before it is shown for the first time. Window managers that tile leave this kind of window
        // floating, and none gives it the keyboard.
        gtk.set_type_hint(gtk::gdk::WindowTypeHint::Utility);
        gtk.set_accept_focus(false);
    }
}

/// The page of a window died, for whatever reason: WebKit never loads it again by itself.
pub fn watch_pages(app: &tauri::AppHandle) {
    for label in ["main", "overlay"] {
        let Some(window) = app.get_webview_window(label) else {
            continue;
        };
        let app = app.clone();
        let _ = window.with_webview(move |page| {
            use webkit2gtk::WebViewExt;
            page.inner().connect_web_process_terminated(move |_, _| window_died(&app, label, Death::Page));
        });
    }
}

/// Only the user may look into the folder of their data. The web view can have made it already, open
/// to everyone on this computer, and files copied from another place keep whatever they had.
fn keep_private(dir: &Path) {
    let _ = std::fs::DirBuilder::new().recursive(true).mode(0o700).create(dir);
    let only_mine = |path: &Path, mode| std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode));
    let _ = only_mine(dir, 0o700);
    for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        // Our own files, not the folders of the web view, nor what a link points to.
        let is_file = entry.file_type().is_ok_and(|kind| kind.is_file());
        if is_file && entry.file_name().to_string_lossy().contains(".json") {
            let _ = only_mine(&entry.path(), 0o600);
        }
    }
}

pub fn on_run_event(_app: &tauri::AppHandle, event: &tauri::RunEvent) {
    if matches!(event, tauri::RunEvent::Exit) {
        popout_linux::say_goodbye();
    }
}

fn window(front: Front) -> ActiveWindowInfo {
    let (process_name, window_title, sees) = if front.locked {
        // Also where apps are not seen: the lock is.
        (LOCK_SCREEN.to_string(), String::new(), Sees::Apps)
    } else {
        (front.app, front.title, sees(front.sees))
    };
    ActiveWindowInfo {
        process_name,
        window_title,
        exe_path: String::new(),
        is_self: front.is_self,
        idle_seconds: front.idle_seconds,
        timestamp: now_millis(),
        sees,
    }
}

pub fn query_active_window() -> ActiveWindowInfo {
    window(popout_linux::front())
}

pub fn list_running_apps() -> Vec<RunningAppInfo> {
    popout_linux::open_apps()
        .into_iter()
        .map(|open| RunningAppInfo {
            process_name: open.app,
            window_title: open.title,
            exe_path: String::new(),
        })
        .collect()
}

pub fn start_window_monitor<F>(on_change: F)
where
    F: Fn(ActiveWindowInfo) + Send + Sync + 'static,
{
    popout_linux::watch_front(move |front| on_change(window(front)));
}

pub fn start_system_monitor<F>(on_event: F)
where
    F: Fn(SystemEvent) + Send + Sync + 'static,
{
    let on_event = Arc::new(on_event);
    watch_screens(on_event.clone());
    popout_linux::watch_system(move |event| {
        on_event(match event {
            Event::Sleep(at) => SystemEvent::Suspend(at),
            Event::Wake(at) => SystemEvent::Resume(at),
            Event::Returned => SystemEvent::UserReturned,
            Event::SessionEnding => SystemEvent::EndSession,
            Event::OpenedAgain => {
                if let Some(app) = APP.get().cloned() {
                    let _ = app.clone().run_on_main_thread(move || crate::tray::show_main_window(&app));
                }
                return;
            }
            Event::AbilitiesChanged => SystemEvent::InfoChanged,
            Event::Shortcut(at) => match HOTKEYS.get(at) {
                Some((_, _, action)) => SystemEvent::Hotkey(action),
                None => return,
            },
        });
    });
}

/// The window toolkit hears about screens on X11 and on Wayland alike. It tells several times for one
/// change, which does no harm: the pet is put back in its place each time.
fn watch_screens<F: Fn(SystemEvent) + 'static>(on_event: Arc<F>) {
    // It may only be asked from the thread it runs on, and this is it: see `setup` in main.rs.
    if !gtk::is_initialized_main_thread() {
        return;
    }
    let Some(screen) = gtk::gdk::Screen::default() else {
        return;
    };
    let resized = on_event.clone();
    screen.connect_monitors_changed(move |_| on_event(SystemEvent::DisplayChanged));
    screen.connect_size_changed(move |_| resized(SystemEvent::DisplayChanged));
}

pub fn show_notice<F>(_app_id: &str, notice: &Notice, on_click: F) -> bool
where
    F: Fn(String) + Send + 'static,
{
    if notice.tag == LAST_WORDS {
        return popout_linux::leave_notice(&notice.text);
    }
    let buttons = known_buttons(&notice.buttons);
    let notice = popout_linux::Notice {
        tag: notice.tag.clone(),
        title: notice.title.clone(),
        text: notice.text.clone(),
        buttons: buttons.iter().map(|b| (b.id.clone(), b.label.clone())).collect(),
        silent: notice.silent,
        seconds: notice.lifetime().as_secs(),
    };
    popout_linux::show_notice(&notice, move |pressed| on_click(pressed.to_string()))
}

pub fn remove_notice(_app_id: &str, tag: &str) {
    popout_linux::remove_notice(tag);
}

pub fn set_hotkeys(combo: Option<Combo>) -> u32 {
    let shift = combo == Some(Combo::CtrlAltShift);
    let all = HOTKEYS.map(|(_, letter, _)| Shortcut { letter: char::from(letter as u8), shift });
    let refused = popout_linux::set_shortcuts(if combo.is_some() { &all } else { &[] });
    refused.into_iter().fold(0, |mask, at| mask | 1 << at)
}

pub fn watch_user_return(enabled: bool) {
    popout_linux::watch_return(enabled);
}

pub fn get_autostart() -> bool {
    popout_linux::autostart()
}

/// What the desktop has to start at sign-in.
fn start_command() -> Option<[String; 2]> {
    // Inside an AppImage the program runs from a folder that is gone tomorrow; the file itself stays.
    let appimage = std::env::var_os("APPIMAGE").filter(|file| !file.is_empty());
    let program = appimage.map(Into::into).or_else(|| std::env::current_exe().ok())?;
    // A path that is not text cannot be written in the file the desktop reads.
    Some([program.to_str()?.to_string(), AUTOSTART_ARG.to_string()])
}

pub fn set_autostart(enabled: bool) -> bool {
    match start_command().filter(|_| enabled) {
        Some(command) => popout_linux::set_autostart(Some(&command)),
        None if enabled => popout_linux::autostart(),
        None => popout_linux::set_autostart(None),
    }
}

pub fn record_allowed_window() {
    popout_linux::remember_work();
}

pub fn open_folder(dir: &Path) -> Result<(), String> {
    popout_linux::open_folder(dir)
}

pub fn open_page(address: &str) -> Result<(), String> {
    popout_linux::open_page(address)
}

/// The pet's window is one that asks for nothing (see `set_up`), so there is nothing to give back.
pub fn keep_keyboard(work: impl FnOnce()) {
    work();
}

/// GTK never makes a window that cannot be resized smaller than 200 by 200, unless the window asks for
/// a size of its own. The pet is drawn in the far corner of its window, so it was left off the screen.
pub fn insist_on_size(pet: &tauri::WebviewWindow, size: tauri::PhysicalSize<u32>) {
    let window = pet.clone();
    let _ = pet.run_on_main_thread(move || {
        use gtk::prelude::WidgetExt;
        if let Ok(gtk) = window.gtk_window() {
            ask_for_size(&gtk, size, gtk.scale_factor().into());
        }
    });
}

/// `size` is in pixels of the screen, and GTK counts in its own.
fn ask_for_size(window: &impl gtk::prelude::IsA<gtk::Widget>, size: tauri::PhysicalSize<u32>, scale: f64) {
    use gtk::prelude::WidgetExt;
    let size = size.to_logical::<i32>(scale);
    window.set_size_request(size.width, size.height);
}

pub fn return_to_work() -> &'static str {
    match popout_linux::go_back() {
        WentBack::Done => "done",
        WentBack::Same => "same",
        WentBack::Gone => "gone",
        WentBack::Refused => "refused",
    }
}

pub fn user_is_busy() -> bool {
    popout_linux::is_busy() || gnome_is_quiet()
}

/// "Do not disturb" of GNOME is a setting of its own. The others say it through the notification
/// server.
fn gnome_is_quiet() -> bool {
    use gtk::{gio, prelude::SettingsExt};
    const NOTIFICATIONS: &str = "org.gnome.desktop.notifications";
    const SHOWS: &str = "show-banners";
    if !popout_linux::is_gnome() {
        return false;
    }
    // Asking for a setting that does not exist ends the program, so it is looked up first.
    let exists = gio::SettingsSchemaSource::default()
        .and_then(|all| all.lookup(NOTIFICATIONS, true))
        .is_some_and(|schema| schema.has_key(SHOWS));
    exists && !gio::Settings::new(NOTIFICATIONS).boolean(SHOWS)
}

pub fn foreground_monitor_center() -> Option<(i32, i32)> {
    popout_linux::screen_in_front()
}

pub fn enforce_window_shield(expected_process: &str, close_app: bool) -> bool {
    popout_linux::put_away(expected_process, close_app)
}

pub fn tray_icon_side() -> i32 {
    32
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_locked_screen_is_the_lock_screen_of_the_rules_and_nothing_else() {
        let front = Front { app: "firefox.exe".into(), title: "A page".into(), ..Front::default() };
        let seen = window(Front { sees: popout_linux::Sees::Titles, ..front.clone() });
        assert_eq!((seen.process_name.as_str(), seen.window_title.as_str()), ("firefox.exe", "A page"));
        assert_eq!(seen.sees, Sees::Titles);
        let locked = window(Front { locked: true, ..front });
        assert_eq!((locked.process_name.as_str(), locked.window_title.as_str()), (LOCK_SCREEN, ""));
        assert_eq!(locked.sees, Sees::Apps, "also where apps are not seen, the clock has to stop");
    }

    /// `xvfb-run -a cargo test --locked -- --ignored`
    #[test]
    #[ignore = "needs a screen"]
    fn gtk_makes_a_window_as_small_as_the_pet_only_if_it_asks() {
        use gtk::prelude::{ContainerExt, GtkWindowExt, WidgetExt};
        let ask = |window: &gtk::Window, (width, height): (u32, u32), scale| {
            ask_for_size(window, tauri::PhysicalSize { width, height }, scale);
        };
        gtk::init().expect("a screen");
        let window = gtk::Window::new(gtk::WindowType::Toplevel);
        // As Tauri makes the pet's, with something inside that asks for no size, as a page does.
        window.set_resizable(false);
        window.add(&gtk::DrawingArea::new());
        window.show_all();
        let becomes = |wanted: (i32, i32)| {
            window.resize(wanted.0, wanted.1);
            let start = std::time::Instant::now();
            while window.size() != wanted && start.elapsed().as_secs() < 3 {
                gtk::main_iteration_do(false);
                std::thread::sleep(std::time::Duration::from_millis(5));
            }
            window.size()
        };
        assert_eq!(becomes((104, 126)), (200, 200), "if not, insist_on_size is not needed any more");
        ask(&window, crate::overlay::compact_size("sm", 1.0), 1.0);
        assert_eq!(becomes((104, 126)), (104, 126));
        // A bubble comes and goes.
        ask(&window, (376, 246), 1.0);
        assert_eq!(becomes((376, 246)), (376, 246));
        // The same pet on a screen at 200% has twice the pixels, and the same size for GTK.
        ask(&window, crate::overlay::compact_size("sm", 2.0), 2.0);
        assert_eq!(becomes((104, 126)), (104, 126));
    }

    #[test]
    fn the_folder_and_our_files_are_only_for_their_owner() {
        let dir = std::env::temp_dir().join(format!("pop_out_private_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let mode = |path: &Path| std::fs::metadata(path).unwrap().permissions().mode() & 0o777;
        keep_private(&dir);
        assert_eq!(mode(&dir), 0o700, "made if it was not there");
        let state = dir.join("state.json");
        std::fs::write(&state, "{}").unwrap();
        for (path, open) in [(&dir, 0o755), (&state, 0o644)] {
            std::fs::set_permissions(path, std::fs::Permissions::from_mode(open)).unwrap();
        }
        keep_private(&dir);
        assert_eq!((mode(&dir), mode(&state)), (0o700, 0o600));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_desktop_is_told_to_start_a_program_that_exists() {
        let [program, argument] = start_command().expect("the tests run from a file");
        assert!(Path::new(&program).is_absolute());
        assert_eq!(argument, AUTOSTART_ARG);
    }
}
