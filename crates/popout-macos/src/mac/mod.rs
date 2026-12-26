//! The part that needs a Mac.
//!
//! macOS talks to an app on its main thread, and most of AppKit only works there. What it says is
//! passed on from another thread, one thing after another ([`tell`]): the one who hears it may take
//! its time (saving before the Mac turns off), and the main thread is the one that draws the window.
mod apps;
mod keys;
mod listen;
mod notices;
mod page;
mod pet;
mod quit;

pub use apps::{go_back, open_apps, open_folder, open_page, put_away, remember_work};
pub use keys::set_shortcuts;
pub use listen::{watch_front, watch_return, watch_system};
pub use notices::{remove_notice, show_notice};
pub use page::page_beside;
pub use pet::{float_pet, is_busy, let_pet_go, screen_in_front};
pub use quit::watch_quit;

use crate::words::MenuWords;
use crate::{rules, signin, words, Abilities, Event, Front};
use block2::RcBlock;
use objc2::rc::autoreleasepool;
use objc2::MainThreadMarker;
use objc2_foundation::{
    NSActivityOptions, NSLocale, NSOperationQueue, NSProcessInfo, NSString, NSTimer,
};
use std::cell::Cell;
use std::path::PathBuf;
use std::sync::mpsc::{channel, Sender};
use std::sync::{Mutex, MutexGuard, OnceLock, PoisonError};
use std::thread;
use std::time::Duration;

/// What can be done here, now. Called often (each time the window is closed, say): the answer is
/// remembered, and [`Event::AbilitiesChanged`] tells when it changes. It never waits: until macOS
/// says that notifications are allowed, the answer is that they are not.
pub fn abilities() -> Abilities {
    let notices = notices::are_allowed();
    Abilities {
        sees_apps: true,
        idle: true,
        floating_pet: rules::pet_floats(pet::is_presenting(), notices),
        tray: true,
        autostart: can_start_at_sign_in(),
        put_away: true,
        close_apps: true,
        go_back: true,
        hotkeys: true,
        notices,
        notice_buttons: true,
    }
}

/// Tells that [`abilities`] changed, if it did since the last time this was asked.
fn check_abilities() {
    static LAST: Mutex<Option<Abilities>> = Mutex::new(None);
    let now = abilities();
    let before = lock(&LAST).replace(now);
    if before.is_some_and(|before| before != now) {
        tell_event(Event::AbilitiesChanged);
    }
}

fn can_start_at_sign_in() -> bool {
    static CAN: OnceLock<bool> = OnceLock::new();
    *CAN.get_or_init(|| {
        let program = std::env::current_exe();
        sign_in_file().is_some() && program.is_ok_and(|p| signin::will_still_be_there(&p))
    })
}

fn sign_in_file() -> Option<PathBuf> {
    std::env::home_dir().map(|home| signin::file_in(&home))
}

/// Whether pop_OUT starts at sign-in. If the user switched it off in System Settings, macOS has no
/// reliable way to say so and this is still true (see signin.rs).
pub fn autostart() -> bool {
    sign_in_file().is_some_and(|file| file.exists())
}

/// Turns it on (starting `command`, a program and its arguments) or off. Returns how it is now.
pub fn set_autostart(command: Option<&[String]>) -> bool {
    if let Some(file) = sign_in_file() {
        // The answer is how it is afterwards, so a failure is seen.
        let _ = match command {
            Some(command) if can_start_at_sign_in() => signin::turn_on(&file, command),
            Some(_) => Ok(()),
            None => signin::turn_off(&file),
        };
    }
    autostart()
}

/// The words for the menu at the top, in the language `chosen` in pop_OUT, or else in the first of
/// the user's own that it speaks.
pub fn menu_words(chosen: Option<&str>) -> &'static MenuWords {
    autoreleasepool(|_| {
        let of_the_mac = NSLocale::preferredLanguages();
        let of_the_mac = of_the_mac.iter().map(|language| language.to_string());
        words::first_known(chosen.map(str::to_string).into_iter().chain(of_the_mac))
    })
}

