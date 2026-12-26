//! The apps: which one is in front, which are open, hiding one, going back to the work.
use super::{after, ask_main, listen, lock};
use crate::{names, rules, Front, WentBack};
use objc2::rc::{autoreleasepool, Retained};
use objc2::runtime::AnyObject;
use objc2::MainThreadMarker;
use objc2_app_kit::{
    NSApplication, NSApplicationActivationOptions, NSApplicationActivationPolicy,
    NSRunningApplication, NSWorkspace, NSWorkspaceOpenConfiguration,
};
use objc2_core_graphics::{
    CGEventSource, CGEventSourceStateID, CGEventType, CGSessionCopyCurrentDictionary,
};
use objc2_foundation::{ns_string, NSDictionary, NSNumber, NSString, NSURL};
use std::path::Path;
use std::sync::Mutex;

/// What is in front now.
pub(super) fn front() -> Front {
    autoreleasepool(|_| seen(app_in_front().as_deref()))
}

/// `app` is the one in front.
pub(super) fn seen(app: Option<&NSRunningApplication>) -> Front {
    Front {
        app: app.map(name_of).unwrap_or_default(),
        is_self: app.is_some_and(is_us),
        locked: listen::is_locked(),
        idle_seconds: rules::whole_seconds(seconds_untouched()),
    }
}

fn app_in_front() -> Option<Retained<NSRunningApplication>> {
    NSWorkspace::sharedWorkspace().frontmostApplication()
}

fn is_us(app: &NSRunningApplication) -> bool {
    u32::try_from(app.processIdentifier()) == Ok(std::process::id())
}

fn name_of(app: &NSRunningApplication) -> String {
    let id = app.bundleIdentifier().map(|id| id.to_string());
    let last_part = |url: Retained<NSURL>| Some(url.lastPathComponent()?.to_string());
    let names = [
        app.localizedName().map(|name| name.to_string()),
        app.bundleURL().and_then(last_part),
        app.executableURL().and_then(last_part),
    ];
    names::rule_name(id.as_deref(), &names)
}

/// Since the last key, click or movement, in this session.
pub(super) fn seconds_untouched() -> f64 {
    /// kCGAnyInputEventType, which the crate does not have.
    const ANYTHING: CGEventType = CGEventType(u32::MAX);
    CGEventSource::seconds_since_last_event_type(
        CGEventSourceStateID::CombinedSessionState,
        ANYTHING,
    )
}

/// What macOS has written down about this session. If it says nothing, the screen is not locked.
pub(super) fn mac_says_locked() -> bool {
    let Some(session) = CGSessionCopyCurrentDictionary() else {
        return false;
    };
    let session: *const _ = &*session;
    // SAFETY: a CFDictionary is an NSDictionary (Apple calls it toll-free bridging), and the keys
    // of this one are text.
    let session = unsafe { &*session.cast::<NSDictionary<NSString, AnyObject>>() };
    let locked = session.objectForKey(ns_string!("CGSSessionScreenIsLocked"));
    locked
        .and_then(|locked| locked.downcast::<NSNumber>().ok())
        .is_some_and(|locked| locked.boolValue())
}

/// The apps that are open and have an icon in the Dock, each once, as in [`Front::app`], without
/// pop_OUT or Finder.
pub fn open_apps() -> Vec<String> {
    autoreleasepool(|_| {
        let running = NSWorkspace::sharedWorkspace().runningApplications();
        let in_the_dock = running.iter().filter(|app| {
            app.activationPolicy() == NSApplicationActivationPolicy::Regular && !is_us(app)
        });
        names::to_choose_from(in_the_dock.map(|app| name_of(&app)).collect())
    })
}

// ---------- the work ----------

static WORK: Mutex<Option<Retained<NSRunningApplication>>> = Mutex::new(None);

/// The app in front is the work: remember it for [`go_back`]. Only in memory.
pub fn remember_work() {
    let app = autoreleasepool(|_| app_in_front().filter(|app| !is_us(app)));
    if app.is_some() {
        *lock(&WORK) = app;
    }
}

fn work() -> Option<Retained<NSRunningApplication>> {
    lock(&WORK).clone().filter(|app| !app.isTerminated())
}

/// Brings the remembered app to the front.
pub fn go_back() -> WentBack {
    let Some(work) = work() else {
        return WentBack::Gone;
    };
    if work.isActive() {
        return WentBack::Same;
    }
    match ask_main(move || bring_forward(&work)) {
        Some(true) => WentBack::Done,
        _ => WentBack::Refused,
    }
}

