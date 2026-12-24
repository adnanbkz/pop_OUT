//! Where everything meets: one thread listens to the screen, one to each message bus and one to the
//! end of the session. Each of them sleeps until something is said to it, and tells it here.
use crate::desktop::Desktop;
use crate::session_bus::SessionBus;
use crate::state::{abilities, answered, behind_the_lock, is_news, BusCan, Lock, Locks, ScreenCan};
use crate::work::{Windows, Work};
use crate::{autostart, signals, system_bus, wayland, x11};
use crate::{Abilities, Event, Front, OpenApp, Shortcut};
use std::ffi::CStr;
use std::sync::{Condvar, Mutex, MutexGuard, OnceLock, PoisonError};
use std::time::{Duration, Instant};

/// How long the first question may wait for the desktop to say what it can do.
const FIRST_ANSWER: Duration = Duration::from_secs(1);
/// See [`Hub::tell_nobody`]. When there really is no window in front, it is still so after this long.
const BETWEEN_WINDOWS: Duration = Duration::from_millis(100);

/// The connection to the screen: X11 or Wayland.
pub trait Screen: Windows + Send + Sync {
    /// The window in front; an empty one if there is none.
    fn front(&self) -> Front;
    fn idle_seconds(&self) -> Option<u64>;
    fn open(&self) -> Vec<OpenApp>;
    /// See [`crate::watch_return`].
    fn watch_return(&self, on: bool);
    /// See [`crate::set_shortcuts`].
    fn set_shortcuts(&self, wanted: &[Shortcut]) -> Vec<usize>;
    /// See [`crate::screen_in_front`].
    fn middle(&self) -> Option<(i32, i32)>;
    fn is_full_screen(&self) -> bool;
}

const SCREEN: usize = 0;
const BUS: usize = 1;

type Listener<T> = OnceLock<Box<dyn Fn(T) + Send + Sync>>;

pub struct Hub {
    pub desktop: Desktop,
    pub work: Work,
    pub screen: OnceLock<Box<dyn Screen>>,
    pub bus: OnceLock<SessionBus>,
    state: Mutex<State>,
    answered: Condvar,
    /// Counts the changes in front, for who waits for one.
    changes: Mutex<(u64, u64)>,
    changed: Condvar,
    pub on_front: Listener<Front>,
    pub on_event: Listener<Event>,
    /// The last one told. Held while looking, so that no change slips in between looking and writing
    /// it down.
    told: Mutex<Option<Front>>,
    /// Held while telling, so that they arrive in order. The main window never waits for this one.
    telling: Mutex<()>,
    ending: Mutex<Option<Instant>>,
}

#[derive(Default)]
struct State {
    screen: ScreenCan,
    bus: BusCan,
    locks: Locks,
    /// Who has answered already: [`SCREEN`], [`BUS`].
    ready: [bool; 2],
    told: Option<Abilities>,
}

/// Something that broke while another thread was writing here is still better than nothing.
pub fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The one of this program. The first call starts the listening.
pub fn hub() -> &'static Hub {
    static HUB: OnceLock<Hub> = OnceLock::new();
    static STARTED: OnceLock<()> = OnceLock::new();
    let hub = HUB.get_or_init(|| Hub {
        desktop: Desktop::read(|name| std::env::var(name).ok()),
        work: Work::default(),
        screen: OnceLock::new(),
        bus: OnceLock::new(),
        state: Mutex::default(),
        answered: Condvar::new(),
        changes: Mutex::default(),
        changed: Condvar::new(),
        on_front: OnceLock::new(),
        on_event: OnceLock::new(),
        told: Mutex::default(),
        telling: Mutex::default(),
        ending: Mutex::default(),
    });
    STARTED.get_or_init(|| hub.start());
    hub
}

impl Hub {
    fn start(&'static self) {
        let start = |name: &str, listen: fn(&'static Hub)| {
            // Without a thread there is nobody to answer; the rest goes on.
            let _ = std::thread::Builder::new()
                .name(name.into())
                .spawn(move || listen(self));
        };
        start("screen", |hub| {
            if hub.desktop.wayland {
                wayland::listen(hub);
            } else {
                x11::listen(hub);
            }
            // It could not be reached, or it was lost: nothing is seen any more.
            hub.set_screen(ScreenCan::default());
            hub.tell_front();
        });
        start("session bus", |hub| {
            SessionBus::listen(hub);
            hub.set_bus(BusCan::default());
            hub.set_locked(Lock::Saver, false);
        });
        start("system bus", |hub| {
            system_bus::listen(hub);
            hub.set_locked(Lock::Login, false);
        });
        signals::listen(self);
    }

    // ---------- what can be done ----------

    pub fn set_screen(&self, can: ScreenCan) {
        self.change(|state| {
            state.screen = can;
            state.ready[SCREEN] = true;
        });
    }

    pub fn set_bus(&self, can: BusCan) {
        self.change(|state| {
            state.bus = can;
            state.ready[BUS] = true;
        });
    }

    /// What the bus has said so far. There is more to come, so the first question goes on waiting;
    /// if its time runs out, it has this.
    pub fn set_part_of_bus(&self, can: BusCan) {
        self.change(|state| state.bus = can);
    }

    fn change(&self, change: impl FnOnce(&mut State)) {
        let is_news = {
            let mut state = lock(&self.state);
            change(&mut state);
            self.answered.notify_all();
            // Before anybody asked there is nothing to correct.
            state.told.is_some_and(|told| told != self.sum(&state))
        };
        if is_news {
            self.tell(Event::AbilitiesChanged);
        }
    }

