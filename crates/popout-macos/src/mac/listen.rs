//! Everything macOS announces by itself.
use super::{apps, lock, notices, pet, quit, tell_event, tell_front, ON_EVENT, ON_FRONT};
use super::{check_abilities, on_main, soon};
use crate::rules::{self, LockSignal};
use crate::{names, Event, Front};
use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::{define_class, msg_send, sel, AllocAnyThread, DefinedClass, MainThreadMarker};
use objc2_app_kit::{
    NSApplication, NSApplicationDidBecomeActiveNotification,
    NSApplicationDidChangeScreenParametersNotification, NSEvent, NSEventMask, NSRunningApplication,
    NSWorkspace, NSWorkspaceActiveSpaceDidChangeNotification, NSWorkspaceApplicationKey,
    NSWorkspaceDidActivateApplicationNotification, NSWorkspaceDidWakeNotification,
    NSWorkspaceSessionDidBecomeActiveNotification, NSWorkspaceSessionDidResignActiveNotification,
    NSWorkspaceWillPowerOffNotification, NSWorkspaceWillSleepNotification,
};
use objc2_foundation::{
    ns_string, NSDistributedNotificationCenter, NSKeyValueObservingOptions, NSNotification,
    NSNotificationCenter, NSNotificationName, NSNotificationSuspensionBehavior, NSObject,
    NSObjectNSKeyValueObserverRegistration, NSTimer,
};
use std::cell::RefCell;
use std::ffi::c_void;
use std::ptr::null_mut;
use std::sync::Mutex;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

static LOCK: Mutex<rules::Lock> = Mutex::new(rules::Lock::new());

pub(super) fn is_locked() -> bool {
    lock(&LOCK).is_locked()
}

/// Tells every change of what is in front: another app, the screen locked or unlocked. Called once,
/// when the app starts; it returns at once.
pub fn watch_front(on_change: impl Fn(Front) + Send + Sync + 'static) {
    if ON_FRONT.set(Box::new(on_change)).is_err() {
        return;
    }
    on_main(|| {
        let workspace = NSWorkspace::sharedWorkspace().notificationCenter();
        // SAFETY: names AppKit gives; they never change.
        unsafe {
            let front = NSWorkspaceDidActivateApplicationNotification;
            listen(&workspace, front, Signal::AppInFront);
            let away = NSWorkspaceSessionDidResignActiveNotification;
            listen(&workspace, away, Signal::Lock(LockSignal::Away));
            let here = NSWorkspaceSessionDidBecomeActiveNotification;
            listen(&workspace, here, Signal::Lock(LockSignal::Here));
        }
        // Apple does not document these four, but many apps have relied on them for years, and there
        // is no other way without a permission. If one gets lost, see `check_lock`.
        for (name, signal) in [
            (ns_string!("com.apple.screenIsLocked"), LockSignal::Locked),
            (
                ns_string!("com.apple.screenIsUnlocked"),
                LockSignal::Unlocked,
            ),
            (
                ns_string!("com.apple.screensaver.didstart"),
                LockSignal::SaverOn,
            ),
            (
                ns_string!("com.apple.screensaver.didstop"),
                LockSignal::SaverOff,
            ),
        ] {
            listen_to_the_mac(name, Signal::Lock(signal));
        }
    });
}

/// Tells the rest of the events. Called once, when the app starts; it returns at once.
pub fn watch_system(on_event: impl Fn(Event) + Send + Sync + 'static) {
    if ON_EVENT.set(Box::new(on_event)).is_err() {
        return;
    }
    on_main(|| {
        let Some(main) = MainThreadMarker::new() else {
            return;
        };
        let workspace = NSWorkspace::sharedWorkspace().notificationCenter();
        let own = NSNotificationCenter::defaultCenter();
        // SAFETY: names AppKit gives; they never change.
        unsafe {
            listen(&workspace, NSWorkspaceWillSleepNotification, Signal::Sleep);
            listen(&workspace, NSWorkspaceDidWakeNotification, Signal::Wake);
            let ending = NSWorkspaceWillPowerOffNotification;
            listen(&workspace, ending, Signal::Ending);
            let space = NSWorkspaceActiveSpaceDidChangeNotification;
            listen(&workspace, space, Signal::FullScreen);
            let screens = NSApplicationDidChangeScreenParametersNotification;
            listen(&own, screens, Signal::Screens);
            listen(&own, NSApplicationDidBecomeActiveNotification, Signal::Ours);
        }
        // AppKit tells this one in another way: when a value of the app changes. It is what the app
        // in front has done with the menu bar and the Dock.
        let listener = Listener::new(Signal::FullScreen);
        // SAFETY: the listener has the method for it, and is never let go.
        unsafe {
            NSApplication::sharedApplication(main).addObserver_forKeyPath_options_context(
                &listener,
                ns_string!("currentSystemPresentationOptions"),
                NSKeyValueObservingOptions::empty(),
                null_mut(),
            );
        }
        std::mem::forget(listener);
        notices::start();
        pet::look_at_the_screen();
        check_abilities();
    });
}

