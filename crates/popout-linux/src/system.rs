//! What the rest of pop_OUT calls.
use crate::hub::hub;
use crate::session_bus::{claim, say_alone, Copy, SessionBus};
use crate::{autostart as file, desktop, folder};
use crate::{Abilities, Event, Front, Notice, OpenApp, Shortcut, WentBack};
use std::ffi::OsString;
use std::fs::{DirBuilder, File, TryLockError};
use std::io;
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::OnceLock;
use std::thread::sleep;
use std::time::{Duration, Instant};

fn env(name: &str) -> Option<String> {
    std::env::var(name).ok()
}

/// The first thing of all: whether another copy of pop_OUT is open, also one of version 0.3, which
/// would write the same files. That one shows its window, unless `quiet` (this one was started by the
/// desktop, not by the user), and this one has to end.
pub fn hand_over(quiet: bool) -> bool {
    match claim(quiet) {
        Copy::Second => true,
        // The first on this bus. There can be another copy on another one (`dbus-run-session` makes
        // one), and without a bus nobody can be asked. Two at a time would write over each other.
        Copy::First | Copy::NoBus => !is_only_copy(),
    }
}

/// Holds a file that only one program can hold. Linux lets go of it when that program ends, however it
/// ends; a copy that is ending now gets half a second to do it. Where it cannot be made, or the disk
/// knows nothing of this, pop_OUT opens: two copies are rare, and one that never opens is no use.
fn is_only_copy() -> bool {
    static HELD: OnceLock<File> = OnceLock::new();
    let Some(Ok(file)) = data_folder().map(only_copy_file) else {
        return true;
    };
    let give_up = Instant::now() + Duration::from_millis(500);
    loop {
        match file.try_lock() {
            Ok(()) => {
                let _ = HELD.set(file);
                return true;
            }
            Err(TryLockError::Error(_)) => return true,
            Err(TryLockError::WouldBlock) if Instant::now() >= give_up => return false,
            Err(TryLockError::WouldBlock) => sleep(Duration::from_millis(50)),
        }
    }
}

/// Next to the diary, which is what two copies would write over each other.
fn only_copy_file(dir: PathBuf) -> io::Result<File> {
    DirBuilder::new().recursive(true).mode(0o700).create(&dir)?;
    File::options()
        .write(true)
        .create(true)
        .truncate(false)
        .mode(0o600)
        .open(dir.join("open.lock"))
}

/// Where pop_OUT keeps what it saves. The app has it from Tauri, which is not there yet when this is
/// asked and which looks for it in the same way.
fn data_folder() -> Option<PathBuf> {
    let data = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .filter(|data| data.is_absolute())
        .or_else(|| Some(std::env::home_dir()?.join(".local/share")))?;
    Some(data.join("io.github.adnanbkz.popout"))
}

/// What can be done here, now. Called often (each time the window is closed, say): the answer is
/// remembered, and [`Event::AbilitiesChanged`] tells when it changes. The first call may wait for the
/// desktop to answer, one second at most.
pub fn abilities() -> Abilities {
    hub().abilities()
}

/// What is in front now, for the main window. It counts as told: see [`watch_front`].
pub fn front() -> Front {
    let hub = hub();
    let mut front = hub.answer_front();
    let knows = hub
        .screen()
        .is_some_and(|screen| screen.idle_seconds().is_some());
    if !knows {
        // GNOME on Wayland says it only when asked, through the bus.
        front.idle_seconds = hub
            .bus
            .get()
            .and_then(SessionBus::idle_seconds)
            .unwrap_or(0);
    }
    front
}

/// The apps with a window open, each once, without pop_OUT, the desktop or its panels.
pub fn open_apps() -> Vec<OpenApp> {
    hub()
        .screen()
        .map(|screen| screen.open())
        .unwrap_or_default()
}

/// Tells every change of what is in front: another window, another title of the same one (a browser
/// tab), the screen locked or unlocked. Called once, when the app starts; it returns at once. Where
/// apps are not seen it still tells about the lock.
pub fn watch_front(on_change: impl Fn(Front) + Send + Sync + 'static) {
    let hub = hub();
    let _ = hub.on_front.set(Box::new(on_change));
    // What is in front already. From another thread, because the desktop may be slow to say it.
    std::thread::spawn(|| hub.tell_front());
}

/// Tells the rest of the events. Called once, when the app starts; it returns at once.
pub fn watch_system(on_event: impl Fn(Event) + Send + Sync + 'static) {
    let _ = hub().on_event.set(Box::new(on_event));
}

/// Tell [`Event::Returned`] once, the next time somebody touches the computer. Only asked for while
/// they are away; `false` stops it.
pub fn watch_return(on: bool) {
    let hub = hub();
    match hub
        .screen()
        .filter(|screen| screen.idle_seconds().is_some())
    {
        Some(screen) => screen.watch_return(on),
        None => {
            if let Some(bus) = hub.bus.get() {
                bus.watch_return(on);
            }
        }
    }
}

/// Shows a notification. `on_click` gets the first half of the pressed button, or
/// [`crate::NOTICE_OPEN`], and is called from a thread of its own. False if the desktop did not take
/// it.
pub fn show_notice(notice: &Notice, on_click: impl Fn(&str) + Send + 'static) -> bool {
    hub()
        .bus
        .get()
        .is_some_and(|bus| bus.show(notice, Box::new(on_click)))
}

/// Takes away the notification with this tag, if it is still there.
pub fn remove_notice(tag: &str) {
    if let Some(bus) = hub().bus.get() {
        bus.remove(tag);
    }
}

