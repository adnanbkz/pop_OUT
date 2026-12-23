//! Shortcuts that work with another app in front. macOS has two ways: reading every key the user
//! presses, which needs a permission, or telling it which exact ones we want and hearing only those.
//! This is the second. It is old (Carbon) and still the only one, so Apple keeps it.
use super::{ask_main, tell_event};
use crate::{rules, Event, Shortcut};
use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::MainThreadMarker;
use std::cell::{Cell, RefCell};
use std::ffi::c_void;
use std::ptr::{null, null_mut};

const NO_ERROR: i32 = 0;
/// "Not for me": macOS goes on looking for somebody who wants it.
const NOT_HANDLED: i32 = -9874;
const SHIFT: u32 = 1 << 9;
const OPTION: u32 = 1 << 11;
const CONTROL: u32 = 1 << 12;
/// Four letters that say that a shortcut is ours.
const OURS: u32 = u32::from_be_bytes(*b"pOUT");
const KEYBOARD: u32 = u32::from_be_bytes(*b"keyb");
const SHORTCUT_PRESSED: u32 = 5;
const WHICH: u32 = u32::from_be_bytes(*b"----");
const SHORTCUT_ID: u32 = u32::from_be_bytes(*b"hkid");

#[repr(C)]
struct EventTypeSpec {
    class: u32,
    kind: u32,
}

#[repr(C)]
#[derive(Clone, Copy, Default)]
struct EventHotKeyID {
    signature: u32,
    id: u32,
}

type Handler = unsafe extern "C-unwind" fn(*mut c_void, *mut c_void, *mut c_void) -> i32;

#[link(name = "Carbon", kind = "framework")]
extern "C-unwind" {
    fn GetApplicationEventTarget() -> *mut c_void;
    fn InstallEventHandler(
        target: *mut c_void,
        handler: Handler,
        how_many: usize,
        which: *const EventTypeSpec,
        ours: *mut c_void,
        installed: *mut *mut c_void,
    ) -> i32;
    fn GetEventParameter(
        event: *mut c_void,
        name: u32,
        wanted: u32,
        given: *mut u32,
        room: usize,
        size: *mut usize,
        value: *mut c_void,
    ) -> i32;
    fn RegisterEventHotKey(
        key: u32,
        modifiers: u32,
        id: EventHotKeyID,
        target: *mut c_void,
        options: u32,
        registered: *mut *mut c_void,
    ) -> i32;
    fn UnregisterEventHotKey(registered: *mut c_void) -> i32;

    static kTISPropertyUnicodeKeyLayoutData: *const c_void;
    fn TISCopyCurrentASCIICapableKeyboardLayoutInputSource() -> *mut AnyObject;
    fn TISGetInputSourceProperty(source: *const AnyObject, name: *const c_void) -> *const c_void;
    fn LMGetKbdType() -> u8;
    fn UCKeyTranslate(
        layout: *const c_void,
        key: u16,
        action: u16,
        modifiers: u32,
        keyboard: u32,
        options: u32,
        dead_keys: *mut u32,
        room: usize,
        length: *mut usize,
        text: *mut u16,
    ) -> i32;
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C-unwind" {
    fn CFDataGetBytePtr(data: *const c_void) -> *const c_void;
}

thread_local! {
    /// The ones we have now. Only on the main thread.
    static HAVE: RefCell<Vec<*mut c_void>> = const { RefCell::new(Vec::new()) };
    static LISTENING: Cell<bool> = const { Cell::new(false) };
}

/// Listens for these shortcuts instead of the ones before; an empty list listens for none. Returns
/// the places of the ones that could not be had. macOS says no less often than Windows: when
/// another app has the same one, usually both hear it.
pub fn set_shortcuts(wanted: &[Shortcut]) -> Vec<usize> {
    let shortcuts = wanted.to_vec();
    let refused = ask_main(move || {
        HAVE.with_borrow_mut(std::mem::take)
            .into_iter()
            // SAFETY: each one is what macOS gave, and it is given back once.
            .for_each(|have| unsafe {
                UnregisterEventHotKey(have);
            });
        let can = shortcuts.is_empty() || listen();
        let keyboard = Keyboard::now();
        let mut refused = Vec::new();
        for (at, shortcut) in shortcuts.iter().enumerate() {
            if !can || !register(at, *shortcut, &keyboard) {
                refused.push(at);
            }
        }
        refused
    });
    refused.unwrap_or_else(|| (0..wanted.len()).collect())
}