#[derive(Clone, Copy)]
pub(super) enum Signal {
    AppInFront,
    Lock(LockSignal),
    Sleep,
    Wake,
    Ending,
    /// An app may have gone into or out of full screen.
    FullScreen,
    Screens,
    /// pop_OUT came to the front.
    Ours,
    /// The pet's window changed size: a bubble opened or closed.
    PetResized,
}

define_class!(
    // SAFETY: NSObject asks nothing of those who inherit from it, and there is no Drop here.
    #[unsafe(super(NSObject))]
    #[name = "PopOutListener"]
    #[ivars = Signal]
    pub(super) struct Listener;

    impl Listener {
        #[unsafe(method(heard:))]
        fn heard(&self, note: &NSNotification) {
            hear(*self.ivars(), Some(note));
        }

        #[unsafe(method(observeValueForKeyPath:ofObject:change:context:))]
        fn value_changed(
            &self,
            _key: *mut AnyObject,
            _object: *mut AnyObject,
            _change: *mut AnyObject,
            _context: *mut c_void,
        ) {
            hear(*self.ivars(), None);
        }
    }
);

impl Listener {
    fn new(signal: Signal) -> Retained<Self> {
        let this = Self::alloc().set_ivars(signal);
        // SAFETY: `init` of NSObject.
        unsafe { msg_send![super(this), init] }
    }
}

/// Until the app quits: the listener is never let go.
fn listen(center: &NSNotificationCenter, name: &NSNotificationName, signal: Signal) {
    std::mem::forget(listen_to(center, name, None, signal));
}

/// Until the listener is let go: macOS forgets by itself one that is not there any more.
pub(super) fn listen_to(
    center: &NSNotificationCenter,
    name: &NSNotificationName,
    of: Option<&AnyObject>,
    signal: Signal,
) -> Retained<Listener> {
    let listener = Listener::new(signal);
    // SAFETY: the listener has this method, and it takes a notification.
    unsafe { center.addObserver_selector_name_object(&listener, sel!(heard:), Some(name), of) };
    listener
}

/// What one program tells all the others. Normally macOS keeps these for an app that is not in
/// front until it is, and pop_OUT hardly ever is: it has to ask for them at once.
fn listen_to_the_mac(name: &NSNotificationName, signal: Signal) {
    let listener = Listener::new(signal);
    // SAFETY: the listener has this method, and it takes a notification.
    unsafe {
        NSDistributedNotificationCenter::defaultCenter()
            .addObserver_selector_name_object_suspensionBehavior(
                &listener,
                sel!(heard:),
                Some(name),
                None,
                NSNotificationSuspensionBehavior::DeliverImmediately,
            );
    }
    std::mem::forget(listener);
}

/// On the main thread: that is where macOS announces all of these.
fn hear(signal: Signal, note: Option<&NSNotification>) {
    match signal {
        Signal::AppInFront => {
            let front = match note.and_then(app_in) {
                Some(app) => apps::seen(Some(&app)),
                None => apps::front(),
            };
            check_lock(&front.app);
            tell_front(Front {
                locked: is_locked(),
                ..front
            });
            pet::look_at_the_screen();
        }
        Signal::Lock(signal) => {
            let was_locked = is_locked();
            lock(&LOCK).hear(signal);
            lock_changed(was_locked);
        }
        Signal::Sleep => tell_event(Event::Sleep(now())),
        Signal::Wake => tell_event(Event::Wake(now())),
        Signal::Ending => {
            quit::session_is_ending();
            tell_event(Event::SessionEnding);
        }
        Signal::FullScreen => pet::look_at_the_screen(),
        Signal::Screens => {
            tell_event(Event::ScreensChanged);
            pet::look_at_the_screen();
        }
        // The user may be back from allowing notifications in System Settings.
        Signal::Ours => notices::ask_if_allowed(),
        Signal::PetResized => pet::refresh_soon(),
    }
}

fn app_in(note: &NSNotification) -> Option<Retained<NSRunningApplication>> {
    // SAFETY: a name AppKit gives; it never changes.
    let key: &AnyObject = unsafe { NSWorkspaceApplicationKey };
    let app = note.userInfo()?.objectForKey(key)?;
    app.downcast().ok()
}

/// `app` came to the front with the screen supposedly locked: see [`rules::Lock`]. Not if it is a
/// part of macOS, because the window that asks for the password is one, and it comes to the front
/// just as the screen is being locked.
fn check_lock(app: &str) {
    let doubt = lock(&LOCK).is_worth_checking() && !names::is_system(app);
    if doubt && !apps::mac_says_locked() {
        lock(&LOCK).hear(LockSignal::Unlocked);
        lock_changed(true);
    }
}

