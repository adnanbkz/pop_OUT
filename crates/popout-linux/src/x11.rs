//! X11, where any app may see the windows of the others and be told when they change. pop_OUT looks
//! at the one in front, its name and its title; it never reads keys, except the shortcuts it asked
//! for, nor what is inside a window.
use crate::hub::{lock, Hub, Screen};
use crate::keys::{self, halves, middle, screen_at, whole, Area, Grabbed, Held, Keyboard};
use crate::names::{is_own, parse_wm_class, program_name, rule_name, OWN_NAME};
use crate::state::{open_list, ScreenCan};
use crate::work::Windows;
use crate::{desktop, Event as Told, Front, OpenApp, Sees, Shortcut};
use std::sync::Mutex;
use std::time::Duration;
use x11rb::connection::{Connection, RequestConnection};
use x11rb::errors::{ConnectionError, ReplyOrIdError};
use x11rb::protocol::randr::ConnectionExt as _;
use x11rb::protocol::res::{self, ClientIdMask, ClientIdSpec, ConnectionExt as _};
use x11rb::protocol::sync::{
    self, Alarm, ConnectionExt as _, Counter, CreateAlarmAux, Int64, ALARMSTATE, TESTTYPE,
    VALUETYPE,
};
use x11rb::protocol::xfixes::{self, ConnectionExt as _, SelectionEventMask};
use x11rb::protocol::xproto::{
    Atom, AtomEnum, ChangeWindowAttributesAux, ClientMessageEvent, ConnectionExt as _, EventMask,
    GetPropertyReply, GrabMode, Mapping, ModMask, Window,
};
use x11rb::protocol::Event;
use x11rb::rust_connection::RustConnection;
use x11rb::{CURRENT_TIME, NONE};

x11rb::atom_manager! {
    Atoms: AtomsCookie {
        _NET_ACTIVE_WINDOW,
        _NET_CLIENT_LIST,
        _NET_CLOSE_WINDOW,
        _NET_SUPPORTED,
        _NET_SUPPORTING_WM_CHECK,
        _NET_WM_NAME,
        _NET_WM_STATE,
        _NET_WM_STATE_FULLSCREEN,
        _NET_WM_STATE_SKIP_TASKBAR,
        MANAGER,
        WM_CHANGE_STATE,
        WM_DELETE_WINDOW,
        WM_PROTOCOLS,
    }
}

/// "I am a panel": the desktop does what it is told, instead of only making a button blink. Going
/// back to work is always something the user asked for.
const FROM_THE_USER: u32 = 2;
const ICONIC: u32 = 3;
/// On the way from one window to the next, many window managers say that there is none in front. When
/// there really is none, it is still so after this long.
const BETWEEN_WINDOWS: Duration = Duration::from_millis(100);

struct X11 {
    hub: &'static Hub,
    conn: RustConnection,
    root: Window,
    atoms: Atoms,
    /// Held by whoever makes windows see-through.
    blender: Atom,
    /// Held by a panel with room for icons.
    tray: Atom,
    has_monitors: bool,
    has_owners: bool,
    /// The clock of the X server that says how long nobody has touched anything.
    idle: Option<Counter>,
    can: Mutex<ScreenCan>,
    /// Rings when they are back.
    alarm: Mutex<Option<Alarm>>,
    shortcuts: Mutex<Shortcuts>,
}

#[derive(Default)]
struct Shortcuts {
    wanted: Vec<Shortcut>,
    had: Vec<Grabbed>,
}

/// Returns when the connection is lost, or at once if there is no screen of this computer.
pub fn listen(hub: &'static Hub) {
    let Some(display) = &hub.desktop.x11 else {
        return;
    };
    let Ok(screen) = X11::connect(hub, display) else {
        return;
    };
    let can = screen.look_at_the_desktop();
    let _ = hub.screen.set(Box::new(screen.clone()));
    hub.set_screen(can);
    hub.tell_front();
    let _ = screen.listen();
}

