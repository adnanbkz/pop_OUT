//! The pet's little window, and whether this is a good moment for it.
use super::{after, ask_main, check_abilities, listen, on_main, soon};
use crate::rules::{self, Screen};
use objc2::ffi::object_setClass;
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, NSObjectProtocol};
use objc2::{define_class, msg_send, sel, ClassType, MainThreadMarker};
use objc2_app_kit::{
    NSApplication, NSApplicationPresentationOptions, NSPanel, NSResponder, NSScreen, NSWindow,
    NSWindowCollectionBehavior, NSWindowDidResizeNotification, NSWindowStyleMask,
};
use objc2_foundation::{
    ns_string, NSDictionary, NSNotificationCenter, NSNumber, NSObject, NSRect, NSString,
};
use std::cell::{Cell, RefCell};
use std::ffi::c_void;
use std::ptr::{self, null_mut};
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, Ordering};

define_class!(
    /// macOS lets a window over another app's full screen only if it is a panel that does not bring
    /// its own app to the front. A click on the pet does not take the keyboard from the user's work
    /// either.
    // SAFETY: a panel with nothing of its own inside, and there is no Drop here.
    #[unsafe(super(NSPanel, NSWindow, NSResponder, NSObject))]
    #[name = "PopOutPet"]
    struct PetPanel;

    impl PetPanel {
        #[unsafe(method(canBecomeKeyWindow))]
        fn can_have_the_keyboard(&self) -> bool {
            false
        }

        #[unsafe(method(canBecomeMainWindow))]
        fn can_be_the_main_one(&self) -> bool {
            false
        }

        /// How Tauri shows a window. By itself it does not put the windows of an app that is not in
        /// front above the others.
        #[unsafe(method(makeKeyAndOrderFront:))]
        fn show(&self, _sender: *mut AnyObject) {
            self.orderFrontRegardless();
            refresh_soon();
        }
    }
);

struct Pet {
    window: Retained<NSWindow>,
    /// What it was before it was made a panel, if it was.
    was: Option<*const AnyClass>,
    /// A bubble is open, or the pet is on its way to open one.
    is_speaking: Rc<dyn Fn() -> bool>,
    /// Told when the window changes size, for as long as the pet has this one.
    _resized: Retained<listen::Listener>,
}

thread_local! {
    /// Only on the main thread.
    static PET: RefCell<Option<Pet>> = const { RefCell::new(None) };
    /// Where the window that went was, for the next one.
    static LAST_PLACE: Cell<Option<NSRect>> = const { Cell::new(None) };
}

/// Makes the window of the pet one that floats: over the other apps, in every space and over full
/// screen, except over a presentation. There it is only seen while it `is_speaking`. After
/// `let_pet_go` it takes the exact place of the one that went. On the main thread; anywhere else it
/// does nothing.
///
/// # Safety
///
/// `window` is the NSWindow of the pet, made by Tauri, or null.
pub unsafe fn float_pet(window: *mut c_void, is_speaking: impl Fn() -> bool + 'static) {
    if MainThreadMarker::new().is_none() {
        return;
    }
    // SAFETY: the caller says that it is a window.
    let Some(window) = (unsafe { Retained::retain(window.cast::<NSWindow>()) }) else {
        return;
    };
    if let Some(place) = LAST_PLACE.take() {
        window.setFrame_display(place, false);
    }
    let was = become_a_panel(&window);
    if was.is_some() {
        window.setStyleMask(window.styleMask() | NSWindowStyleMask::NonactivatingPanel);
        // AppKit only tells the part of macOS that draws the windows about the line above when the
        // window is made. This tells it now. It is not in Apple's documentation, so if it is not
        // there one day, a click on the pet will bring pop_OUT to the front, and nothing else.
        if window.respondsToSelector(sel!(_setPreventsActivation:)) {
            // SAFETY: it takes a BOOL and gives nothing, and it was just seen to exist.
            let _: () = unsafe { msg_send![&window, _setPreventsActivation: true] };
        }
    }
    window.setCollectionBehavior(
        NSWindowCollectionBehavior::CanJoinAllSpaces
            | NSWindowCollectionBehavior::CanJoinAllApplications
            | NSWindowCollectionBehavior::FullScreenAuxiliary
            | NSWindowCollectionBehavior::Stationary
            | NSWindowCollectionBehavior::IgnoresCycle,
    );
    // Hiding pop_OUT (Cmd+H) or going to another app does not take the pet away. Its own switch does.
    window.setHidesOnDeactivate(false);
    window.setCanHide(false);
    window.setExcludedFromWindowsMenu(true);
    let resized = listen::listen_to(
        &NSNotificationCenter::defaultCenter(),
        // SAFETY: a name AppKit gives; it never changes.
        unsafe { NSWindowDidResizeNotification },
        Some(&window),
        listen::Signal::PetResized,
    );
    let is_speaking = Rc::new(is_speaking);
    PET.set(Some(Pet {
        window,
        was,
        is_speaking,
        _resized: resized,
    }));
    refresh_soon();
}