/// Asks macOS not to slow this app down while none of its windows can be seen ("App Nap"): the clock
/// of the session runs in the window the user closed. It costs nothing by itself, and the Mac still
/// goes to sleep when it should. Until the app quits.
pub fn keep_the_clock_on_time() {
    let activity = NSProcessInfo::processInfo().beginActivityWithOptions_reason(
        NSActivityOptions::UserInitiatedAllowingIdleSystemSleep,
        &NSString::from_str("The clock of a focus session"),
    );
    // It ends when it is let go.
    std::mem::forget(activity);
}

// ---------- passing on what macOS says ----------

type Job = Box<dyn FnOnce() + Send>;

static ON_FRONT: OnceLock<Box<dyn Fn(Front) + Send + Sync>> = OnceLock::new();
static ON_EVENT: OnceLock<Box<dyn Fn(Event) + Send + Sync>> = OnceLock::new();

/// Runs `job` on the thread that passes things on, after the ones before it.
fn tell(job: impl FnOnce() + Send + 'static) {
    static LINE: OnceLock<Sender<Job>> = OnceLock::new();
    let line = LINE.get_or_init(|| {
        let (line, jobs) = channel::<Job>();
        let run = move || jobs.into_iter().for_each(|job| autoreleasepool(|_| job()));
        // Without the thread the line is broken and nothing is told. There is no way to go on then.
        let _ = thread::Builder::new()
            .name("macos-events".into())
            .spawn(run);
        line
    });
    let _ = line.send(Box::new(job));
}

fn tell_event(event: Event) {
    tell(move || {
        if let Some(on_event) = ON_EVENT.get() {
            on_event(event);
        }
    });
}

/// The app, whether it is pop_OUT, and the lock. Time away changes always and is not news.
static TOLD: Mutex<rules::Told<(String, bool, bool)>> = Mutex::new(rules::Told::new());

fn what_counts(front: &Front) -> (String, bool, bool) {
    (front.app.clone(), front.is_self, front.locked)
}

/// What is in front now, for the main window.
pub fn front() -> Front {
    let front = apps::front();
    lock(&TOLD).answered(&what_counts(&front));
    front
}

fn tell_front(front: Front) {
    tell(move || {
        let is_news = lock(&TOLD).is_news(what_counts(&front));
        if is_news {
            if let Some(on_change) = ON_FRONT.get() {
                on_change(front);
            }
        }
    });
}

// ---------- the main thread ----------

/// Now if this is the main thread, or as soon as it is free.
fn on_main(work: impl FnOnce() + Send + 'static) {
    if MainThreadMarker::new().is_some() {
        work();
    } else {
        soon(work);
    }
}

/// On the main thread, once it is done with what it is doing.
fn soon(work: impl FnOnce() + Send + 'static) {
    let work = Cell::new(Some(work));
    let block = RcBlock::new(move || {
        if let Some(work) = work.take() {
            work();
        }
    });
    // SAFETY: the block can go to another thread, because all it has is `work`.
    unsafe { NSOperationQueue::mainQueue().addOperationWithBlock(&block) };
}

/// Once, on the main thread, after this long.
fn after(seconds: f64, work: impl FnOnce() + Send + 'static) {
    on_main(move || {
        let work = Cell::new(Some(work));
        let block = RcBlock::new(move |_| {
            if let Some(work) = work.take() {
                work();
            }
        });
        // SAFETY: a timer made on the main thread runs on it, so the block does not move.
        unsafe { NSTimer::scheduledTimerWithTimeInterval_repeats_block(seconds, false, &block) };
    });
}

/// The answer of `work` from the main thread. None if it was busy for more than two seconds.
fn ask_main<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> Option<T> {
    if MainThreadMarker::new().is_some() {
        return Some(work());
    }
    let (answer, wait) = channel();
    soon(move || {
        let _ = answer.send(work());
    });
    wait.recv_timeout(Duration::from_secs(2)).ok()
}

/// What is inside is always whole, also if somebody panicked with it in their hands.
fn lock<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}