impl X11 {
    fn connect(hub: &'static Hub, display: &str) -> Result<std::sync::Arc<X11>, ReplyOrIdError> {
        let connection_lost = |_| ReplyOrIdError::ConnectionError(ConnectionError::UnknownError);
        // "unix/" keeps it to the socket of this computer. With only ":0", if that one did not
        // answer it would go on trying through the network, although only as far as "localhost".
        let local = format!("unix/{}", display.trim_start_matches("unix"));
        let (conn, number) = x11rb::connect(Some(&local)).map_err(connection_lost)?;
        let root = conn.setup().roots[number].root;
        // Asked for before looking, so that a change in between is not missed. "Structure" brings
        // the word of a new panel or a new blender.
        let changes = ChangeWindowAttributesAux::new()
            .event_mask(EventMask::PROPERTY_CHANGE | EventMask::STRUCTURE_NOTIFY);
        conn.change_window_attributes(root, &changes)?.check()?;
        let atoms = Atoms::new(&conn)?.reply()?;
        let named = |name: String| -> Result<Atom, ReplyOrIdError> {
            Ok(conn.intern_atom(false, name.as_bytes())?.reply()?.atom)
        };
        let blender = named(format!("_NET_WM_CM_S{number}"))?;
        let tray = named(format!("_NET_SYSTEM_TRAY_S{number}"))?;
        let has = |name| {
            conn.extension_information(name)
                .is_ok_and(|found| found.is_some())
        };
        // A new one says so to everybody; one that leaves says nothing, and only the X server knows.
        let tells_owners = has(xfixes::X11_EXTENSION_NAME)
            && conn
                .xfixes_query_version(5, 0)?
                .reply()
                .is_ok_and(|v| v.major_version >= 1);
        if tells_owners {
            let any = SelectionEventMask::SET_SELECTION_OWNER
                | SelectionEventMask::SELECTION_WINDOW_DESTROY
                | SelectionEventMask::SELECTION_CLIENT_CLOSE;
            for what in [blender, tray] {
                conn.xfixes_select_selection_input(root, what, any)?
                    .check()?;
            }
        }
        let has_monitors = has(x11rb::protocol::randr::X11_EXTENSION_NAME)
            && conn
                .randr_query_version(1, 5)?
                .reply()
                .is_ok_and(|v| (v.major_version, v.minor_version) >= (1, 5));
        let has_owners = has(res::X11_EXTENSION_NAME)
            && conn
                .res_query_version(1, 2)?
                .reply()
                .is_ok_and(|v| (v.server_major, v.server_minor) >= (1, 2));
        let idle = has(sync::X11_EXTENSION_NAME)
            .then(|| idle_counter(&conn))
            .flatten();
        Ok(std::sync::Arc::new(X11 {
            hub,
            root,
            atoms,
            blender,
            tray,
            has_monitors,
            has_owners,
            idle,
            conn,
            can: Mutex::default(),
            alarm: Mutex::default(),
            shortcuts: Mutex::default(),
        }))
    }

    fn listen(&self) -> Result<(), ConnectionError> {
        let atoms = &self.atoms;
        let mut held = Held::default();
        let mut followed = NONE;
        self.follow(&mut followed)?;
        self.hub.tell_front();
        loop {
            match self.conn.wait_for_event()? {
                Event::PropertyNotify(change) if change.window == self.root => {
                    if change.atom == atoms._NET_ACTIVE_WINDOW {
                        // Told at once, a press on the pet's bubble would look like somebody who left
                        // for the desktop: the bubble goes, and the press with it.
                        if self.active().is_none() {
                            std::thread::sleep(BETWEEN_WINDOWS);
                        }
                        self.follow(&mut followed)?;
                        self.hub.tell_front();
                    } else if change.atom == atoms._NET_SUPPORTED
                        || change.atom == atoms._NET_SUPPORTING_WM_CHECK
                    {
                        // Another window manager took over.
                        self.hub.set_screen(self.look_at_the_desktop());
                        self.hub.tell_front();
                    }
                }
                Event::PropertyNotify(change) if change.window == followed => {
                    let is_title = change.atom == atoms._NET_WM_NAME
                        || change.atom == u32::from(AtomEnum::WM_NAME);
                    if is_title {
                        self.hub.tell_front();
                    }
                }
                Event::ClientMessage(message) if message.type_ == atoms.MANAGER => {
                    self.hub.set_screen(self.look_at_the_desktop());
                }
                Event::XfixesSelectionNotify(_) => {
                    self.hub.set_screen(self.look_at_the_desktop());
                }
                Event::SyncAlarmNotify(alarm) => {
                    // One that is taken away says so too.
                    let rang = alarm.state != ALARMSTATE::DESTROYED && {
                        let mut waiting = lock(&self.alarm);
                        let is_it = *waiting == Some(alarm.alarm);
                        if is_it {
                            *waiting = None;
                        }
                        is_it
                    };
                    if rang {
                        let _ = self.conn.sync_destroy_alarm(alarm.alarm);
                        let _ = self.conn.flush();
                        self.hub.tell(Told::Returned);
                    }
                }
                Event::KeyPress(key) => {
                    if held.pressed(key.detail, key.time) {
                        let pressed = lock(&self.shortcuts)
                            .had
                            .iter()
                            .find(|(code, _, _)| *code == key.detail)
                            .map(|(_, _, place)| *place);
                        if let Some(place) = pressed {
                            self.hub.tell(Told::Shortcut(place));
                        }
                    }
                }
                Event::KeyRelease(key) => held.released(key.detail, key.time),
                Event::MappingNotify(change) if change.request != Mapping::POINTER => {
                    // Another keyboard, or another language: the letters may be on other keys. It is
                    // also told when a second keyboard with the same letters is used, with its first
                    // key.
                    self.grab(None);
                }
                // Among them the errors about windows that were closed meanwhile.
                _ => {}
            }
        }
    }

