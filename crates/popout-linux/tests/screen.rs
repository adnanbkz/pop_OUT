//! The real thing on X11: windows of other programs, shortcuts and time away. This test is the window
//! manager, so it needs a screen without one, and it presses keys. On a screen that nobody sees:
//!
//!   xvfb-run -a dbus-run-session -- cargo test -p popout-linux -- --ignored
#![cfg(target_os = "linux")]

use popout_linux::{Event as Told, Front, Sees, Shortcut, WentBack};
use std::fmt::Debug;
use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::time::{Duration, Instant};
use x11rb::connection::Connection;
use x11rb::errors::ReplyError;
use x11rb::protocol::xproto::{
    AtomEnum, ChangeWindowAttributesAux, ConnectionExt as _, CreateWindowAux, EventMask, GrabMode,
    ModMask, PropMode, Window, WindowClass, KEY_PRESS_EVENT, KEY_RELEASE_EVENT,
    MOTION_NOTIFY_EVENT,
};
use x11rb::protocol::xtest::ConnectionExt as _;
use x11rb::protocol::Event;
use x11rb::rust_connection::RustConnection;
use x11rb::wrapper::ConnectionExt as _;
use x11rb::{COPY_DEPTH_FROM_PARENT, CURRENT_TIME, NONE};

const PATIENCE: Duration = Duration::from_secs(5);
const OTHER_PROGRAM: &str = "POP_OUT_TEST_OTHER_PROGRAM";

/// The first thing told that is what was expected, or what was told instead.
fn expect<T>(told: &Receiver<T>, is_it: impl Fn(&T) -> bool) -> Result<T, Vec<T>> {
    let until = Instant::now() + PATIENCE;
    let mut others = Vec::new();
    loop {
        match told.recv_timeout(until.saturating_duration_since(Instant::now())) {
            Ok(it) if is_it(&it) => return Ok(it),
            Ok(other) => others.push(other),
            Err(_) => return Err(others),
        }
    }
}

fn wait_for<T: Debug>(told: &Receiver<T>, what: &str, is_it: impl Fn(&T) -> bool) -> T {
    expect(told, is_it).unwrap_or_else(|others| panic!("{what}: not told, only {others:?}"))
}

struct Desk {
    conn: RustConnection,
    root: Window,
    width: u16,
    height: u16,
}

impl Desk {
    fn new() -> Desk {
        let (conn, number) = x11rb::connect(None).expect("there is an X11 screen");
        let screen = &conn.setup().roots[number];
        let (root, width, height) = (screen.root, screen.width_in_pixels, screen.height_in_pixels);
        Desk {
            conn,
            root,
            width,
            height,
        }
    }

    fn atom(&self, name: &str) -> u32 {
        self.conn
            .intern_atom(false, name.as_bytes())
            .unwrap()
            .reply()
            .unwrap()
            .atom
    }

    fn window(&self) -> Window {
        let id = self.conn.generate_id().unwrap();
        self.conn
            .create_window(
                COPY_DEPTH_FROM_PARENT,
                id,
                self.root,
                100,
                100,
                300,
                200,
                0,
                WindowClass::INPUT_OUTPUT,
                0,
                &CreateWindowAux::new(),
            )
            .unwrap()
            .check()
            .unwrap();
        id
    }

    fn write(&self, window: Window, what: &str, kind: AtomEnum, values: &[u32]) {
        let what = self.atom(what);
        self.conn
            .change_property32(PropMode::REPLACE, window, what, kind, values)
            .unwrap()
            .check()
            .unwrap();
    }

    fn write_atoms(&self, window: Window, what: &str, names: &[&str]) {
        let atoms: Vec<u32> = names.iter().map(|name| self.atom(name)).collect();
        self.write(window, what, AtomEnum::ATOM, &atoms);
    }

    fn name(&self, window: Window, title: &str) {
        let (what, text) = (self.atom("_NET_WM_NAME"), self.atom("UTF8_STRING"));
        self.conn
            .change_property8(PropMode::REPLACE, window, what, text, title.as_bytes())
            .unwrap()
            .check()
            .unwrap();
    }

    // ---------- as the window manager ----------