/// Where [`leave_notice`] puts what the other program has to say.
pub const LAST_WORDS: &str = "POP_OUT_LAST_WORDS";

/// Shows a notification that is still there when pop_OUT has ended. GNOME takes away the ones of an
/// app as soon as it ends, but not those of a program without windows or launcher, as `notify-send`.
/// So this program is started once more, only to say it. False if the desktop did not take it.
pub fn leave_notice(text: &str) -> bool {
    let said = std::env::current_exe()
        .and_then(|program| Command::new(program).env(LAST_WORDS, text).status());
    said.is_ok_and(|end| end.success())
}

/// The very first thing of all: if this program was only started to say something, says it and tells
/// how it went. Then it has to end. None: this is pop_OUT.
pub fn say_last_words() -> Option<bool> {
    env(LAST_WORDS).map(|text| say_alone(&text))
}

/// Before the app ends: takes away its notifications, whose buttons nobody would answer.
pub fn say_goodbye() {
    hub().say_goodbye();
}

/// Listens for these shortcuts instead of the ones before; an empty list listens for none. Returns
/// the places of the ones that could not be had, because another app has them or because this desktop
/// has no such thing (Wayland). Nothing reads the keyboard for this: X11 tells about these exact ones.
pub fn set_shortcuts(wanted: &[Shortcut]) -> Vec<usize> {
    match hub().screen() {
        Some(screen) => screen.set_shortcuts(wanted),
        None => (0..wanted.len()).collect(),
    }
}

/// Whether pop_OUT starts at sign-in.
pub fn autostart() -> bool {
    file::file(env).is_some_and(|file| file::is_on(&file))
}

/// Turns it on (starting `command`, a program and its arguments) or off. Returns how it is now.
pub fn set_autostart(command: Option<&[String]>) -> bool {
    if let Some(file) = file::file(env) {
        let _ = file::set(&file, command);
    }
    autostart()
}

/// If it is on but the program it starts is gone (an AppImage that was moved, or replaced by a newer
/// one), makes it start `command`.
pub fn repair_autostart(command: &[String]) {
    if let Some(file) = file::file(env) {
        file::repair(&file, command);
    }
}

/// The window in front is the work: remember it for [`go_back`]. Only in memory.
pub fn remember_work() {
    let hub = hub();
    if let Some(screen) = hub.screen() {
        hub.work.remember(screen);
    }
}

/// Brings the remembered window to the front.
pub fn go_back() -> WentBack {
    let hub = hub();
    hub.screen()
        .map_or(WentBack::Gone, |screen| hub.work.go_back(screen))
}

/// Minimizes the window in front, or asks it to close, but only if it still is one of `app` (as in
/// [`Front::app`]), and never pop_OUT, the desktop or its panels. True if it was done; the remembered
/// work window comes to the front then, as on Windows.
pub fn put_away(app: &str, close: bool) -> bool {
    let hub = hub();
    hub.screen()
        .is_some_and(|screen| hub.work.put_away(screen, app, close))
}

/// Full screen (a film, a game, a presentation), locked, or "do not disturb": good news can wait.
pub fn is_busy() -> bool {
    let hub = hub();
    hub.is_locked()
        || hub.screen().is_some_and(|screen| screen.is_full_screen())
        || hub.bus.get().is_some_and(SessionBus::is_quiet)
}

/// The middle of the screen the user is working on, in real pixels from the top left corner of the
/// whole desktop. The pet walks there.
pub fn screen_in_front() -> Option<(i32, i32)> {
    hub().screen()?.middle()
}

/// Opens a folder in the file manager.
pub fn open_folder(dir: &Path) -> Result<(), String> {
    if !dir.is_dir() {
        return Err(format!("{} is not there", dir.display()));
    }
    let address = folder::address(dir.as_os_str().as_bytes());
    let asked = hub().bus.get().map(|bus| {
        bus.show_folder(address.clone(), |address| {
            let _ = open_with_the_usual(address);
        })
    });
    match asked {
        // Open, or on its way.
        Some(Some(true) | None) => Ok(()),
        _ => open_with_the_usual(&address),
    }
}

/// Opens a web page in the browser the person uses.
pub fn open_page(address: &str) -> Result<(), String> {
    open_with_the_usual(address)
}

/// The small program every desktop has to open things with whatever the user chose.
fn open_with_the_usual(address: &str) -> Result<(), String> {
    let mut open = Command::new("xdg-open");
    open.arg(address)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    for name in folder::ONLY_OURS {
        open.env_remove(name);
    }
    if let Some(path) = path_without_ours() {
        open.env("PATH", path);
    }
    let mut child = open
        .spawn()
        .map_err(|e| format!("could not open {address}: {e}"))?;
    // Somebody has to wait for it, or Linux keeps its name in the list of programs.
    std::thread::spawn(move || child.wait());
    Ok(())
}

/// An AppImage puts its own programs first, and there is one called xdg-open among them.
fn path_without_ours() -> Option<OsString> {
    let ours = std::env::var_os("APPDIR").filter(|dir| !dir.is_empty())?;
    let path = std::env::var_os("PATH")?;
    let others = std::env::split_paths(&path).filter(|dir| !dir.starts_with(&ours));
    std::env::join_paths(others).ok()
}

/// See [`crate::choose_display`]: which desktop this is, for what the window toolkit has to ask by
/// itself.
pub fn is_gnome() -> bool {
    desktop::Desktop::read(env).is_gnome()
}