    /// Hear about the title of the window in front, and only of that one.
    fn follow(&self, followed: &mut Window) -> Result<(), ConnectionError> {
        let front = self.active().unwrap_or(NONE);
        if front == *followed {
            return Ok(());
        }
        for (window, mask) in [
            (*followed, EventMask::NO_EVENT),
            (front, EventMask::PROPERTY_CHANGE),
        ] {
            if window != NONE {
                let changes = ChangeWindowAttributesAux::new().event_mask(mask);
                self.conn.change_window_attributes(window, &changes)?;
            }
        }
        self.conn.flush()?;
        *followed = front;
        Ok(())
    }

    /// What this window manager and its companions can do.
    fn look_at_the_desktop(&self) -> ScreenCan {
        let tells_front = self
            .numbers(self.root, self.atoms._NET_SUPPORTED, AtomEnum::ATOM)
            .contains(&self.atoms._NET_ACTIVE_WINDOW);
        let is_held = |what: Atom| {
            let owner = self
                .conn
                .get_selection_owner(what)
                .ok()
                .and_then(|asked| asked.reply().ok());
            owner.is_some_and(|held| held.owner != NONE)
        };
        let can = ScreenCan {
            sees: if tells_front {
                Sees::Titles
            } else {
                Sees::Nothing
            },
            idle: self.idle.is_some(),
            minimize: desktop::brings_minimized_back(&self.window_manager()),
            hotkeys: true,
            blends: is_held(self.blender),
            old_tray: is_held(self.tray),
        };
        *lock(&self.can) = can;
        can
    }

    /// The name of the window manager, which it writes on a window of its own.
    fn window_manager(&self) -> String {
        let check = |window| {
            let found = self.numbers(
                window,
                self.atoms._NET_SUPPORTING_WM_CHECK,
                AtomEnum::WINDOW,
            );
            found.first().copied()
        };
        // It points to itself. One that is gone leaves its mark on the root and nothing behind it.
        match check(self.root) {
            Some(window) if check(window) == Some(window) => self.title(window),
            _ => String::new(),
        }
    }

    // ---------- questions ----------

    fn property(
        &self,
        window: Window,
        what: impl Into<Atom>,
        kind: impl Into<Atom>,
        length: u32,
    ) -> Option<GetPropertyReply> {
        let asked = self.conn.get_property(false, window, what, kind, 0, length);
        asked.ok()?.reply().ok()
    }

    fn numbers(&self, window: Window, what: Atom, kind: AtomEnum) -> Vec<u32> {
        let found = self.property(window, what, kind, 4096);
        found
            .and_then(|found| Some(found.value32()?.collect()))
            .unwrap_or_default()
    }

    fn active(&self) -> Option<Window> {
        let found = self.numbers(self.root, self.atoms._NET_ACTIVE_WINDOW, AtomEnum::WINDOW);
        found.first().copied().filter(|window| *window != NONE)
    }

    fn windows(&self) -> Vec<Window> {
        self.numbers(self.root, self.atoms._NET_CLIENT_LIST, AtomEnum::WINDOW)
    }