fn register(at: usize, shortcut: Shortcut, keyboard: &Keyboard) -> bool {
    let Some(key) = rules::key_for(shortcut.letter, |key| keyboard.writes(key)) else {
        return false;
    };
    let id = EventHotKeyID {
        signature: OURS,
        id: at as u32,
    };
    let modifiers = CONTROL | OPTION | if shortcut.shift { SHIFT } else { 0 };
    let mut registered = null_mut();
    // SAFETY: on the main thread, and it writes in the place we give it.
    let result = unsafe {
        let target = GetApplicationEventTarget();
        RegisterEventHotKey(key.into(), modifiers, id, target, 0, &mut registered)
    };
    let done = result == NO_ERROR && !registered.is_null();
    if done {
        HAVE.with_borrow_mut(|have| have.push(registered));
    }
    done
}

/// Once: the same listener serves for every shortcut there will be.
fn listen() -> bool {
    if !LISTENING.get() {
        let pressed_down = EventTypeSpec {
            class: KEYBOARD,
            kind: SHORTCUT_PRESSED,
        };
        // SAFETY: on the main thread; `pressed` is there as long as the app.
        let result = unsafe {
            let target = GetApplicationEventTarget();
            InstallEventHandler(target, pressed, 1, &pressed_down, null_mut(), null_mut())
        };
        LISTENING.set(result == NO_ERROR);
    }
    LISTENING.get()
}

/// SAFETY: only macOS calls it, with an event of the kind asked for above.
unsafe extern "C-unwind" fn pressed(
    _next: *mut c_void,
    event: *mut c_void,
    _ours: *mut c_void,
) -> i32 {
    let mut id = EventHotKeyID::default();
    let room = size_of::<EventHotKeyID>();
    // SAFETY: it writes at most `room` bytes in `id`, and the rest it does not need to say.
    let result = unsafe {
        let id = (&raw mut id).cast();
        GetEventParameter(event, WHICH, SHORTCUT_ID, null_mut(), room, null_mut(), id)
    };
    if result != NO_ERROR || id.signature != OURS {
        return NOT_HANDLED;
    }
    tell_event(Event::Shortcut(id.id as usize));
    NO_ERROR
}

/// What each key writes on the keyboard chosen now. If the user changes to one with the letters in
/// other places, the shortcuts stay on the same keys until they are set again.
struct Keyboard {
    layout: *const c_void,
    /// `layout` is a part of it.
    _source: Option<Retained<AnyObject>>,
}

impl Keyboard {
    fn now() -> Self {
        let none = Self {
            layout: null(),
            _source: None,
        };
        // macOS ends the program if it is asked this on another thread.
        if MainThreadMarker::new().is_none() {
            return none;
        }
        // SAFETY: it gives an object that is ours to let go, or nothing.
        let source =
            unsafe { Retained::from_raw(TISCopyCurrentASCIICapableKeyboardLayoutInputSource()) };
        let Some(source) = source else {
            return none;
        };
        // SAFETY: the name is macOS' own, and what it gives is a CFData or null.
        let layout = unsafe {
            let data = TISGetInputSourceProperty(&*source, kTISPropertyUnicodeKeyLayoutData);
            if data.is_null() {
                null()
            } else {
                CFDataGetBytePtr(data)
            }
        };
        Self {
            layout,
            _source: Some(source),
        }
    }

    fn writes(&self, key: u16) -> Option<char> {
        /// What is printed on the key, without waiting for a second one to put an accent on.
        const PRINTED: u16 = 3;
        const NO_DEAD_KEYS: u32 = 1;
        if self.layout.is_null() {
            return None;
        }
        let mut dead_keys = 0;
        let mut length = 0;
        let mut text = [0u16; 4];
        // SAFETY: the layout lives as long as `_source`, and there is room for what we say.
        let result = unsafe {
            UCKeyTranslate(
                self.layout,
                key,
                PRINTED,
                0,
                LMGetKbdType().into(),
                NO_DEAD_KEYS,
                &mut dead_keys,
                text.len(),
                &mut length,
                text.as_mut_ptr(),
            )
        };
        let written = text.get(..length).filter(|_| result == NO_ERROR)?;
        char::decode_utf16(written.iter().copied()).next()?.ok()
    }
}