/// On the main thread. True if macOS took the request.
fn bring_forward(app: &Retained<NSRunningApplication>) -> bool {
    if app.isHidden() {
        app.unhide();
    }
    // The app in front has to give its place away: that is us, if the user pressed the button in our
    // window.
    if let Some(main) = MainThreadMarker::new() {
        NSApplication::sharedApplication(main).yieldActivationToApplication(app);
    }
    let asked = app.activateWithOptions(NSApplicationActivationOptions::empty());
    // macOS can still say no to an app that is not in front, which is what we are when the pet or a
    // notification is pressed. Opening it, as the Dock does, always works, but it is not the first
    // choice: some apps open a new window for it.
    let app = app.clone();
    let can_open = app.bundleURL().is_some();
    after(0.3, move || {
        if !app.isActive() && !app.isTerminated() {
            open_as_the_dock_does(&app);
        }
    });
    asked || can_open
}

fn open_as_the_dock_does(app: &NSRunningApplication) {
    if let Some(place) = app.bundleURL() {
        let how = NSWorkspaceOpenConfiguration::configuration();
        how.setActivates(true);
        how.setAddsToRecentItems(false);
        NSWorkspace::sharedWorkspace()
            .openApplicationAtURL_configuration_completionHandler(&place, &how, None);
    }
}

/// Hides the app in front, or asks it to quit, but only if it still is `app` (as in [`Front::app`]),
/// and never pop_OUT or a part of macOS. True if it was asked to go, which is all that is known by
/// then; the remembered work app comes to the front, as on Windows.
pub fn put_away(app: &str, close: bool) -> bool {
    let expected = app.to_lowercase();
    if names::is_system(&expected) {
        return false;
    }
    let done = ask_main(move || {
        let Some(app) = app_in_front().filter(|app| !is_us(app) && name_of(app) == expected) else {
            return false;
        };
        // Never by force: it can ask the user to save first. A no to this one is believed: nobody has
        // seen an app say it and quit, and the pet would say that it closed one that is still open.
        let done = if close { app.terminate() } else { hide(&app) };
        if let Some(work) = work().filter(|work| done && **work != *app) {
            bring_forward(&work);
        }
        done
    });
    done.unwrap_or(false)
}

/// On the main thread. True if it was asked and it can (see [`rules::goes_away`]).
fn hide(app: &Retained<NSRunningApplication>) -> bool {
    let answered = app.hide();
    let in_the_dock = app.activationPolicy() == NSApplicationActivationPolicy::Regular;
    let goes = rules::goes_away(answered, app.isTerminated(), in_the_dock);
    if goes {
        // An app that is still opening can miss it, or come out after it. macOS only says so once
        // this thread is free, so look again then. The pet has spoken by then: if the app stays after
        // this, nobody is told.
        let app = app.clone();
        after(0.5, move || {
            if !app.isHidden() && !app.isTerminated() {
                app.hide();
            }
        });
    }
    goes
}

/// Opens a folder in Finder.
pub fn open_folder(dir: &Path) -> Result<(), String> {
    autoreleasepool(|_| {
        let path = NSString::from_str(&dir.to_string_lossy());
        let folder = NSURL::fileURLWithPath_isDirectory(&path, true);
        if NSWorkspace::sharedWorkspace().openURL(&folder) {
            Ok(())
        } else {
            Err(format!("Finder could not open {}", dir.display()))
        }
    })
}

/// Opens a web page in the browser the person uses.
pub fn open_page(address: &str) -> Result<(), String> {
    autoreleasepool(|_| {
        let page = NSURL::URLWithString(&NSString::from_str(address))
            .ok_or_else(|| format!("{address} is not an address"))?;
        if NSWorkspace::sharedWorkspace().openURL(&page) {
            Ok(())
        } else {
            Err(format!("macOS could not open {address}"))
        }
    })
}

/// Only on a Mac.
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn macos_answers_without_any_permission() {
        let front = front();
        assert!(front.app.is_empty() || front.app.ends_with(".exe"));
        assert!(!front.is_self, "a test has no window");
        assert!(seconds_untouched() >= 0.0);
        mac_says_locked();
        assert!(open_apps().iter().all(|app| !names::is_system(app)));
    }

    #[test]
    fn nothing_is_put_away_unless_it_is_the_one_in_front() {
        assert!(!put_away("explorer.exe", true));
        assert!(!put_away("", true));
        assert_eq!(go_back(), WentBack::Gone, "no work yet");
    }
}