fn lock_changed(was_locked: bool) {
    let locked = is_locked();
    if locked == was_locked {
        return;
    }
    tell_front(apps::front());
    if !locked {
        tell_event(Event::Returned);
    }
}

fn now() -> u64 {
    let since = SystemTime::now().duration_since(UNIX_EPOCH);
    since.map_or(0, |since| since.as_millis() as u64)
}

// ---------- somebody is back ----------

/// While they are away. Only on the main thread.
struct Wait {
    since: Instant,
    /// What AppKit gave for each thing we listen to; it wants them back to stop.
    mouse: Vec<Retained<AnyObject>>,
    keyboard: Retained<NSTimer>,
}

thread_local! {
    static WAIT: RefCell<Option<Wait>> = const { RefCell::new(None) };
}

/// How often to ask if somebody used the keyboard.
const KEYBOARD_EVERY: f64 = 30.0;

/// Tell [`Event::Returned`] once, the next time somebody touches the computer. Only asked for while
/// they are away; `false` stops it.
///
/// The mouse is heard at once. Hearing the keyboard needs the permission to read everything the user
/// types, which pop_OUT never asks for, and macOS has nothing else that tells: so while somebody is
/// away in a session, and only then, it asks every half a minute how long ago the last key was.
pub fn watch_return(on: bool) {
    on_main(move || {
        stop_waiting();
        if on {
            WAIT.with_borrow_mut(|wait| *wait = Some(begin_to_wait()));
        }
    });
}

fn begin_to_wait() -> Wait {
    let touched = NSEventMask::MouseMoved
        | NSEventMask::LeftMouseDown
        | NSEventMask::RightMouseDown
        | NSEventMask::OtherMouseDown
        | NSEventMask::ScrollWheel;
    let elsewhere = RcBlock::new(|_| came_back());
    let on_our_windows = RcBlock::new(|event: std::ptr::NonNull<NSEvent>| {
        came_back();
        event.as_ptr()
    });
    let mouse = [
        NSEvent::addGlobalMonitorForEventsMatchingMask_handler(touched, &elsewhere),
        // SAFETY: it gives back the event it got, so the window hears it too.
        unsafe { NSEvent::addLocalMonitorForEventsMatchingMask_handler(touched, &on_our_windows) },
    ];
    let ask = RcBlock::new(|_| {
        let since = WAIT.with_borrow(|wait| wait.as_ref().map(|wait| wait.since));
        let waited = since.map(|since| since.elapsed().as_secs_f64());
        if waited.is_some_and(|waited| rules::is_back(apps::seconds_untouched(), waited)) {
            came_back();
        }
    });
    // SAFETY: a timer made on the main thread runs on it, so the block does not move.
    let keyboard = unsafe {
        NSTimer::scheduledTimerWithTimeInterval_repeats_block(KEYBOARD_EVERY, true, &ask)
    };
    // macOS can do it together with something else, without waking up for it.
    keyboard.setTolerance(KEYBOARD_EVERY / 3.0);
    Wait {
        since: Instant::now(),
        mouse: mouse.into_iter().flatten().collect(),
        keyboard,
    }
}

/// Moving the mouse calls this many times before it stops: only the first one counts.
fn came_back() {
    let wait = WAIT.with_borrow_mut(Option::take);
    if let Some(wait) = wait {
        tell_event(Event::Returned);
        // Not now: AppKit is in the middle of calling the very thing this takes away.
        WAIT_ENDED.with_borrow_mut(|ended| ended.push(wait));
        soon(|| {
            WAIT_ENDED
                .with_borrow_mut(std::mem::take)
                .into_iter()
                .for_each(stop)
        });
    }
}

thread_local! {
    static WAIT_ENDED: RefCell<Vec<Wait>> = const { RefCell::new(Vec::new()) };
}

fn stop_waiting() {
    if let Some(wait) = WAIT.with_borrow_mut(Option::take) {
        stop(wait);
    }
}

fn stop(wait: Wait) {
    wait.keyboard.invalidate();
    for monitor in &wait.mouse {
        // SAFETY: it is what AppKit gave, and it is given back once.
        unsafe { NSEvent::removeMonitor(monitor) };
    }
}

/// Only on a Mac.
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_macos_announces_reaches_the_one_who_listens() {
        let center = NSNotificationCenter::new();
        let name = ns_string!("the screen was locked, says a test");
        listen(&center, name, Signal::Lock(LockSignal::SaverOn));
        assert!(!is_locked());
        // SAFETY: a name, and nothing with it.
        unsafe { center.postNotificationName_object(name, None) };
        assert!(is_locked());
        lock(&LOCK).hear(LockSignal::SaverOff);
    }
}