    /// Empty for a window that is gone.
    fn title(&self, window: Window) -> String {
        let text = |what: Atom| {
            let found = self.property(window, what, AtomEnum::ANY, 1024)?;
            (!found.value.is_empty()).then_some(found)
        };
        if let Some(found) = text(self.atoms._NET_WM_NAME) {
            return String::from_utf8_lossy(&found.value).into_owned();
        }
        // The old one, in the alphabet of Western Europe unless it says another thing.
        match text(AtomEnum::WM_NAME.into()) {
            Some(found) if found.type_ == u32::from(AtomEnum::STRING) => {
                found.value.iter().map(|b| char::from(*b)).collect()
            }
            Some(found) => String::from_utf8_lossy(&found.value).into_owned(),
            None => String::new(),
        }
    }

    /// The name for the rules.
    fn app(&self, window: Window) -> String {
        let class = self
            .property(window, AtomEnum::WM_CLASS, AtomEnum::STRING, 256)
            .map(|found| parse_wm_class(&found.value))
            .unwrap_or_default();
        if is_own(&class) {
            return OWN_NAME.into();
        }
        let program = self.program_of(window);
        if program == Some(std::process::id()) {
            return OWN_NAME.into();
        }
        let name = rule_name(&class);
        if !name.is_empty() {
            return name;
        }
        // A window without a name, such as the ones of some games: then its program.
        program.map_or(String::new(), |program| rule_name(&name_of(program)))
    }

    /// The program behind a window, as the X server knows it from the connection. What the window
    /// itself says cannot be used: inside Flatpak and Snap programs are counted from one again, so
    /// its number is another program's here.
    fn program_of(&self, window: Window) -> Option<u32> {
        if !self.has_owners {
            return None;
        }
        let ask = ClientIdSpec {
            client: window,
            mask: ClientIdMask::LOCAL_CLIENT_PID,
        };
        let answer = self.conn.res_query_client_ids(&[ask]).ok()?.reply().ok()?;
        let pid = answer
            .ids
            .iter()
            .find(|id| id.spec.mask == ClientIdMask::LOCAL_CLIENT_PID)?
            .value
            .first()
            .copied()?;
        (pid != 0).then_some(pid)
    }

    fn has_state(&self, window: Window, state: Atom) -> bool {
        self.numbers(window, self.atoms._NET_WM_STATE, AtomEnum::ATOM)
            .contains(&state)
    }

    fn idle_ms(&self) -> Option<i64> {
        let asked = self
            .conn
            .sync_query_counter(self.idle?)
            .ok()?
            .reply()
            .ok()?;
        Some(whole((asked.counter_value.hi, asked.counter_value.lo)).max(0))
    }

    fn screens(&self) -> Vec<Area> {
        let asked = self
            .has_monitors
            .then(|| {
                self.conn
                    .randr_get_monitors(self.root, true)
                    .ok()?
                    .reply()
                    .ok()
            })
            .flatten();
        let screens = asked.into_iter().flat_map(|found| found.monitors);
        screens
            .map(|m| (m.x.into(), m.y.into(), m.width.into(), m.height.into()))
            .collect()
    }

    // ---------- requests ----------

    /// The way to ask the window manager for something about a window.
    fn ask(&self, window: Window, what: Atom, with: [u32; 5]) -> bool {
        let message = ClientMessageEvent::new(32, window, what, with);
        let who = EventMask::SUBSTRUCTURE_REDIRECT | EventMask::SUBSTRUCTURE_NOTIFY;
        self.conn.send_event(false, self.root, who, message).is_ok() && self.conn.flush().is_ok()
    }

    fn keyboard(&self) -> Option<(Keyboard, u16)> {
        let setup = self.conn.setup();
        let (first, last) = (setup.min_keycode, setup.max_keycode);
        let signs = self
            .conn
            .get_keyboard_mapping(first, last.saturating_sub(first).saturating_add(1));
        let signs = signs.ok()?.reply().ok()?;
        let keyboard = Keyboard {
            first,
            per_key: signs.keysyms_per_keycode,
            signs: signs.keysyms,
        };
        let modifiers = self.conn.get_modifier_mapping().ok()?.reply().ok()?;
        let num_lock = keyboard.num_lock(&modifiers.keycodes, modifiers.keycodes_per_modifier());
        Some((keyboard, num_lock))
    }

