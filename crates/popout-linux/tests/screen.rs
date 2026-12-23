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

/// The first thing told that is what was expected; the others are let go.
fn wait_for<T: Debug>(told: &Receiver<T>, what: &str, is_it: impl Fn(&T) -> bool) -> T {
    let until = Instant::now() + PATIENCE;
    let mut others = Vec::new();
    loop {
        match told.recv_timeout(until.saturating_duration_since(Instant::now())) {
            Ok(it) if is_it(&it) => return it,
            Ok(other) => others.push(other),
            Err(_) => panic!("{what}: not told, only {others:?}"),
        }
    }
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

    fn key(&self, sign: u32) -> u8 {
        let (first, last) = (self.conn.setup().min_keycode, self.conn.setup().max_keycode);
        let keys = self
            .conn
            .get_keyboard_mapping(first, last - first + 1)
            .unwrap()
            .reply()
            .unwrap();
        let at = keys
            .keysyms
            .chunks(keys.keysyms_per_keycode.into())
            .position(|signs| signs[0] == sign);
        first + at.expect("the keyboard has this key") as u8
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
    let [ctrl, alt, p, b] = [0xffe3, 0xffe9, 0x70, 0x62].map(|sign| desk.key(sign));
    let held = ModMask::CONTROL | ModMask::M1;
    let take = |key| {
        let asked = desk.conn.grab_key(
            false,
            desk.root,
            held,
            key,
            GrabMode::ASYNC,
            GrabMode::ASYNC,
        );
        asked.unwrap().check().is_ok()
    };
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
    desk.press(&[ctrl, alt, p]);
    wait_for(&events, "the shortcut", |event| *event == Told::Shortcut(0));
    assert_eq!(popout_linux::set_shortcuts(&[]), [0; 0]);
    let until = Instant::now() + PATIENCE;
    while !take(p) {
        assert!(Instant::now() < until, "it was not given back");
    }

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
