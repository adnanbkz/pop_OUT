use super::{
    clean_app_id, on_away_setting, open_app_list, parse_wm_class, publish, set_presence, OwnIds,
    Presence,
};
use std::{env, error::Error, sync::Arc};
use tauri::AppHandle;
use x11rb::{
    connection::{Connection, RequestConnection},
    protocol::{
        sync::{
            self, ChangeAlarmAux, ConnectionExt as _, CreateAlarmAux, Int64, TESTTYPE, VALUETYPE,
        },
        xproto::{Atom, AtomEnum, ChangeWindowAttributesAux, ConnectionExt as _, EventMask},
        Event,
    },
    rust_connection::RustConnection,
};

x11rb::atom_manager! {
    Atoms: AtomsCookie {
        _NET_ACTIVE_WINDOW,
        _NET_CLIENT_LIST,
        _NET_SUPPORTED,
        _NET_WM_PID,
    }
}

fn active_class(conn: &RustConnection, root: u32, atoms: &Atoms, own: &OwnIds) -> Option<String> {
    let reply = conn
        .get_property(
            false,
            root,
            atoms._NET_ACTIVE_WINDOW,
            AtomEnum::WINDOW,
            0,
            1,
        )
        .ok()?
        .reply()
        .ok()?;
    let window = reply.value32()?.next().filter(|id| *id != 0)?;

    let pid = conn
        .get_property(false, window, atoms._NET_WM_PID, AtomEnum::CARDINAL, 0, 1)
        .ok()?
        .reply()
        .ok()?;
    if pid.value32().and_then(|mut values| values.next()) == Some(std::process::id()) {
        return None;
    }

    let class = conn
        .get_property(false, window, AtomEnum::WM_CLASS, AtomEnum::STRING, 0, 64)
        .ok()?
        .reply()
        .ok()?;
    clean_app_id(&parse_wm_class(&class.value)?, own)
}

/// The class of every window the window manager lists, for the picker. All requests go out
/// before the first reply is read, so this takes one round trip however many windows are open.
fn open_classes(conn: &RustConnection, root: u32, atoms: &Atoms, own: &OwnIds) -> Vec<String> {
    let windows: Vec<u32> = conn
        .get_property(false, root, atoms._NET_CLIENT_LIST, AtomEnum::WINDOW, 0, 4096)
        .ok()
        .and_then(|cookie| cookie.reply().ok())
        .and_then(|reply| reply.value32().map(Iterator::collect))
        .unwrap_or_default();
    let cookies: Vec<_> = windows
        .into_iter()
        .filter_map(|window| {
            conn.get_property(false, window, AtomEnum::WM_CLASS, AtomEnum::STRING, 0, 64)
                .ok()
        })
        .collect();
    let classes = cookies
        .into_iter()
        .filter_map(|cookie| cookie.reply().ok())
        .filter_map(|reply| parse_wm_class(&reply.value));
    open_app_list(classes, own)
}

fn to_int64(value: i64) -> Int64 {
    Int64 {
        hi: (value >> 32) as i32,
        lo: value as u32,
    }
}

fn from_int64(value: Int64) -> i64 {
    (i64::from(value.hi) << 32) | i64::from(value.lo)
}

/// The "idle" alarm fires when idle time rises to the delay. The "back" alarm fires when it
/// falls below the delay again, which only happens when input resets the counter to zero.
fn thresholds(timeout_ms: u32) -> (i64, i64) {
    let timeout = i64::from(timeout_ms.max(1));
    (timeout, timeout - 1)
}

/// Two alarms on the X server's IDLETIME counter. The server wakes pop_OUT only when one of
/// them fires, so idle detection costs nothing while you work.
#[derive(Clone, Copy)]
struct IdleAlarms {
    counter: sync::Counter,
    idle: sync::Alarm,
    back: sync::Alarm,
}

impl IdleAlarms {
    fn create(conn: &RustConnection, timeout_ms: u32) -> Result<Option<Self>, Box<dyn Error>> {
        if conn
            .extension_information(sync::X11_EXTENSION_NAME)?
            .is_none()
        {
            return Ok(None);
        }
        conn.sync_initialize(3, 1)?.reply()?;
        let counters = conn.sync_list_system_counters()?.reply()?;
        let Some(counter) = counters
            .counters
            .iter()
            .find(|counter| counter.name == b"IDLETIME")
            .map(|counter| counter.counter)
        else {
            return Ok(None);
        };
        let alarms = Self {
            counter,
            idle: conn.generate_id()?,
            back: conn.generate_id()?,
        };
        let (idle_at, back_at) = thresholds(timeout_ms);
        for (alarm, value, test) in [
            (alarms.idle, idle_at, TESTTYPE::POSITIVE_TRANSITION),
            (alarms.back, back_at, TESTTYPE::NEGATIVE_TRANSITION),
        ] {
            // A transition alarm with delta 0 stays armed after it fires.
            conn.sync_create_alarm(
                alarm,
                &CreateAlarmAux::new()
                    .counter(counter)
                    .value_type(VALUETYPE::ABSOLUTE)
                    .value(to_int64(value))
                    .test_type(test)
                    .delta(to_int64(0))
                    .events(1),
            )?
            .check()?;
        }
        Ok(Some(alarms))
    }

