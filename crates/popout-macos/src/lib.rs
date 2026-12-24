//! What pop_OUT asks of macOS. It knows nothing of Tauri or of the rules, so it can be checked and
//! tested by itself; `desktop/src-tauri/src/platform/macos.rs` puts the two together.
//!
//! On other systems this crate is empty, except in tests: what needs no Mac (names of apps, the file
//! for sign-in, the words of the menu, every decision) is tested on any computer. What does is in
//! `mac/`.
//!
//! The rule for every function here: say what is true. What is not offered is `false` in
//! [`Abilities`], and the window hides it or explains it. No function asks for administrator rights,
//! for Accessibility or for Screen Recording (so no window titles), opens a connection to another
//! computer, or looks at something again and again on a timer. There is one exception, only while the
//! user is away in the middle of a session, because macOS offers nothing else: see `watch_return`.
//!
//! macOS wants most of AppKit on the main thread. These functions are called from any thread, so each
//! one has to get there by itself where it matters.
#![cfg(any(target_os = "macos", test))]

mod names;
mod rules;
mod signin;
mod words;

#[cfg(target_os = "macos")]
mod mac;
#[cfg(target_os = "macos")]
pub use mac::*;

pub use words::MenuWords;

/// What can be done on this Mac, as it is now. The window shows a switch only for what is true.
/// Titles are not here: this version never reads them.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Abilities {
    /// Tell which app is in front. Without it the session is a timer the user runs.
    pub sees_apps: bool,
    /// Tell how long nobody has touched the computer.
    pub idle: bool,
    /// Put the pet's little window where we want, above the others.
    pub floating_pet: bool,
    /// An icon in the menu bar.
    pub tray: bool,
    /// Start when the user signs in.
    pub autostart: bool,
    /// Hide an app.
    pub put_away: bool,
    /// Ask an app to quit, as its own menu does. Never kill it.
    pub close_apps: bool,
    /// Bring the last work app to the front.
    pub go_back: bool,
    /// Shortcuts that work with another app in front.
    pub hotkeys: bool,
    /// Notifications, if the user has allowed them.
    pub notices: bool,
    /// Buttons in them.
    pub notice_buttons: bool,
}

/// What is in front.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Front {
    /// The app, by the name the rules know it by: the one of its program on Windows, in small
    /// letters, `.exe` included. Google Chrome is `chrome.exe`, VS Code is `code.exe`, Word is
    /// `winword.exe` (all of them are in `crates/popout-core/src/sites.rs`). An app the rules do not
    /// know is its own name: "Notes" is `notes.exe`, and the window shows "Notes". Finder is
    /// `explorer.exe`, which is neither work nor a detour. Empty: no app.
    /// Every terminal (Terminal, iTerm, kitty...) is `system-terminal.exe`, so that the profile for
    /// code allows it.
    pub app: String,
    /// pop_OUT itself is in front.
    pub is_self: bool,
    /// The screen is locked, or the screen saver is on. The clock stops at once.
    pub locked: bool,
    /// Seconds since the last key or mouse movement. 0 where it is not known.
    pub idle_seconds: u64,
}

/// Something macOS tells pop_OUT.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Event {
    /// The computer is about to sleep (ms since 1970).
    Sleep(u64),
    /// It woke up (ms since 1970).
    Wake(u64),
    /// Somebody is back at the computer, after `watch_return(true)`; also when it is unlocked.
    Returned,
    /// The session or the computer is ending. The one who hears it may take up to 1.5 seconds to
    /// save.
    SessionEnding,
    /// A screen was added, removed, moved or changed size.
    ScreensChanged,
    /// The shortcut at this place of the list given to `set_shortcuts`.
    Shortcut(usize),
    /// `abilities()` gives another answer now (the user allowed notifications, say).
    AbilitiesChanged,
}

/// Control+Option (and Shift) and a letter.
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
    /// The name of the pet, and what it says.
    pub title: String,
    pub text: String,
    /// At most three: what to answer when it is pressed, and what it says. Left out if
    /// [`Abilities::notice_buttons`] is false.
    pub buttons: Vec<(String, String)>,
    pub silent: bool,
    /// It goes away after this long, also from the Notification Centre: a nudge can name an app.
    pub seconds: u64,
}

/// What a click on the notification itself, outside its buttons, answers.
pub const NOTICE_OPEN: &str = "open";

/// How it went when bringing the work app to the front.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WentBack {
    Done,
    /// It is the one already in front.
    Same,
    /// It was closed, or there was none yet.
    Gone,
    /// macOS did not allow it.
    Refused,
}
