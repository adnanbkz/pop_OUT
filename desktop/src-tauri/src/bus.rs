//! The local D-Bus session and system buses: keep a single running copy, show desktop
//! notifications, and notice when the screen is locked or the computer wakes from sleep. Nothing
//! here leaves the computer.

use crate::focus::{set_presence, Presence};
use dbus::{
    arg::{prop_cast, PropMap, RefArg, Variant},
    blocking::{
        stdintf::org_freedesktop_dbus::{Properties, RequestNameReply},
        Connection,
    },
    channel::{default_reply, MatchingReceiver, Sender},
    message::MatchRule,
    Path,
};
use std::{collections::HashMap, sync::Mutex, time::Duration};
use tauri::{AppHandle, Emitter, Manager};

/// The app identifier doubles as pop_OUT's name on the session bus.
const NAME: &str = "io.github.adnanbkz.popout";
const PATH: &str = "/io/github/adnanbkz/popout";
const APPLICATION: &str = "org.freedesktop.Application";
const CALL_TIMEOUT: Duration = Duration::from_secs(5);
/// libdbus takes the wait as a C int of milliseconds; this is about 24 days, so in practice the
/// thread sleeps until a message arrives. Nothing wakes up on a timer.
const UNTIL_MESSAGE: Duration = Duration::from_millis(i32::MAX as u64);

pub enum Instance {
    First(Connection),
    AlreadyRunning,
    NoBus,
}

/// Claims pop_OUT's bus name. If another copy already has it, asks that copy to show its
/// window: two copies would run two timers that count each other as a distraction.
pub fn claim() -> Instance {
    let Ok(conn) = Connection::new_session() else {
        return Instance::NoBus;
    };
    match conn.request_name(NAME, false, false, true) {
        Ok(RequestNameReply::PrimaryOwner | RequestNameReply::AlreadyOwner) => {
            Instance::First(conn)
        }
        Ok(RequestNameReply::Exists | RequestNameReply::InQueue) => {
            let platform_data: PropMap = HashMap::new();
            let _: Result<(), _> = conn.with_proxy(NAME, PATH, CALL_TIMEOUT).method_call(
                APPLICATION,
                "Activate",
                (platform_data,),
            );
            Instance::AlreadyRunning
        }
        Err(_) => Instance::NoBus,
    }
}

/// Screen lockers on GNOME, KDE, Xfce, Cinnamon and MATE announce when they cover the screen.
/// Each well-known name matches its interface.
const SCREENSAVERS: [&str; 5] = [
    "org.freedesktop.ScreenSaver",
    "org.gnome.ScreenSaver",
    "org.cinnamon.ScreenSaver",
    "org.mate.ScreenSaver",
    "org.xfce.ScreenSaver",
];

/// Answers "show yourself" from a second launch and listens for screensaver changes.
pub fn serve(conn: Connection, app: AppHandle) {
    std::thread::spawn(move || {
        let shown = app.clone();
        conn.start_receive(
            MatchRule::new_method_call(),
            Box::new(move |call, conn| {
                let activate = call.interface().as_deref() == Some(APPLICATION)
                    && call.member().as_deref() == Some("Activate");
                if activate {
                    if let Some(window) = shown.get_webview_window("main") {
                        let _ = window.unminimize();
                        let _ = window.show();
                        let _ = window.set_focus();
                    }
                    let _ = conn.send(call.method_return());
                } else if let Some(reply) = default_reply(&call) {
                    let _ = conn.send(reply);
                }
                true
            }),
        );
        for name in SCREENSAVERS {
            let app = app.clone();
            let _ = conn.add_match(
                MatchRule::new_signal(name, "ActiveChanged").with_sender(name),
                move |(active,): (bool,), _, _| {
                    set_presence(&app, Presence::ScreenSaver(active));
                    true
                },
            );
        }
        while conn.process(UNTIL_MESSAGE).is_ok() {}
    });
}

const LOGIND: &str = "org.freedesktop.login1";
const LOGIND_PATH: &str = "/org/freedesktop/login1";
const LOGIND_MANAGER: &str = "org.freedesktop.login1.Manager";
const LOGIND_SESSION: &str = "org.freedesktop.login1.Session";

