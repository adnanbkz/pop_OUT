//! GNOME on Wayland, played by this test on a message bus of its own: notifications, time away, the
//! lock, a second copy, the file manager and the end of the session. It takes the names of the
//! desktop's own programs, so it needs a bus where nobody has them:
//!
//!   xvfb-run -a dbus-run-session -- cargo test -p popout-linux -- --ignored
#![cfg(target_os = "linux")]

use dbus::arg::{PropMap, Variant};
use dbus::blocking::stdintf::org_freedesktop_dbus::RequestNameReply;
use dbus::blocking::Connection;
use dbus::channel::Sender as _;
use dbus::message::MessageType;
use dbus::{Message, Path};
use popout_linux::{Event, Front, Notice, Sees};
use std::fmt::Debug;
use std::process::Command;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::time::{Duration, Instant};

const PATIENCE: Duration = Duration::from_secs(5);
const SECOND_COPY: &str = "POP_OUT_TEST_SECOND_COPY";

const NOTIFICATIONS: &str = "org.freedesktop.Notifications";
const IDLE: &str = "org.gnome.Mutter.IdleMonitor";
const SAVER: &str = "org.gnome.ScreenSaver";
const SESSION: &str = "org.gnome.SessionManager";
const FILES: &str = "org.freedesktop.FileManager1";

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

/// What pop_OUT asked the desktop for.
#[derive(Debug, PartialEq)]
enum Asked {
    Notice {
        id: u32,
        replaces: u32,
        title: String,
        text: String,
        actions: Vec<String>,
        /// GNOME knows whose it is, and takes it away when that app leaves the bus.
        goes_with_app: bool,
    },
    Close(u32),
    TellOfTheirReturn,
    Folder(Vec<String>),
    MayEnd(bool),
}

/// Runs the desktop: answers pop_OUT and says what it is told to. Ends with the test.
fn desktop(ready: Sender<()>, tell: Sender<Asked>, orders: Receiver<Message>) {
    let conn = Connection::new_session()
        .expect("there is a message bus: use dbus-run-session, as the first lines say");
    for name in [NOTIFICATIONS, IDLE, SAVER, SESSION, FILES] {
        let got = conn.request_name(name, false, false, true).unwrap();
        assert!(
            got == RequestNameReply::PrimaryOwner,
            "somebody is {name}: use dbus-run-session"
        );
    }
    ready.send(()).unwrap();
    let mut last = 0;
    loop {
        for signal in orders.try_iter() {
            conn.send(signal).unwrap();
        }
        conn.channel()
            .read_write(Some(Duration::from_millis(20)))
            .unwrap();
        while let Some(message) = conn.channel().pop_message() {
            if message.msg_type() != MessageType::MethodCall {
                continue;
            }
            let member = message.member().unwrap().to_string();
            let reply = message.method_return();
            let reply = match member.as_str() {
                "GetCapabilities" => reply.append1(vec!["actions", "body", "body-markup"]),
                "Notify" => {
                    let mut words = message.iter_init();
                    let app: String = words.read().unwrap();
                    let replaces: u32 = words.read().unwrap();
                    let _icon: String = words.read().unwrap();
                    let (title, text) = (words.read().unwrap(), words.read().unwrap());
                    let actions = words.read().unwrap();
                    let hints: PropMap = words.read().unwrap();
                    let goes_with_app = app == "pop_OUT" || hints.contains_key("desktop-entry");
                    last = if replaces == 0 { last + 1 } else { replaces };
                    if replaces == 0 && last == 1 {
                        // As on a desktop where this notification has just started the server: the bus
                        // says that there is one now, and pop_OUT hears it after the answer.
                        let mut started = signal(
                            "/org/freedesktop/DBus",
                            "org.freedesktop.DBus",
                            "NameOwnerChanged",
                        )
                        .append3(
                            NOTIFICATIONS,
                            "",
                            conn.unique_name().to_string(),
                        );
                        started.set_destination(message.sender());
                        conn.send(started).unwrap();
                    }
                    tell.send(Asked::Notice {
                        id: last,
                        replaces,
                        title,
                        text,
                        actions,
                        goes_with_app,
                    })
                    .unwrap();
                    reply.append1(last)
                }
                "CloseNotification" => {
                    tell.send(Asked::Close(message.read1().unwrap())).unwrap();
                    reply
                }
                // "Do not disturb".
                "Get" => reply.append1(Variant(true)),
                "GetIdletime" => reply.append1(42_000u64),
                "AddUserActiveWatch" => {
                    tell.send(Asked::TellOfTheirReturn).unwrap();
                    reply.append1(5u32)
                }
                "RegisterClient" => reply.append1(client()),
                "EndSessionResponse" => {
                    tell.send(Asked::MayEnd(message.read1().unwrap())).unwrap();
                    reply
                }
                "ShowFolders" => {
                    tell.send(Asked::Folder(message.read1().unwrap())).unwrap();
                    reply
                }
                _ => dbus::channel::default_reply(&message).unwrap(),
            };
            conn.send(reply).unwrap();
        }
    }
}