    /// Asks for these shortcuts instead of the ones before, or for the same ones where their letters
    /// are now, and returns the places of the refused ones.
    ///
    /// The keys that stay are never let go, and the others only at the end: this takes a few trips to
    /// the X server, and a shortcut pressed meanwhile would be nobody's.
    fn grab(&self, wanted: Option<&[Shortcut]>) -> Vec<usize> {
        let mut shortcuts = lock(&self.shortcuts);
        if let Some(wanted) = wanted {
            shortcuts.wanted = wanted.to_vec();
        }
        let wanted = shortcuts.wanted.clone();
        let before = std::mem::take(&mut shortcuts.had);
        let keyboard = (!wanted.is_empty()).then(|| self.keyboard()).flatten();
        let mut refused = Vec::new();
        for (place, shortcut) in wanted.iter().enumerate() {
            let shift = if shortcut.shift { keys::SHIFT } else { 0 };
            let had = keyboard.as_ref().and_then(|(keyboard, num_lock)| {
                let key = keyboard.key_of(shortcut.letter)?;
                let held = keys::with_locks(keys::CTRL | keys::ALT | shift, *num_lock);
                if before.iter().any(|had| had.0 == key && had.1 == held) {
                    return Some((key, held));
                }
                // Another program has it if any of them is refused: half a shortcut would work or
                // not depending on CapsLock.
                let all = held.iter().all(|held| {
                    self.conn
                        .grab_key(
                            false,
                            self.root,
                            ModMask::from(*held),
                            key,
                            GrabMode::ASYNC,
                            GrabMode::ASYNC,
                        )
                        .is_ok_and(|asked| asked.check().is_ok())
                });
                if !all {
                    held.iter().for_each(|held| self.ungrab(key, *held));
                }
                all.then_some((key, held))
            });
            match had {
                Some((key, held)) => shortcuts.had.push((key, held, place)),
                None => refused.push(place),
            }
        }
        for (key, held) in keys::left_over(&before, &shortcuts.had) {
            self.ungrab(key, held);
        }
        let _ = self.conn.flush();
        refused
    }

    /// Giving back one that was not ours does nothing: it only touches the ones of this connection.
    fn ungrab(&self, key: u8, held: u16) {
        let _ = self.conn.ungrab_key(key, self.root, ModMask::from(held));
    }
}

fn idle_counter(conn: &RustConnection) -> Option<Counter> {
    conn.sync_initialize(3, 1).ok()?.reply().ok()?;
    let counters = conn
        .sync_list_system_counters()
        .ok()?
        .reply()
        .ok()?
        .counters;
    let idle = counters
        .iter()
        .find(|counter| counter.name == b"IDLETIME")?;
    Some(idle.counter)
}

fn name_of(program: u32) -> String {
    let file = std::fs::read_link(format!("/proc/{program}/exe")).ok();
    let short = std::fs::read_to_string(format!("/proc/{program}/comm")).ok();
    let file = file.as_ref().map(|file| file.to_string_lossy());
    program_name(file.as_deref(), short.as_deref())
}

impl Windows for std::sync::Arc<X11> {
    fn in_front(&self) -> Option<(u64, String)> {
        let window = self.active()?;
        Some((window.into(), self.app(window)))
    }

    fn app_of(&self, window: u64) -> Option<String> {
        let window = u32::try_from(window).ok()?;
        self.windows().contains(&window).then(|| self.app(window))
    }

    fn activate(&self, window: u64) -> bool {
        let front = self.active().unwrap_or(NONE);
        let with = [FROM_THE_USER, CURRENT_TIME, front, 0, 0];
        self.ask(window as u32, self.atoms._NET_ACTIVE_WINDOW, with)
    }

    fn minimize(&self, window: u64) -> bool {
        lock(&self.can).minimize
            && self.ask(
                window as u32,
                self.atoms.WM_CHANGE_STATE,
                [ICONIC, 0, 0, 0, 0],
            )
    }