/// logind's signal around a suspend: true just before the computer sleeps, false once it wakes.
fn sleep_signal() -> MatchRule<'static> {
    MatchRule::new_signal(LOGIND_MANAGER, "PrepareForSleep")
        .with_sender(LOGIND)
        .with_path(LOGIND_PATH)
}

/// Reads LockedHint from a logind PropertiesChanged signal, if it is there.
fn locked_hint(interface: &str, changed: &PropMap) -> Option<bool> {
    if interface != LOGIND_SESSION {
        return None;
    }
    prop_cast::<bool>(changed, "LockedHint").copied()
}

/// Finds this user's graphical session. "auto" means the caller's session, or the user's display
/// session for apps started by the user's service manager. Signals carry the real path.
fn own_session(conn: &Connection) -> Result<Path<'static>, dbus::Error> {
    let id: String = conn
        .with_proxy(LOGIND, "/org/freedesktop/login1/session/auto", CALL_TIMEOUT)
        .get(LOGIND_SESSION, "Id")?;
    let (path,): (Path<'static>,) = conn
        .with_proxy(LOGIND, "/org/freedesktop/login1", CALL_TIMEOUT)
        .method_call("org.freedesktop.login1.Manager", "GetSession", (id,))?;
    Ok(path)
}

fn watch_logind(app: &AppHandle) -> Result<(), dbus::Error> {
    let conn = Connection::new_system()?;
    // Tell the window when the computer wakes: its timers don't count time asleep, so the
    // midnight redraw that deletes the day's focus total would otherwise come hours late.
    // Lock detection below works without it.
    let woken = app.clone();
    let _ = conn.add_match(sleep_signal(), move |(sleeping,): (bool,), _, _| {
        if !sleeping {
            let _ = woken.emit("resumed", ());
        }
        true
    });
    let path = own_session(&conn)?;
    let handle = app.clone();
    conn.add_match(
        MatchRule::new_signal("org.freedesktop.DBus.Properties", "PropertiesChanged")
            .with_sender(LOGIND)
            .with_path(path.clone()),
        move |(interface, changed, _): (String, PropMap, Vec<String>), _, _| {
            if let Some(locked) = locked_hint(&interface, &changed) {
                set_presence(&handle, Presence::SessionLocked(locked));
            }
            true
        },
    )?;
    // Read the current value after subscribing, so a change in between is not missed.
    let locked: bool = conn
        .with_proxy(LOGIND, path, CALL_TIMEOUT)
        .get(LOGIND_SESSION, "LockedHint")?;
    set_presence(app, Presence::SessionLocked(locked));
    loop {
        conn.process(UNTIL_MESSAGE)?;
    }
}

/// Watches the screen lock through systemd-logind, which GNOME, KDE and most lockers update, and
/// tells the window when the computer wakes from sleep. Without logind (or outside a session),
/// pop_OUT keeps working without either. The focus timer itself needs no suspend watcher: it runs
/// on a monotonic clock that stops while asleep.
pub fn watch_screen_lock(app: AppHandle) {
    std::thread::spawn(move || {
        let _ = watch_logind(&app);
        set_presence(&app, Presence::SessionLocked(false));
    });
}

const NOTIFICATIONS: &str = "org.freedesktop.Notifications";

struct Notifier {
    conn: Connection,
    markup: bool,
}

/// One connection for all notifications: some servers only let the sender close its own.
static NOTIFIER: Mutex<Option<Notifier>> = Mutex::new(None);