fn client() -> Path<'static> {
    Path::new("/org/gnome/SessionManager/Client1").unwrap()
}

fn signal(path: &str, interface: &str, what: &str) -> Message {
    Message::new_signal(path, interface, what).unwrap()
}

/// Not a test of its own: a second copy of pop_OUT, which the test below starts.
#[test]
#[ignore = "needs a display"]
fn second_copy() {
    if let Ok(started_by) = std::env::var(SECOND_COPY) {
        assert!(
            popout_linux::hand_over(started_by == "desktop"),
            "there is another copy, so this one ends"
        );
    }
}

fn start_second_copy(started_by: &str) {
    start_only("second_copy", &[(SECOND_COPY, started_by)]);
}

/// Not a test of its own either: the program that says why pop_OUT closed.
#[test]
#[ignore = "needs a display"]
fn last_words() {
    if std::env::var_os(popout_linux::LAST_WORDS).is_some() {
        assert_eq!(popout_linux::say_last_words(), Some(true));
    }
}

fn start_only(what: &str, env: &[(&str, &str)]) {
    let ended = Command::new(std::env::current_exe().unwrap())
        .args(["--ignored", "--exact", what])
        .envs(env.iter().copied())
        .status()
        .unwrap();
    assert!(ended.success());
}

#[test]
#[ignore = "needs a display"]
fn a_day_on_gnome() {
    if std::env::var_os(SECOND_COPY).is_some() {
        return;
    }
    let ((tell_ready, ready), (tell, asked), (says, orders)) = (channel(), channel(), channel());
    std::thread::spawn(move || desktop(tell_ready, tell, orders));
    ready.recv_timeout(PATIENCE).expect("the desktop is ready");
    for (name, value) in [
        ("XDG_CURRENT_DESKTOP", "GNOME"),
        ("XDG_SESSION_TYPE", "wayland"),
        ("WAYLAND_DISPLAY", "there-is-none"),
        ("DISPLAY", ":0"),
        ("GDK_BACKEND", "x11"),
    ] {
        std::env::set_var(name, value);
    }
    // What it saves goes to a folder of its own, whatever this computer has. It is not there yet.
    let data = std::env::temp_dir().join(format!("pop_OUT data {}", std::process::id()));
    std::env::set_var("XDG_DATA_HOME", &data);

    assert!(!popout_linux::hand_over(false), "the first copy stays");
    let (tell, events) = channel();
    popout_linux::watch_system(move |event| tell.send(event).unwrap());
    let (tell, fronts) = channel();
    popout_linux::watch_front(move |front| tell.send(front).unwrap());

    // An honest timer: it does not see apps, and the rest works.
    let can = popout_linux::abilities();
    assert!(
        can.sees == Sees::Nothing
            && !can.put_away
            && !can.close_apps
            && !can.go_back
            && !can.hotkeys,
        "{can:?}"
    );
    assert!(
        can.idle && can.floating_pet && can.notices && can.notice_buttons && can.autostart,
        "{can:?}"
    );
    assert_eq!(
        popout_linux::front(),
        Front {
            idle_seconds: 42,
            ..Front::default()
        }
    );
    assert!(popout_linux::is_busy(), "do not disturb");

    // A second copy: one that the user opened, and one that the desktop started by itself.
    start_second_copy("user");
    wait_for(&events, "to show the window", |event| {
        *event == Event::OpenedAgain
    });
    start_second_copy("desktop");
    // And one that is on another bus, or on none: it writes the same files, so it ends too.
    let nowhere = ("DBUS_SESSION_BUS_ADDRESS", "unix:path=/there-is-none");
    start_only("second_copy", &[(SECOND_COPY, "user"), nowhere]);

    // Notifications.
    let notice = |tag: &str| Notice {
        tag: tag.into(),
        title: "Mofle".into(),
        text: "<b>R&D</b>?".into(),
        buttons: vec![("take-back".into(), "Ya vuelvo".into())],
        silent: false,
        seconds: 600,
    };
    let (tell, clicks) = channel();
    let show = |tag: &str| {
        let tell = tell.clone();
        assert!(popout_linux::show_notice(&notice(tag), move |pressed| tell
            .send(pressed.to_string())
            .unwrap()));
    };
    show("nudge");
    let first = wait_for(&asked, "a notification", |asked| {
        matches!(asked, Asked::Notice { .. })
    });
    let actions = ["default", "pop_OUT", "take-back", "Ya vuelvo"]
        .map(String::from)
        .to_vec();
    let text = "&lt;b&gt;R&amp;D&lt;/b&gt;?".to_string();
    assert_eq!(
        first,
        Asked::Notice {
            id: 1,
            replaces: 0,
            title: "Mofle".into(),
            text,
            actions,
            goes_with_app: true
        }
    );
    show("nudge");
    wait_for(&asked, "it takes the place of the first", |asked| {
        matches!(
            asked,
            Asked::Notice {
                id: 1,
                replaces: 1,
                ..
            }
        )
    });
    says.send(
        signal(
            "/org/freedesktop/Notifications",
            NOTIFICATIONS,
            "ActionInvoked",
        )
        .append2(1u32, "take-back"),
    )
    .unwrap();
    assert_eq!(clicks.recv_timeout(PATIENCE).unwrap(), "take-back");
    wait_for(&asked, "it goes once it is answered", |asked| {
        *asked == Asked::Close(1)
    });
    show("news");
    popout_linux::remove_notice("nudge");
    popout_linux::remove_notice("news");
    wait_for(&asked, "it is taken away", |asked| {
        *asked == Asked::Close(2)
    });

    // Somebody is back. GNOME's part that knows it can start again meanwhile, and that one has to be
    // asked too.
    let mutter_is = |before: &str, now: &str| {
        let mut owner = signal(
            "/org/freedesktop/DBus",
            "org.freedesktop.DBus",
            "NameOwnerChanged",
        )
        .append3(IDLE, before, now);
        owner.set_destination(Some("io.github.adnanbkz.popout".into()));
        says.send(owner).unwrap();
    };
    let is_asked = || {
        wait_for(&asked, "to say when they are back", |asked| {
            *asked == Asked::TellOfTheirReturn
        })
    };
    popout_linux::watch_return(true);
    is_asked();
    mutter_is(":1.97", ":1.98");
    is_asked();
    std::thread::sleep(Duration::from_millis(300));
    says.send(signal("/org/gnome/Mutter/IdleMonitor/Core", IDLE, "WatchFired").append1(5u32))
        .unwrap();
    wait_for(&events, "they are back", |event| *event == Event::Returned);

    // And it can come later than pop_OUT, which starts with the session.
    let mutter = |now: &str| {
        mutter_is("", now);
        wait_for(&events, "something else can be done", |event| {
            *event == Event::AbilitiesChanged
        });
    };
    mutter("");
    assert!(!popout_linux::abilities().idle);
    mutter(":1.99");
    assert!(popout_linux::abilities().idle);
    assert_eq!(popout_linux::front().idle_seconds, 42);

    // The lock.
    let locks = |locked: bool| {
        says.send(signal("/org/gnome/ScreenSaver", SAVER, "ActiveChanged").append1(locked))
            .unwrap()
    };
    locks(true);
    wait_for(&fronts, "locked", |front| front.locked);
    locks(false);
    wait_for(&fronts, "open again", |front| !front.locked);
    wait_for(&events, "they are back", |event| *event == Event::Returned);

    // The folder of the data.
    let dir = std::env::temp_dir().join(format!("pop OUT ñ {}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    popout_linux::open_folder(&dir).unwrap();
    let Asked::Folder(shown) = wait_for(&asked, "the folder", |asked| {
        matches!(asked, Asked::Folder(_))
    }) else {
        unreachable!()
    };
    assert!(
        shown.len() == 1
            && shown[0].starts_with("file:///")
            && shown[0].contains("pop%20OUT%20%C3%B1%20"),
        "{shown:?}"
    );
    std::fs::remove_dir(&dir).unwrap();
    assert!(popout_linux::open_folder(&dir).is_err());

    // The end. It does not mind, and it says it is ready only when everything is saved.
    show("nudge");
    says.send(
        signal(
            &client(),
            "org.gnome.SessionManager.ClientPrivate",
            "QueryEndSession",
        )
        .append1(0u32),
    )
    .unwrap();
    wait_for(&asked, "it does not mind", |asked| {
        *asked == Asked::MayEnd(true)
    });
    says.send(
        signal(
            &client(),
            "org.gnome.SessionManager.ClientPrivate",
            "EndSession",
        )
        .append1(0u32),
    )
    .unwrap();
    wait_for(&asked, "it is ready", |asked| *asked == Asked::MayEnd(true));
    assert!(
        events.try_iter().any(|event| event == Event::SessionEnding),
        "it was told to save before that"
    );
    // Why it closed is still there when it has gone.
    assert_eq!(popout_linux::say_last_words(), None, "this is pop_OUT");
    start_only("last_words", &[(popout_linux::LAST_WORDS, "It broke.")]);
    let last = wait_for(&asked, "why it closes", |asked| {
        matches!(asked, Asked::Notice { id: 4, .. })
    });
    assert_eq!(
        last,
        Asked::Notice {
            id: 4,
            replaces: 0,
            title: "pop_OUT".into(),
            text: "It broke.".into(),
            actions: Vec::new(),
            goes_with_app: false
        }
    );
    popout_linux::say_goodbye();
    wait_for(&asked, "its notification goes with it", |asked| {
        *asked == Asked::Close(3)
    });
    assert!(
        !asked.try_iter().any(|asked| asked == Asked::Close(4)),
        "but not the last one"
    );
    let _ = std::fs::remove_dir_all(&data);
}