/// Before the window of the pet is closed to open another one (see `page_beside`): it stops being ours,
/// and is again what Tauri made. On the main thread; anywhere else it does nothing.
///
/// It has to be. WebKit watches the window its page is in, and macOS writes that down by the class the
/// window had then. When the page goes it stops watching, and for a window of another class macOS says
/// that nobody was: that closes the app.
pub fn let_pet_go() {
    let Some(pet) = PET.take() else {
        return;
    };
    LAST_PLACE.set(Some(pet.window.frame()));
    let object: &AnyObject = &pet.window;
    // If something began to watch it later, its class is one that macOS made out of ours: then it stays.
    let is_ours = ptr::eq(object.class(), PetPanel::class());
    if let Some(was) = pet.was.filter(|_| is_ours) {
        // SAFETY: it is the class the object had when `become_a_panel` changed it, and a panel has
        // written nothing in the object that this one would not understand (see there).
        unsafe { object_setClass(Retained::as_ptr(&pet.window).cast_mut().cast(), was) };
    }
}

/// Tauri can only make plain windows, so the pet's becomes a panel once it is made. What it was, or
/// None if there is no room in it for one: then it stays a window, which floats but not over full
/// screen.
fn become_a_panel(window: &Retained<NSWindow>) -> Option<*const AnyClass> {
    let panel = PetPanel::class();
    let object: &AnyObject = window;
    if panel.instance_size() > object.class().instance_size() {
        return None;
    }
    // SAFETY: a panel is a window with other manners and keeps nothing of its own in the object, so
    // everything AppKit wrote in it still means the same, and it was just seen to fit. What Tao
    // keeps after it (one yes or no that only its own class reads) needs no cleaning up.
    Some(unsafe { object_setClass(Retained::as_ptr(window).cast_mut().cast(), panel) })
}

/// Not in the middle of what the app is doing: it may be holding what `is_speaking` looks at.
pub(super) fn refresh_soon() {
    soon(refresh);
}

fn refresh() {
    let pet = PET.with_borrow(|pet| {
        let pet = pet.as_ref()?;
        Some((pet.window.clone(), pet.is_speaking.clone()))
    });
    if let Some((window, is_speaking)) = pet {
        // Invisible and not hidden: whether it is shown is for the app to decide and to remember.
        let aside = rules::pet_steps_aside(is_presenting(), is_speaking());
        let opacity: f64 = if aside { 0.0 } else { 1.0 };
        // SAFETY: it takes a CGFloat, which is this on every Mac, and gives nothing. (The crate only
        // has it with one more crate of the family, for that name alone.)
        let _: () = unsafe { msg_send![&window, setAlphaValue: opacity] };
        window.setIgnoresMouseEvents(aside);
    }
}

// ---------- presenting ----------

static PRESENTING: AtomicBool = AtomicBool::new(false);