/// Notification servers that support markup read <, > and & as tags; task names are plain text.
fn escape_markup(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

fn with_notifier<T>(
    call: impl FnOnce(&Notifier) -> Result<T, dbus::Error>,
) -> Result<T, dbus::Error> {
    let mut slot = NOTIFIER.lock().unwrap();
    if slot.is_none() {
        let conn = Connection::new_session()?;
        let (capabilities,): (Vec<String>,) = conn
            .with_proxy(NOTIFICATIONS, "/org/freedesktop/Notifications", CALL_TIMEOUT)
            .method_call(NOTIFICATIONS, "GetCapabilities", ())?;
        let markup = capabilities.iter().any(|name| name == "body-markup");
        *slot = Some(Notifier { conn, markup });
    }
    let notifier = slot.as_ref().unwrap();
    let result = call(notifier);
    // Signals the server sends back (such as "closed") are not needed: drop them.
    while notifier.conn.channel().pop_message().is_some() {}
    if result.is_err() {
        // Reconnect next time, in case the notification server restarted.
        *slot = None;
    }
    result
}

/// Shows or updates (when `replaces` is not 0) a desktop notification. Returns its ID.
pub fn notify(title: &str, body: &str, replaces: u32) -> Result<u32, dbus::Error> {
    with_notifier(|notifier| {
        let body = if notifier.markup {
            escape_markup(body)
        } else {
            body.to_owned()
        };
        let mut hints: HashMap<&str, Variant<Box<dyn RefArg>>> = HashMap::new();
        // Lets the desktop show pop_OUT's name and icon and group its notifications.
        hints.insert("desktop-entry", Variant(Box::new("pop_OUT".to_owned())));
        hints.insert("urgency", Variant(Box::new(1u8)));
        let actions: Vec<&str> = Vec::new();
        let (id,): (u32,) = notifier
            .conn
            .with_proxy(NOTIFICATIONS, "/org/freedesktop/Notifications", CALL_TIMEOUT)
            .method_call(
                NOTIFICATIONS,
                "Notify",
                (
                    "pop_OUT",
                    replaces,
                    "pop-out-desktop",
                    title,
                    body,
                    actions,
                    hints,
                    -1i32,
                ),
            )?;
        Ok(id)
    })
}

/// Removes a notification that is no longer true, such as a nudge after you are back at work.
pub fn close(id: u32) -> Result<(), dbus::Error> {
    with_notifier(|notifier| {
        notifier
            .conn
            .with_proxy(NOTIFICATIONS, "/org/freedesktop/Notifications", CALL_TIMEOUT)
            .method_call(NOTIFICATIONS, "CloseNotification", (id,))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn task_names_cannot_inject_markup() {
        assert_eq!(
            escape_markup("Fix <b>bugs</b> & ship"),
            "Fix &lt;b&gt;bugs&lt;/b&gt; &amp; ship"
        );
        assert_eq!(escape_markup("Plain task"), "Plain task");
    }

    #[test]
    fn only_logind_session_lock_changes_count() {
        let mut changed: PropMap = HashMap::new();
        changed.insert("LockedHint".into(), Variant(Box::new(true)));
        assert_eq!(locked_hint(LOGIND_SESSION, &changed), Some(true));
        assert_eq!(locked_hint("org.freedesktop.login1.User", &changed), None);
        changed.insert("LockedHint".into(), Variant(Box::new(false)));
        assert_eq!(locked_hint(LOGIND_SESSION, &changed), Some(false));
        let mut other: PropMap = HashMap::new();
        other.insert("IdleHint".into(), Variant(Box::new(true)));
        assert_eq!(locked_hint(LOGIND_SESSION, &other), None);
    }

    #[test]
    fn only_logind_sleep_signals_count_as_waking() {
        let signal = |path: &'static str, interface: &str, member: &str| {
            dbus::Message::new_signal(path, interface, member)
                .unwrap()
                .append1(false)
        };
        let rule = sleep_signal();
        assert!(rule.matches(&signal(LOGIND_PATH, LOGIND_MANAGER, "PrepareForSleep")));
        assert!(!rule.matches(&signal(LOGIND_PATH, LOGIND_MANAGER, "PrepareForShutdown")));
        assert!(!rule.matches(&signal(LOGIND_PATH, LOGIND_SESSION, "PrepareForSleep")));
        let session = "/org/freedesktop/login1/session/_31";
        assert!(!rule.matches(&signal(session, LOGIND_MANAGER, "PrepareForSleep")));
    }
}