    /// Moves both alarms to a new delay and returns whether the user is idle right now.
    fn rearm(&self, conn: &RustConnection, timeout_ms: u32) -> Result<bool, Box<dyn Error>> {
        let (idle_at, back_at) = thresholds(timeout_ms);
        conn.sync_change_alarm(self.idle, &ChangeAlarmAux::new().value(to_int64(idle_at)))?
            .check()?;
        conn.sync_change_alarm(self.back, &ChangeAlarmAux::new().value(to_int64(back_at)))?
            .check()?;
        let idle_time = conn.sync_query_counter(self.counter)?.reply()?.counter_value;
        Ok(from_int64(idle_time) >= idle_at)
    }
}

pub fn watch(app: &AppHandle, own: &OwnIds) -> Result<(), Box<dyn Error>> {
    // Only a local display: pop_OUT never talks to a remote X server.
    let display = env::var("DISPLAY").unwrap_or_default();
    if !(display.starts_with(':') || display.starts_with("unix:")) {
        return Ok(());
    }

    let (conn, screen) = x11rb::connect(Some(&display))?;
    let conn = Arc::new(conn);
    let root = conn.setup().roots[screen].root;
    let atoms = Atoms::new(&*conn)?.reply()?;
    conn.change_window_attributes(
        root,
        &ChangeWindowAttributesAux::new().event_mask(EventMask::PROPERTY_CHANGE),
    )?
    .check()?;

    // Idle detection is optional: without the SYNC extension pop_OUT simply never looks idle.
    let alarms = IdleAlarms::create(&conn, super::DEFAULT_AWAY_MS).unwrap_or(None);
    if let Some(alarms) = alarms {
        set_presence(app, Presence::IdleDetector(true));
        let (conn, handle) = (conn.clone(), app.clone());
        on_away_setting(app, move |timeout| {
            if let Ok(idle) = alarms.rearm(&conn, timeout) {
                set_presence(&handle, Presence::Idle(idle));
            }
        });
    }

    // The open-app list only changes when windows open or close, so switching apps reuses it.
    let mut open_apps = Vec::new();
    let update =
        |open_apps: &mut Vec<String>, windows_changed: bool| -> Result<(), Box<dyn Error>> {
            let supported = conn
                .get_property(false, root, atoms._NET_SUPPORTED, AtomEnum::ATOM, 0, 1024)?
                .reply()?;
            let available = supported.value32().is_some_and(|mut values| {
                values.any(|atom: Atom| atom == atoms._NET_ACTIVE_WINDOW)
            });
            if !available {
                open_apps.clear();
            } else if windows_changed {
                *open_apps = open_classes(&conn, root, &atoms, own);
            }
            publish(
                app,
                available.then_some("x11"),
                if available {
                    active_class(&conn, root, &atoms, own)
                } else {
                    None
                },
                open_apps.clone(),
            );
            Ok(())
        };

    update(&mut open_apps, true)?;
    loop {
        match conn.wait_for_event()? {
            Event::PropertyNotify(event) if event.atom == atoms._NET_ACTIVE_WINDOW => {
                update(&mut open_apps, false)?
            }
            Event::PropertyNotify(event)
                if event.atom == atoms._NET_CLIENT_LIST || event.atom == atoms._NET_SUPPORTED =>
            {
                update(&mut open_apps, true)?
            }
            Event::SyncAlarmNotify(event) => {
                if let Some(alarms) = alarms {
                    if event.alarm == alarms.idle {
                        set_presence(app, Presence::Idle(true));
                    } else if event.alarm == alarms.back {
                        set_presence(app, Presence::Idle(false));
                    }
                }
            }
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counter_values_round_trip() {
        for value in [0, 1, 299_999, 300_000, i64::from(u32::MAX) + 5, -1] {
            assert_eq!(from_int64(to_int64(value)), value);
        }
    }

    #[test]
    fn alarms_bracket_the_delay() {
        assert_eq!(thresholds(300_000), (300_000, 299_999));
        // A zero delay would make the "back" alarm unreachable.
        assert_eq!(thresholds(0), (1, 0));
    }
}
