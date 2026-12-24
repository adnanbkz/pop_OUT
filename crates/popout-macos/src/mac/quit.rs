//! Quitting. pop_OUT has to save first, and macOS asks an app whether it can quit in one place only
//! (Cmd+Q, Quit in the Dock, signing out, turning the Mac off). Tao does not answer there, so
//! without this the app would be gone at once, and the last minutes of the session with it.
use super::{lock, on_main, soon, tell, ON_EVENT};
use crate::{rules, Event};
use objc2::ffi::class_addMethod;
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, Imp, Sel};
use objc2::{msg_send, sel, MainThreadMarker};
use objc2_app_kit::{NSApplication, NSApplicationTerminateReply};
use objc2_foundation::{NSAppleEventDescriptor, NSAppleEventManager};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

static ON_QUIT: OnceLock<Box<dyn Fn() + Send + Sync>> = OnceLock::new();

/// `on_quit` is called, on the main thread, when the user quits pop_OUT in macOS' way. It has to
/// save and end the app by itself. Called once, when the app starts, after Tauri is up.
pub fn watch_quit(on_quit: impl Fn() + Send + Sync + 'static) {
    if ON_QUIT.set(Box::new(on_quit)).is_ok() {
        // Tauri may be in the middle of telling this same object that the app has started.
        soon(answer_for_tao);
    }
}

/// Teaches Tao's object the question it does not know.
fn answer_for_tao() {
    let Some(main) = MainThreadMarker::new() else {
        return;
    };
    let app = NSApplication::sharedApplication(main);
    let Some(delegate) = app.delegate() else {
        return;
    };
    let object: *const AnyObject = Retained::as_ptr(&delegate).cast();
    // SAFETY: the delegate is an object, and we are holding it.
    let class: *const AnyClass = unsafe { (*object).class() };
    let answer: extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject) -> _ = can_quit;
    // SAFETY: how a method is given to the runtime: it calls it with the types written below, which
    // are the ones of `can_quit` (a whole number; the object, the name and the app).
    let added = unsafe {
        let answer = std::mem::transmute::<
            extern "C-unwind" fn(
                *mut AnyObject,
                Sel,
                *mut AnyObject,
            ) -> NSApplicationTerminateReply,
            Imp,
        >(answer);
        let name = sel!(applicationShouldTerminate:);
        class_addMethod(class.cast_mut(), name, answer, c"Q@:@".as_ptr())
    };
    // If Tao answers by itself one day, its answer stays.
    if added.as_bool() {
        // AppKit looks at what its delegate can answer when it gets it.
        app.setDelegate(None);
        app.setDelegate(Some(&delegate));
    }
}

extern "C-unwind" fn can_quit(
    _delegate: *mut AnyObject,
    _name: Sel,
    _app: *mut AnyObject,
) -> NSApplicationTerminateReply {
    if is_end_of_session() {
        // macOS waits for the answer. Saying no here would stop the whole Mac from turning off.
        tell(|| {
            if let Some(on_event) = ON_EVENT.get() {
                on_event(Event::SessionEnding);
            }
            on_main(|| {
                if let Some(main) = MainThreadMarker::new() {
                    NSApplication::sharedApplication(main).replyToApplicationShouldTerminate(true);
                }
            });
        });
        return NSApplicationTerminateReply::TerminateLater;
    }
    match ON_QUIT.get() {
        Some(on_quit) => {
            on_quit();
            NSApplicationTerminateReply::TerminateCancel
        }
        None => NSApplicationTerminateReply::TerminateNow,
    }
}

/// When macOS said that the session was ending.
static ENDING: Mutex<Option<Instant>> = Mutex::new(None);

pub(super) fn session_is_ending() {
    *lock(&ENDING) = Some(Instant::now());
}

/// The request to quit says why. If it does not, macOS may have said it a moment ago. (If the user
/// then changed their mind and quits the app within a minute, it saves and quits all the same.)
fn is_end_of_session() -> bool {
    let request = NSAppleEventManager::sharedAppleEventManager().currentAppleEvent();
    let reason = request.and_then(|request| reason_of(&request));
    let just_said = lock(&ENDING).is_some_and(|at| at.elapsed() < Duration::from_secs(60));
    reason.is_some_and(rules::is_end_of_session) || just_said
}

fn reason_of(request: &NSAppleEventDescriptor) -> Option<u32> {
    let why = u32::from_be_bytes(*b"why?");
    // SAFETY: it takes four letters and gives a descriptor or nothing. The crate leaves it out
    // unless another one is added only for the type of those four letters, which is this number.
    let reason: Option<Retained<NSAppleEventDescriptor>> =
        unsafe { msg_send![request, attributeDescriptorForKeyword: why] };
    let reason = reason?;
    // It is written as one kind or the other, depending on who asks.
    Some(match reason.enumCodeValue() {
        0 => reason.typeCodeValue(),
        code => code,
    })
}
