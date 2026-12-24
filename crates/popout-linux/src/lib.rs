//! What pop_OUT asks of Linux. It knows nothing of Tauri or of the rules, so it can be checked and
//! tested by itself; `desktop/src-tauri/src/platform/linux.rs` puts the two together.
//!
//! On other systems this crate is empty, except in tests: what needs no Linux (names of apps, files
//! of version 0.3) is tested on any computer. What does goes in modules with
//! `#[cfg(target_os = "linux")]`.
//!
//! The rule for every function here: say what is true. What this desktop does not offer is `false`
//! in [`Abilities`], and the window hides it or explains it. No function asks for administrator
//! rights, opens a connection to another computer, or looks at something again and again on a timer.
//!
//! | Who knows it | Where |
//! | --- | --- |
//! | The screen: windows, time away, shortcuts | `x11.rs`, `wayland.rs` |
//! | The desktop: notifications, panel, screen saver, a second copy | `session_bus.rs` |
//! | The computer: sleep, shutdown, lock | `system_bus.rs` |
//! | All of it together | `hub.rs` |
#![cfg(any(target_os = "linux", test))]
// On other systems only the tests use what needs no Linux, and not all of it.
#![cfg_attr(not(target_os = "linux"), allow(dead_code))]

mod autostart;
mod desktop;
mod folder;
mod keys;
mod names;
mod notices;
pub mod saved;
mod state;
mod toplevels;
mod work;

#[cfg(target_os = "linux")]
mod hub;
#[cfg(target_os = "linux")]
mod session_bus;
#[cfg(target_os = "linux")]
mod signals;
#[cfg(target_os = "linux")]
mod system;
#[cfg(target_os = "linux")]
mod system_bus;
#[cfg(target_os = "linux")]
mod wayland;
#[cfg(target_os = "linux")]
mod x11;

#[cfg(target_os = "linux")]
pub use system::*;

/// How much this desktop tells about the window in front.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Sees {
    /// The app and the title of its window: X11, and Wayland desktops made like wlroots.
    Titles,
    /// The app, but not the title.
    Apps,
    /// Neither: GNOME and KDE on Wayland. The session is a timer the user runs.
    #[default]
    Nothing,
}

/// What can be done on this desktop, as it is now. The window shows a switch only for what is true.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Abilities {
    pub sees: Sees,
    /// Tell how long nobody has touched the computer.
    pub idle: bool,
    /// Put the pet's little window where we want, above the others.
    pub floating_pet: bool,
    /// An icon in the panel. True only if there is a panel that shows them *and* the library that
    /// draws them can be loaded: Tauri stops the whole app if it is missing.
    pub tray: bool,
    /// Start when the user signs in.
    pub autostart: bool,
    /// Minimize the window of an app.
    pub put_away: bool,
    /// Ask an app to close, as its own close button does. Never kill it.
    pub close_apps: bool,
    /// Bring the last work window to the front.
    pub go_back: bool,
    /// Shortcuts that work with another app in front.
    pub hotkeys: bool,
    /// Notifications of the desktop.
    pub notices: bool,
    /// Buttons in them.
    pub notice_buttons: bool,
}

/// What is in front.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Front {
    /// What this answer is based on. It can change while pop_OUT runs, if the connection to the
    /// screen is lost.
    pub sees: Sees,
    /// The app, by the name the rules know it by: the one of its program on Windows, in small
    /// letters, `.exe` included. "org.mozilla.firefox" is `firefox.exe`, VS Code is `code.exe` (all
    /// of them are in `crates/popout-core/src/sites.rs`). An app the rules do not know is its short
    /// name: "org.kde.kate" is `kate.exe`, and the window shows "Kate". File managers and the
    /// desktop itself are `explorer.exe`, which is neither work nor a detour. Empty: no window.
    /// Every terminal (GNOME Terminal, Konsole, kitty, Alacritty...) is `system-terminal.exe`, so
    /// that the profile for code allows it.
    pub app: String,
    /// The title of its window. It is a private thing: it is given to the rules and forgotten, never
    /// written to disk or to a log.
    pub title: String,
    /// The window in front is pop_OUT's.
    pub is_self: bool,
    /// The screen is locked. The clock stops at once, also where apps are not seen.
    pub locked: bool,
    /// Seconds since the last key or mouse movement. 0 where it is not known.
    pub idle_seconds: u64,
}

/// An app with a window open.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct OpenApp {
    /// As in [`Front::app`].
    pub app: String,
    pub title: String,
}

/// Something the desktop tells pop_OUT.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Event {
    /// The computer is about to sleep (ms since 1970).
    Sleep(u64),
    /// It woke up (ms since 1970).
    Wake(u64),
    /// Somebody is back at the computer, after [`watch_return`]`(true)`; also when it is unlocked.
    Returned,
    /// The session or the computer is ending. The one who hears it may take up to 1.5 seconds to
    /// save, so the desktop has to be asked to wait where it can be.
    SessionEnding,
    /// pop_OUT was started again. The other copy is gone already: this one shows its window.
    OpenedAgain,
    /// The shortcut at this place of the list given to [`set_shortcuts`].
    Shortcut(usize),
    /// [`abilities`] gives another answer now (the panel started, the screen connection was lost).
    AbilitiesChanged,
}

/// Ctrl+Alt (and Shift) and a letter.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Shortcut {
    /// A capital letter.
    pub letter: char,
    pub shift: bool,
}

/// A notification.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Notice {
    /// "nudge" or "news". A new one takes the place of the last one with the same tag.
    pub tag: String,
    /// The name of the pet, and what it says. Plain text: the server may read tags in it, so they
    /// have to be escaped.
    pub title: String,
    pub text: String,
    /// At most three: what to answer when it is pressed, and what it says. Left out if
    /// [`Abilities::notice_buttons`] is false.
    pub buttons: Vec<(String, String)>,
    pub silent: bool,
    /// It goes away after this long, also from the list of old notifications: a nudge can name a
    /// page.
    pub seconds: u64,
}

/// What a click on the notification itself, outside its buttons, answers.
pub const NOTICE_OPEN: &str = "open";

/// How it went when bringing the work window to the front.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WentBack {
    Done,
    /// It is the one already in front.
    Same,
    /// It was closed, or there was none yet.
    Gone,
    /// The desktop did not allow it.
    Refused,
}

/// Which screen system the window toolkit should use, decided before it starts: the value for
/// `GDK_BACKEND`, or None to leave it alone. On Wayland no app may place its own windows, so the pet
/// could not float; through XWayland it can. None if the user has set GDK_BACKEND, on plain X11, or
/// without XWayland. `env` reads an environment variable.
pub fn choose_display(env: impl Fn(&str) -> Option<String>) -> Option<&'static str> {
    desktop::choose_display(env)
}