pub(super) fn is_presenting() -> bool {
    PRESENTING.load(Ordering::Relaxed)
}

/// Full screen (a film, a game, a presentation) or locked: good news can wait.
pub fn is_busy() -> bool {
    let presenting = ask_main(|| {
        look();
        is_presenting()
    });
    listen::is_locked() || presenting.unwrap_or_else(is_presenting)
}

/// Something may have gone into or out of full screen. macOS tells that, but not when an app asks to
/// keep the screen on: a film does it a moment after filling the screen, so there is a second look.
/// After that it is only looked at again when something else happens or a bubble is about to open.
pub(super) fn look_at_the_screen() {
    on_main(|| {
        let full_screen = look();
        if full_screen && !is_presenting() {
            after(2.0, || {
                look();
            });
        }
    });
}

/// On the main thread. Whether the app in front is in full screen.
fn look() -> bool {
    let Some(main) = MainThreadMarker::new() else {
        return false;
    };
    let options = NSApplication::sharedApplication(main).currentSystemPresentationOptions();
    let full_screen = options.contains(NSApplicationPresentationOptions::FullScreen);
    let presenting = rules::is_presenting(options.0, full_screen && is_kept_awake());
    if PRESENTING.swap(presenting, Ordering::Relaxed) != presenting {
        refresh_soon();
        check_abilities();
    }
    full_screen
}

#[link(name = "IOKit", kind = "framework")]
extern "C-unwind" {
    /// How many programs ask for each thing about power. What it gives is ours to let go.
    fn IOPMCopyAssertionsStatus(status: *mut *mut AnyObject) -> i32;
}

/// Some program asks macOS not to turn the screen off.
fn is_kept_awake() -> bool {
    let mut status = null_mut();
    // SAFETY: it writes there a CFDictionary, or leaves the null.
    let result = unsafe { IOPMCopyAssertionsStatus(&mut status) };
    // SAFETY: a CFDictionary is an NSDictionary (Apple calls it toll-free bridging), of names and
    // numbers here, and it is given to us.
    let status = unsafe { Retained::from_raw(status.cast::<NSDictionary<NSString, NSNumber>>()) };
    let Some(status) = status.filter(|_| result == 0) else {
        return false;
    };
    let level = status.objectForKey(ns_string!("PreventUserIdleDisplaySleep"));
    level.is_some_and(|level| level.intValue() > 0)
}

// ---------- screens ----------

/// The middle of the screen the user is working on, in real pixels from the top left corner of the
/// main one, as Tauri counts them (AppKit counts points, from the bottom). The pet walks there.
pub fn screen_in_front() -> Option<(i32, i32)> {
    ask_main(|| {
        let main = MainThreadMarker::new()?;
        // AppKit's "main" screen is the one with the window in use, whichever app it is from. The
        // one with the corner everything is counted from is the first of the list.
        let here = measures(&*NSScreen::mainScreen(main)?);
        let all: Vec<_> = NSScreen::screens(main)
            .iter()
            .map(|s| measures(&s))
            .collect();
        rules::middle(here, &all)
    })
    .flatten()
}

fn measures(screen: &NSScreen) -> Screen {
    let frame = screen.frame();
    Screen {
        x: frame.origin.x,
        y: frame.origin.y,
        width: frame.size.width,
        height: frame.size.height,
        // SAFETY: it gives a CGFloat, which is an f64 on every Mac (see `refresh`).
        scale: unsafe { msg_send![screen, backingScaleFactor] },
    }
}

/// Only on a Mac.
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_panel_keeps_nothing_of_its_own_in_the_object() {
        // What `become_a_panel` relies on.
        let (panel, window) = (PetPanel::class(), NSWindow::class());
        assert_eq!(panel.instance_size(), window.instance_size());
    }

    #[test]
    fn asking_what_keeps_the_screen_on_does_no_harm() {
        for _ in 0..100 {
            is_kept_awake();
        }
    }
}