    fn sum(&self, state: &State) -> Abilities {
        let has_home = autostart::file(|name| std::env::var(name).ok()).is_some();
        abilities(
            &self.desktop,
            has_home,
            state.screen,
            state.bus,
            tray_library,
        )
    }

    pub fn abilities(&self) -> Abilities {
        let mut state = self.wait_for(&[SCREEN, BUS]);
        let can = self.sum(&state);
        state.told = Some(can);
        can
    }

    /// Only the first time, and only if the desktop is slow.
    fn wait_for(&self, who: &[usize]) -> MutexGuard<'_, State> {
        static UNTIL: OnceLock<Instant> = OnceLock::new();
        let until = *UNTIL.get_or_init(|| Instant::now() + FIRST_ANSWER);
        let mut state = lock(&self.state);
        while who.iter().any(|who| !state.ready[*who]) {
            let left = until.saturating_duration_since(Instant::now());
            if left.is_zero() {
                break;
            }
            state = self
                .answered
                .wait_timeout(state, left)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
        state
    }

    /// The screen, once it has answered.
    pub fn screen(&self) -> Option<&dyn Screen> {
        // With nothing to offer it is not there, or not any more.
        let is_there = self.wait_for(&[SCREEN]).screen != ScreenCan::default();
        self.screen.get().filter(|_| is_there).map(Box::as_ref)
    }

    // ---------- what happens ----------

    /// The main window asks.
    pub fn answer_front(&self) -> Front {
        let mut told = lock(&self.told);
        let front = self.front();
        answered(&mut told, &front);
        front
    }

    fn front(&self) -> Front {
        let front = self.screen().map(Screen::front).unwrap_or_default();
        behind_the_lock(front, lock(&self.state).locks.locked())
    }

    /// Something may have changed in front.
    pub fn tell_front(&self) {
        {
            lock(&self.changes).0 += 1;
            self.changed.notify_all();
        }
        let Some(listener) = self.on_front.get() else {
            return;
        };
        let _in_order = lock(&self.telling);
        let front = {
            let mut told = lock(&self.told);
            let front = self.front();
            if !is_news(&front, told.as_ref()) {
                return;
            }
            *told = Some(front.clone());
            front
        };
        listener(front);
    }

    /// Another window came to the front. That is news also when it has the app and the title of the
    /// one before: going back to work goes to a window, not to a name.
    pub fn tell_another(&self) {
        *lock(&self.told) = None;
        self.tell_front();
    }

    /// There is no window in front. Many window managers say so on the way from one window to the
    /// next, so it is told only if nothing else comes. Told at once, a press on the pet's bubble would
    /// look like somebody who left for the desktop: the bubble goes, and the press with it.
    pub fn tell_nobody(&'static self) {
        let before = lock(&self.changes).0;
        let waits = std::thread::Builder::new()
            .name("nobody in front".into())
            .spawn(move || {
                std::thread::sleep(BETWEEN_WINDOWS);
                if lock(&self.changes).0 == before {
                    self.tell_front();
                }
            });
        if waits.is_err() {
            self.tell_front();
        }
    }

    /// Waits for the next change in front. One that came since the last time counts too.
    pub fn wait_for_change(&self, at_most: Duration) {
        let changes = lock(&self.changes);
        let mut changes = self
            .changed
            .wait_timeout_while(changes, at_most, |(count, seen)| count == seen)
            .unwrap_or_else(PoisonError::into_inner)
            .0;
        changes.1 = changes.0;
    }

    pub fn tell(&self, event: Event) {
        if let Some(listener) = self.on_event.get() {
            listener(event);
        }
    }

    /// Before leaving: nobody would answer the buttons of what stays on screen.
    pub fn say_goodbye(&self) {
        if let Some(bus) = self.bus.get() {
            bus.close_all();
        }
    }

    pub fn is_locked(&self) -> bool {
        lock(&self.state).locks.locked()
    }

    pub fn set_locked(&self, by: Lock, locked: bool) {
        let changed = lock(&self.state).locks.set(by, locked);
        if changed {
            self.tell_front();
            if !locked {
                self.tell(Event::Returned);
            }
        }
    }

    /// Everything is saved when this returns. Several say that the session ends, almost at once: the
    /// second waits for the first and does not ask again.
    pub fn end_session(&self) {
        let mut ending = lock(&self.ending);
        if ending.is_none_or(|last| last.elapsed() > Duration::from_secs(5)) {
            self.tell(Event::SessionEnding);
            *ending = Some(Instant::now());
        }
    }
}

/// Whether the library that draws icons in the panel is on this computer. Tauri loads it with the
/// first icon and stops the whole app if it is not; loading it here first is how to know. By these two
/// names, the ones it looks for.
fn tray_library() -> bool {
    static FOUND: OnceLock<bool> = OnceLock::new();
    const NAMES: [&CStr; 2] = [c"libayatana-appindicator3.so.1", c"libappindicator3.so.1"];
    *FOUND.get_or_init(|| {
        // SAFETY: the name is a valid text, and the library stays loaded for good, so nothing of it
        // is used after it is gone. It is the same file Tauri loads a moment later.
        NAMES
            .iter()
            .any(|name| !unsafe { libc::dlopen(name.as_ptr(), libc::RTLD_LAZY) }.is_null())
    })
}
