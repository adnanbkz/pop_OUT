//! The sign-in service of the computer (logind, or elogind without systemd): sleep, shutdown and the
//! lock of the screen. Without it pop_OUT works the same and only misses those.
use crate::hub::Hub;
use crate::state::Lock;
use crate::Event;
use dbus::arg::{prop_cast, OwnedFd, PropMap};
use dbus::blocking::stdintf::org_freedesktop_dbus::Properties;
use dbus::blocking::Connection;
use dbus::message::MatchRule;
use dbus::Path;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const LOGIND: &str = "org.freedesktop.login1";
const MANAGER_PATH: &str = "/org/freedesktop/login1";
const MANAGER: &str = "org.freedesktop.login1.Manager";
const SESSION: &str = "org.freedesktop.login1.Session";
const PATIENCE: Duration = Duration::from_secs(5);
/// libdbus counts the wait in milliseconds in a small number: about 24 days. The thread sleeps
/// until something is said.
pub const UNTIL_SOMETHING: Duration = Duration::from_millis(i32::MAX as u64);

pub fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |since| since.as_millis() as u64)
}

pub fn listen(hub: &'static Hub) {
    let _ = try_to_listen(hub);
}

fn try_to_listen(hub: &'static Hub) -> Result<(), dbus::Error> {
    let conn = Connection::new_system()?;

    // While pop_OUT holds this, the computer waits for it a moment (5 seconds at most, by default)
    // before it sleeps or turns off. Anyone may ask for that; it stops nobody.
    let wait = Arc::new(Mutex::new(ask_to_wait(&conn)));
    let again = wait.clone();
    let _ = conn.add_match(
        told_by_manager("PrepareForSleep"),
        move |(starts,): (bool,), conn, _| {
            if starts {
                hub.tell(Event::Sleep(now()));
                let_go(&again);
            } else {
                hub.tell(Event::Wake(now()));
                *crate::hub::lock(&again) = ask_to_wait(conn);
            }
            true
        },
    );
    let _ = conn.add_match(
        told_by_manager("PrepareForShutdown"),
        move |(starts,): (bool,), conn, _| {
            if starts {
                hub.end_session();
                let_go(&wait);
            } else {
                // Somebody cancelled it.
                *crate::hub::lock(&wait) = ask_to_wait(conn);
            }
            true
        },
    );

    // Not every program is part of a session (one started by a service, say). Then there is no lock
    // to hear of, but sleep still is.
    if let Ok(session) = own_session(&conn) {
        conn.add_match(
            MatchRule::new_signal("org.freedesktop.DBus.Properties", "PropertiesChanged")
                .with_sender(LOGIND)
                .with_path(session.clone()),
            move |(interface, changed, _): (String, PropMap, Vec<String>), _, _| {
                if let Some(locked) = locked_hint(&interface, &changed) {
                    hub.set_locked(Lock::Login, locked);
                }
                true
            },
        )?;
        // Asked after listening, so that a change in between is not missed.
        let locked = conn
            .with_proxy(LOGIND, session, PATIENCE)
            .get(SESSION, "LockedHint");
        if let Ok(locked) = locked {
            hub.set_locked(Lock::Login, locked);
        }
    }
    loop {
        conn.process(UNTIL_SOMETHING)?;
    }
}

fn told_by_manager(what: &'static str) -> MatchRule<'static> {
    MatchRule::new_signal(MANAGER, what)
        .with_sender(LOGIND)
        .with_path(MANAGER_PATH)
}

fn ask_to_wait(conn: &Connection) -> Option<OwnedFd> {
    let words = (
        "sleep:shutdown",
        "pop_OUT",
        "Saving the focus session",
        "delay",
    );
    let (held,): (OwnedFd,) = conn
        .with_proxy(LOGIND, MANAGER_PATH, PATIENCE)
        .method_call(MANAGER, "Inhibit", words)
        .ok()?;
    Some(held)
}

/// Closing it is what says "go on".
fn let_go(wait: &Mutex<Option<OwnedFd>>) {
    crate::hub::lock(wait).take();
}

/// "auto" is the session of who asks or, for a program started by the user's own service manager,
/// the one with the screen. The signals carry its real path, so that is what has to be found.
fn own_session(conn: &Connection) -> Result<Path<'static>, dbus::Error> {
    let id = conn
        .with_proxy(LOGIND, "/org/freedesktop/login1/session/auto", PATIENCE)
        .get::<String>(SESSION, "Id")
        .or_else(|error| std::env::var("XDG_SESSION_ID").map_err(|_| error))?;
    let (path,) = conn
        .with_proxy(LOGIND, MANAGER_PATH, PATIENCE)
        .method_call(MANAGER, "GetSession", (id,))?;
    Ok(path)
}

fn locked_hint(interface: &str, changed: &PropMap) -> Option<bool> {
    let is_session = interface == SESSION;
    is_session.then(|| prop_cast::<bool>(changed, "LockedHint").copied())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use dbus::arg::Variant;

    #[test]
    fn only_the_lock_of_the_session_counts() {
        let mut changed = PropMap::new();
        changed.insert("IdleHint".into(), Variant(Box::new(true)));
        assert_eq!(locked_hint(SESSION, &changed), None);
        changed.insert("LockedHint".into(), Variant(Box::new(true)));
        assert_eq!(locked_hint(SESSION, &changed), Some(true));
        assert_eq!(locked_hint("org.freedesktop.login1.User", &changed), None);
        changed.insert("LockedHint".into(), Variant(Box::new("yes".to_string())));
        assert_eq!(locked_hint(SESSION, &changed), None, "not a yes or no");
    }

    #[test]
    fn sleep_is_only_believed_from_the_manager() {
        let signal = |path: &'static str, interface: &str, what: &str| {
            dbus::Message::new_signal(path, interface, what)
                .unwrap()
                .append1(true)
        };
        let rule = told_by_manager("PrepareForSleep");
        assert!(rule.matches(&signal(MANAGER_PATH, MANAGER, "PrepareForSleep")));
        assert!(!rule.matches(&signal(MANAGER_PATH, MANAGER, "PrepareForShutdown")));
        assert!(!rule.matches(&signal(
            "/org/freedesktop/login1/session/_31",
            MANAGER,
            "PrepareForSleep"
        )));
        assert!(!rule.matches(&signal(MANAGER_PATH, SESSION, "PrepareForSleep")));
    }
}