    /// Returns the window it does it with.
    fn manage(&self) -> Window {
        let found = self
            .conn
            .get_property(
                false,
                self.root,
                self.atom("_NET_SUPPORTING_WM_CHECK"),
                AtomEnum::ANY,
                0,
                1,
            )
            .unwrap()
            .reply()
            .unwrap();
        assert!(
            found.value.is_empty(),
            "this screen has a window manager: use xvfb-run, as the first lines say"
        );
        let requests = ChangeWindowAttributesAux::new().event_mask(EventMask::SUBSTRUCTURE_NOTIFY);
        self.conn
            .change_window_attributes(self.root, &requests)
            .unwrap()
            .check()
            .unwrap();
        let own = self.window();
        self.name(own, "Tiny");
        for window in [own, self.root] {
            self.write(window, "_NET_SUPPORTING_WM_CHECK", AtomEnum::WINDOW, &[own]);
        }
        self.write_atoms(
            self.root,
            "_NET_SUPPORTED",
            &["_NET_ACTIVE_WINDOW", "_NET_CLIENT_LIST"],
        );
        self.see_through(own);
        own
    }

    /// Who makes windows see-through: one of its windows, or nobody.
    fn see_through(&self, owner: Window) {
        self.conn
            .set_selection_owner(owner, self.atom("_NET_WM_CM_S0"), CURRENT_TIME)
            .unwrap()
            .check()
            .unwrap();
    }

    fn put_in_front(&self, window: Window) {
        self.write(self.root, "_NET_ACTIVE_WINDOW", AtomEnum::WINDOW, &[window]);
    }

    /// What pop_OUT asks the window manager for: about which window, and with which numbers.
    fn asked(&self, what: &str) -> (Window, [u32; 5]) {
        let what = self.atom(what);
        let until = Instant::now() + PATIENCE;
        while Instant::now() < until {
            match self.conn.poll_for_event().unwrap() {
                Some(Event::ClientMessage(message)) if message.type_ == what => {
                    return (message.window, message.data.as_data32());
                }
                Some(_) => {}
                None => std::thread::sleep(Duration::from_millis(5)),
            }
        }
        panic!("it was not asked for");
    }

    // ---------- as a person ----------

    /// The key that writes this sign, and all the signs it writes.
    fn key(&self, sign: u32) -> (u8, Vec<u32>) {
        let (first, last) = (self.conn.setup().min_keycode, self.conn.setup().max_keycode);
        let keys = self
            .conn
            .get_keyboard_mapping(first, last - first + 1)
            .unwrap()
            .reply()
            .unwrap();
        let (at, signs) = keys
            .keysyms
            .chunks(keys.keysyms_per_keycode.into())
            .enumerate()
            .find(|(_, signs)| signs[0] == sign)
            .expect("the keyboard has this key");
        (first + at as u8, signs.to_vec())
    }

    /// Every program is told that the keyboard is another one, even if this is what it had.
    fn write_key(&self, key: u8, signs: &[u32]) {
        self.conn
            .change_keyboard_mapping(1, key, signs.len() as u8, signs)
            .unwrap()
            .check()
            .unwrap();
    }

    /// Asks for a key as another program would. False: somebody has it.
    fn take(&self, held: ModMask, key: u8) -> Result<(), ReplyError> {
        let how = GrabMode::ASYNC;
        self.conn
            .grab_key(false, self.root, held, key, how, how)?
            .check()
    }

    fn give_back(&self, held: ModMask, key: u8) {
        self.conn
            .ungrab_key(key, self.root, held)
            .unwrap()
            .check()
            .unwrap();
    }

    /// What the X server knows about a shortcut nobody heard of, to tell a key that was not asked for
    /// from one that did not arrive.
    fn about(&self, held: ModMask, keys: &[u8]) -> String {
        let locks = [ModMask::from(0u16), ModMask::LOCK, ModMask::M2];
        let owners = locks.map(|lock| match self.take(held | lock, keys[keys.len() - 1]) {
            Ok(()) => {
                self.give_back(held | lock, keys[keys.len() - 1]);
                format!("with {lock:?} it is free")
            }
            Err(error) => format!("with {lock:?} somebody has it: {error:?}"),
        });
        let down = self.conn.query_keymap().unwrap().reply().unwrap().keys;
        let down: Vec<usize> = (0..256)
            .filter(|key| down[key / 8] & (1 << (key % 8)) != 0)
            .collect();
        let state = self.conn.query_pointer(self.root).unwrap().reply().unwrap();
        let modifiers = self.conn.get_modifier_mapping().unwrap().reply().unwrap();
        let events: Vec<Event> =
            std::iter::from_fn(|| self.conn.poll_for_event().unwrap()).collect();
        format!(
            "pressed: {keys:?}, with {held:?}\nthe last one: {owners:#?}\nstill down: {down:?}, \
             modifiers on: {:?}\nkeys of the modifiers, {} for each: {:?}\nwhat every program was \
             told, this one too: {events:#?}",
            state.mask,
            modifiers.keycodes_per_modifier(),
            modifiers.keycodes,
        )
    }