    fn close(&self, window: u64) -> bool {
        let window = window as u32;
        // Only one that knows how to be asked. For the others the window manager may end the whole
        // program, with whatever was not saved.
        let knows = self
            .numbers(window, self.atoms.WM_PROTOCOLS, AtomEnum::ATOM)
            .contains(&self.atoms.WM_DELETE_WINDOW);
        if !knows {
            return false;
        }
        let manager_does_it = self
            .numbers(self.root, self.atoms._NET_SUPPORTED, AtomEnum::ATOM)
            .contains(&self.atoms._NET_CLOSE_WINDOW);
        if manager_does_it {
            return self.ask(
                window,
                self.atoms._NET_CLOSE_WINDOW,
                [CURRENT_TIME, FROM_THE_USER, 0, 0, 0],
            );
        }
        let with = [self.atoms.WM_DELETE_WINDOW, CURRENT_TIME, 0, 0, 0];
        let message = ClientMessageEvent::new(32, window, self.atoms.WM_PROTOCOLS, with);
        self.conn
            .send_event(false, window, EventMask::NO_EVENT, message)
            .is_ok()
            && self.conn.flush().is_ok()
    }

    fn wait_for_change(&self, at_most: Duration) {
        self.hub.wait_for_change(at_most);
    }
}

impl Screen for std::sync::Arc<X11> {
    fn front(&self) -> Front {
        let sees = lock(&self.can).sees;
        let window = self.active().filter(|_| sees != Sees::Nothing);
        let app = window.map(|window| self.app(window)).unwrap_or_default();
        Front {
            sees,
            is_self: app == OWN_NAME,
            app,
            title: window.map(|window| self.title(window)).unwrap_or_default(),
            locked: false,
            idle_seconds: self.idle_seconds().unwrap_or(0),
        }
    }

    fn idle_seconds(&self) -> Option<u64> {
        Some(self.idle_ms()? as u64 / 1000)
    }

    fn open(&self) -> Vec<OpenApp> {
        let windows = self.windows().into_iter();
        // The ones that ask not to be in the list of windows of the panel are small helpers.
        let listed = windows
            .filter(|window| !self.has_state(*window, self.atoms._NET_WM_STATE_SKIP_TASKBAR));
        open_list(listed.map(|window| (self.app(window), self.title(window))))
    }

    fn watch_return(&self, on: bool) {
        let mut alarm = lock(&self.alarm);
        if let Some(old) = alarm.take() {
            let _ = self.conn.sync_destroy_alarm(old);
            let _ = self.conn.flush();
        }
        let Some((counter, away)) = self.idle.zip(self.idle_ms()).filter(|_| on) else {
            return;
        };
        // It rings when the clock goes below what it says now, and it only goes back when somebody
        // touches something.
        let (hi, lo) = halves((away - 1).max(1));
        let how = CreateAlarmAux::new()
            .counter(counter)
            .value_type(VALUETYPE::ABSOLUTE)
            .value(Int64 { hi, lo })
            .test_type(TESTTYPE::NEGATIVE_TRANSITION)
            .delta(Int64 { hi: 0, lo: 0 })
            .events(1);
        let is_here = away < 1_000;
        if !is_here {
            let id = self.conn.generate_id();
            *alarm = id.ok().filter(|id| {
                self.conn
                    .sync_create_alarm(*id, &how)
                    .is_ok_and(|asked| asked.check().is_ok())
            });
            // They came back while this was being asked.
            let missed = alarm.is_some() && self.idle_ms().is_some_and(|now| now < away);
            if !missed {
                return;
            }
            if let Some(id) = alarm.take() {
                let _ = self.conn.sync_destroy_alarm(id);
                let _ = self.conn.flush();
            }
        }
        drop(alarm);
        self.hub.tell(Told::Returned);
    }

    fn set_shortcuts(&self, wanted: &[Shortcut]) -> Vec<usize> {
        self.grab(Some(wanted))
    }

    fn middle(&self) -> Option<(i32, i32)> {
        let window = self.active()?;
        let size = self.conn.get_geometry(window).ok()?.reply().ok()?;
        let place = self
            .conn
            .translate_coordinates(window, self.root, 0, 0)
            .ok()?
            .reply()
            .ok()?;
        let area = (
            place.dst_x.into(),
            place.dst_y.into(),
            size.width.into(),
            size.height.into(),
        );
        screen_at(&self.screens(), middle(area)).map(middle)
    }

    fn is_full_screen(&self) -> bool {
        let front = self.active();
        front.is_some_and(|window| self.has_state(window, self.atoms._NET_WM_STATE_FULLSCREEN))
    }
}
