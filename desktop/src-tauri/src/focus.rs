use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusSnapshot {
    revision: u64,
    available: bool,
    backend: Option<&'static str>,
    active: Option<String>,
    last_external: Option<String>,
}

#[derive(Default)]
pub struct FocusState(Mutex<FocusSnapshot>);

#[tauri::command]
pub fn focus_snapshot(state: State<'_, FocusState>) -> FocusSnapshot {
    state.0.lock().unwrap().clone()
}

#[cfg(target_os = "linux")]
fn publish(app: &AppHandle, backend: Option<&'static str>, active: Option<String>) {
    let state = app.state::<FocusState>();
    let mut current = state.0.lock().unwrap();
    if current.backend == backend && current.active == active {
        return;
    }
    if active.is_some() {
        current.last_external = active.clone();
    }
    current.revision += 1;
    current.backend = backend;
    current.available = backend.is_some();
    current.active = active;
    let snapshot = current.clone();
    drop(current);
    let _ = app.emit("active-app", snapshot);
}

#[cfg(target_os = "linux")]
mod wayland;

#[cfg(target_os = "linux")]
mod x11 {
    use super::*;
    use std::{env, error::Error};
    use x11rb::{
        connection::Connection,
        protocol::{
            xproto::{Atom, AtomEnum, ChangeWindowAttributesAux, ConnectionExt, EventMask},
            Event,
        },
        rust_connection::RustConnection,
    };

    x11rb::atom_manager! {
        Atoms: AtomsCookie {
            _NET_ACTIVE_WINDOW,
            _NET_SUPPORTED,
            _NET_WM_PID,
        }
    }

    fn active_class(conn: &RustConnection, root: u32, atoms: &Atoms) -> Option<String> {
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

        // WM_CLASS contains the instance name followed by the application class.
        let class = conn
            .get_property(false, window, AtomEnum::WM_CLASS, AtomEnum::STRING, 0, 64)
            .ok()?
            .reply()
            .ok()?;
        let value = class.value.split(|byte| *byte == 0).nth(1)?;
        let name = String::from_utf8_lossy(value).trim().to_owned();
        if name.is_empty() || name.chars().any(char::is_control) {
            None
        } else {
            Some(name)
        }
    }

    pub fn watch(app: &AppHandle) -> Result<(), Box<dyn Error>> {
        let display = env::var("DISPLAY").unwrap_or_default();
        if !(display.starts_with(':') || display.starts_with("unix:")) {
            return Ok(());
        }

        let (conn, screen) = x11rb::connect(Some(&display))?;
        let root = conn.setup().roots[screen].root;
        let atoms = Atoms::new(&conn)?.reply()?;
        conn.change_window_attributes(
            root,
            &ChangeWindowAttributesAux::new().event_mask(EventMask::PROPERTY_CHANGE),
        )?
        .check()?;

        let update = || -> Result<(), Box<dyn Error>> {
            let supported = conn
                .get_property(false, root, atoms._NET_SUPPORTED, AtomEnum::ATOM, 0, 1024)?
                .reply()?;
            let available = supported.value32().is_some_and(|mut values| {
                values.any(|atom: Atom| atom == atoms._NET_ACTIVE_WINDOW)
            });
            publish(
                app,
                available.then_some("x11"),
                if available {
                    active_class(&conn, root, &atoms)
                } else {
                    None
                },
            );
            Ok(())
        };

        update()?;
        loop {
            if let Event::PropertyNotify(event) = conn.wait_for_event()? {
                if event.atom == atoms._NET_ACTIVE_WINDOW || event.atom == atoms._NET_SUPPORTED {
                    update()?;
                }
            }
        }
    }
}

pub fn start(app: AppHandle) {
    #[cfg(target_os = "linux")]
    std::thread::spawn(move || {
        let session = std::env::var("XDG_SESSION_TYPE").unwrap_or_default();
        let wayland = session == "wayland"
            || (session != "x11"
                && (std::env::var_os("WAYLAND_DISPLAY").is_some()
                    || std::env::var_os("WAYLAND_SOCKET").is_some()));
        let _ = if wayland {
            wayland::watch(&app)
        } else {
            x11::watch(&app)
        };
        publish(&app, None, None);
    });
    #[cfg(not(target_os = "linux"))]
    let _ = app;
}