    fn press(&self, keys: &[u8]) {
        let down = keys.iter().map(|key| (KEY_PRESS_EVENT, *key));
        let up = keys.iter().rev().map(|key| (KEY_RELEASE_EVENT, *key));
        for (what, key) in down.chain(up) {
            self.conn
                .xtest_fake_input(what, key, CURRENT_TIME, NONE, 0, 0, 0)
                .unwrap()
                .check()
                .unwrap();
        }
    }

    fn move_mouse(&self, x: i16, y: i16) {
        self.conn
            .xtest_fake_input(MOTION_NOTIFY_EVENT, 0, CURRENT_TIME, self.root, x, y, 0)
            .unwrap()
            .check()
            .unwrap();
    }
}

/// Another program, which ends with the test, however it ends.
struct Other(Child);

impl Drop for Other {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// Not a test of its own: the other program, which the test below starts. The X server knows who made
/// each window, and the ones of the test itself would be pop_OUT's.
#[test]
#[ignore = "needs a display"]
fn other_program() {
    if std::env::var_os(OTHER_PROGRAM).is_none() {
        return;
    }
    let desk = Desk::new();
    let class = |window, class: &[u8]| {
        desk.conn
            .change_property8(
                PropMode::REPLACE,
                window,
                AtomEnum::WM_CLASS,
                AtomEnum::STRING,
                class,
            )
            .unwrap()
            .check()
            .unwrap();
    };
    let [editor, game, panel] = [(); 3].map(|()| desk.window());
    class(editor, b"code\0Code\0");
    desk.name(editor, "Año 1 - Código");
    desk.write_atoms(editor, "WM_PROTOCOLS", &["WM_DELETE_WINDOW"]);
    // It says nothing of itself, not even which program it is.
    desk.name(game, "Level 3");
    class(panel, b"clock\0Clock\0");
    desk.write_atoms(panel, "_NET_WM_STATE", &["_NET_WM_STATE_SKIP_TASKBAR"]);
    println!("\nopen {editor} {game} {panel}");
    let close = desk.atom("WM_DELETE_WINDOW");
    loop {
        if let Event::ClientMessage(message) = desk.conn.wait_for_event().unwrap() {
            if message.data.as_data32()[0] == close {
                desk.conn
                    .destroy_window(message.window)
                    .unwrap()
                    .check()
                    .unwrap();
                println!("\nclosed {}", message.window);
            }
        }
    }
}

fn start_other_program() -> (Other, Receiver<Vec<String>>) {
    let mut child = Command::new(std::env::current_exe().unwrap())
        .args(["--ignored", "--exact", "other_program", "--nocapture"])
        .env(OTHER_PROGRAM, "1")
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let lines = BufReader::new(child.stdout.take().unwrap()).lines();
    let (tell, said) = channel();
    std::thread::spawn(move || {
        for line in lines.map_while(Result::ok) {
            let _ = tell.send(line.split(' ').map(String::from).collect());
        }
    });
    (Other(child), said)
}

#[test]
#[ignore = "needs a display"]
fn a_day_on_x11() {
    if std::env::var_os(OTHER_PROGRAM).is_some() {
        return;
    }
    std::env::set_var("XDG_SESSION_TYPE", "x11");
    std::env::remove_var("WAYLAND_DISPLAY");
    std::env::remove_var("GDK_BACKEND");
    let desk = Desk::new();
    let manager = desk.manage();
    let (_other, said) = start_other_program();
    let open = wait_for(&said, "its windows", |words: &Vec<String>| {
        words[0] == "open"
    });
    let [editor, game, panel] = [1, 2, 3].map(|at| open[at].parse::<Window>().unwrap());
    desk.write(
        desk.root,
        "_NET_CLIENT_LIST",
        AtomEnum::WINDOW,
        &[editor, game, panel],
    );
    desk.put_in_front(editor);

    let can = popout_linux::abilities();
    assert_eq!(can.sees, Sees::Titles);
    assert!(
        can.idle
            && can.floating_pet
            && can.put_away
            && can.close_apps
            && can.go_back
            && can.hotkeys,
        "{can:?}"
    );
    let (tell, events) = channel();
    popout_linux::watch_system(move |event| tell.send(event).unwrap());
    let (tell, fronts) = channel();
    popout_linux::watch_front(move |front| tell.send(front).unwrap());

    // What is in front.
    let front = wait_for(&fronts, "the editor", |front: &Front| {
        front.app == "code.exe"
    });
    assert_eq!(
        (front.title.as_str(), front.sees, front.is_self),
        ("Año 1 - Código", Sees::Titles, false)
    );
    desk.name(editor, "Año 2 - Código");
    wait_for(&fronts, "another title", |front| {
        front.title == "Año 2 - Código"
    });
    let mine = desk.window();
    desk.put_in_front(mine);
    wait_for(&fronts, "our own window", |front| front.is_self);
    desk.put_in_front(game);
    let unnamed = wait_for(&fronts, "a window without a name", |front| {
        front.title == "Level 3"
    })
    .app;
    let program = std::env::current_exe()
        .unwrap()
        .file_name()
        .unwrap()
        .to_string_lossy()
        .to_lowercase();
    assert_eq!(unnamed, format!("{program}.exe"), "it goes by its program");
    desk.put_in_front(NONE);
    wait_for(&fronts, "nothing", |front| {
        front.app.is_empty() && front.title.is_empty()
    });
    // Many window managers say, on the way from one window to the next, that there is none.
    desk.put_in_front(game);
    wait_for(&fronts, "the game again", |front| front.app == unnamed);
    desk.put_in_front(NONE);
    std::thread::sleep(Duration::from_millis(20));
    desk.put_in_front(mine);
    let next = fronts.recv_timeout(PATIENCE).unwrap();
    assert!(next.is_self, "only what comes after is news: {next:?}");
    // Another window is news, also with the same app and title.
    let twin = desk.window();
    desk.put_in_front(twin);
    let next = fronts.recv_timeout(PATIENCE).unwrap();
    assert!(next.is_self, "the other one was not told: {next:?}");
    desk.put_in_front(NONE);
    wait_for(&fronts, "nothing, for good", |front| front.app.is_empty());
    let mut apps: Vec<String> = popout_linux::open_apps()
        .into_iter()
        .map(|open| open.app)
        .collect();
    apps.sort();
    assert_eq!(
        apps,
        ["code.exe", unnamed.as_str()],
        "without the clock of the panel"
    );

    // Going back to work.
    desk.put_in_front(editor);
    popout_linux::remember_work();
    assert_eq!(popout_linux::go_back(), WentBack::Same);
    desk.put_in_front(game);
    let going = std::thread::spawn(popout_linux::go_back);
    let (window, with) = desk.asked("_NET_ACTIVE_WINDOW");
    assert_eq!((window, with[0]), (editor, 2));
    desk.put_in_front(editor);
    assert_eq!(going.join().unwrap(), WentBack::Done);
    desk.put_in_front(game);
    assert_eq!(
        popout_linux::go_back(),
        WentBack::Refused,
        "the window manager did nothing"
    );

    // Putting a window away, only the one that was meant.
    desk.put_in_front(editor);
    assert!(!popout_linux::put_away("steam.exe", false));
    assert!(popout_linux::put_away("code.exe", false));
    let (window, with) = desk.asked("WM_CHANGE_STATE");
    assert_eq!((window, with[0]), (editor, 3), "minimized");

    // Where it is.
    let middle = (i32::from(desk.width) / 2, i32::from(desk.height) / 2);
    assert_eq!(popout_linux::screen_in_front(), Some(middle));
    assert!(!popout_linux::is_busy());
    desk.write_atoms(editor, "_NET_WM_STATE", &["_NET_WM_STATE_FULLSCREEN"]);
    assert!(popout_linux::is_busy(), "a full screen is not interrupted");

    // Shortcuts. Another program has one of them.
    let [(ctrl, _), (alt, _), (p, p_signs), (b, _), (j, j_signs)] =
        [0xffe3, 0xffe9, 0x70, 0x62, 0x6a].map(|sign| desk.key(sign));
    let held = ModMask::CONTROL | ModMask::M1;
    let take = |key| desk.take(held, key).is_ok();
    assert!(take(b));
    let wanted = ['P', 'B'].map(|letter| Shortcut {
        letter,
        shift: false,
    });
    assert_eq!(
        popout_linux::set_shortcuts(&wanted),
        [1],
        "the second one is taken"
    );
    assert!(!take(p), "the first one is ours");
    let shortcut = |what: &str, key: u8| {
        let keys = [ctrl, alt, key];
        desk.press(&keys);
        let is_it = |event: &Told| *event == Told::Shortcut(0);
        if let Err(others) = expect(&events, is_it) {
            let about = desk.about(held, &keys);
            desk.press(&keys);
            let again = expect(&events, is_it);
            panic!("{what}: not told, only {others:?}. Pressed again: {again:?}\n{about}");
        }
        // Pressed again in the same thousandth of a second, it would be a key held down.
        std::thread::sleep(Duration::from_millis(20));
        let more: Vec<Told> = events.try_iter().collect();
        assert!(!more.iter().any(is_it), "{what}: told more than once");
    };
    // The first key of a keyboard makes the X server tell everybody that the keyboard is another one,
    // even with the same letters. The rest of the shortcut comes right behind, and is not lost.
    shortcut("the first keys of this keyboard", p);
    for time in 1..=20 {
        desk.write_key(p, &p_signs);
        shortcut(&format!("the same keyboard again, {time}"), p);
    }
    // And now the letter is on another key.
    let until_free = |key| {
        let until = Instant::now() + PATIENCE;
        while !take(key) {
            assert!(Instant::now() < until, "{key} was not given back");
        }
        desk.give_back(held, key);
    };
    desk.write_key(j, &p_signs);
    desk.write_key(p, &j_signs);
    until_free(p);
    shortcut("the letter on another key", j);
    desk.write_key(p, &p_signs);
    desk.write_key(j, &j_signs);
    until_free(j);
    shortcut("the letter where it was", p);
    assert_eq!(popout_linux::set_shortcuts(&[]), [0; 0]);
    until_free(p);

    // Time away. Somebody has just pressed a key.
    popout_linux::watch_return(true);
    wait_for(&events, "they are here", |event| *event == Told::Returned);
    std::thread::sleep(Duration::from_millis(1500));
    assert!(popout_linux::front().idle_seconds >= 1);
    popout_linux::watch_return(true);
    let nobody = events.recv_timeout(Duration::from_millis(300));
    assert_eq!(nobody, Err(RecvTimeoutError::Timeout));
    desk.move_mouse(40, 40);
    wait_for(&events, "they are back", |event| *event == Told::Returned);
    assert_eq!(popout_linux::front().idle_seconds, 0);

    // Closing, only a window that can be asked to.
    desk.put_in_front(game);
    assert!(!popout_linux::put_away(&unnamed, true));
    desk.put_in_front(editor);
    assert!(popout_linux::put_away("code.exe", true));
    wait_for(&said, "it closes itself", |words| {
        *words == ["closed".to_string(), editor.to_string()]
    });
    desk.write(
        desk.root,
        "_NET_CLIENT_LIST",
        AtomEnum::WINDOW,
        &[game, panel],
    );
    assert_eq!(popout_linux::go_back(), WentBack::Gone);

    // Windows are not see-through any more: the pet would stand in a black box. And then they are.
    for (owner, floats) in [(NONE, false), (manager, true)] {
        desk.see_through(owner);
        wait_for(&events, "whether the pet can float", |event| {
            *event == Told::AbilitiesChanged
        });
        assert_eq!(popout_linux::abilities().floating_pet, floats);
    }

    // Another window manager, one that does not say what is in front.
    desk.write_atoms(desk.root, "_NET_SUPPORTED", &["_NET_CLIENT_LIST"]);
    wait_for(&events, "it can do less now", |event| {
        *event == Told::AbilitiesChanged
    });
    let can = popout_linux::abilities();
    assert!(
        can.sees == Sees::Nothing && !can.put_away && !can.go_back && can.idle,
        "{can:?}"
    );
    let front = popout_linux::front();
    assert!(front.sees == Sees::Nothing && front.app.is_empty() && front.title.is_empty());
}
