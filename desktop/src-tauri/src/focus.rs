use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusSnapshot {
    revision: u64,
    available: bool,
    backend: Option<&'static str>,
    active: Option<String>,
    last_external: Option<String>,
}

impl FocusSnapshot {
    /// Applies one detector reading. Returns false when nothing changed, so no event is sent.
    fn apply(&mut self, backend: Option<&'static str>, active: Option<String>) -> bool {
        if self.backend == backend && self.active == active {
            return false;
        }
        // Remember the last real app so the picker can still offer it after you switch back.
        if active.is_some() {
            self.last_external.clone_from(&active);
        }
        self.revision += 1;
        self.backend = backend;
        self.available = backend.is_some();
        self.active = active;
        true
    }
}

#[derive(Default)]
pub struct FocusState(Mutex<FocusSnapshot>);

#[tauri::command]
pub fn focus_snapshot(state: State<'_, FocusState>) -> FocusSnapshot {
    state.0.lock().unwrap().clone()
}

/// The names pop_OUT's own window can have. Desktops report it differently: the binary name on
/// native Wayland, a capitalized X11 class ("Pop-out-desktop") under XWayland, and possibly the
/// app identifier. pop_OUT must never count itself as a work app or as a distraction.
pub struct OwnIds(Vec<String>);

impl OwnIds {
    pub fn new(identifier: &str, exe_name: Option<String>) -> Self {
        let mut ids = vec![
            env!("CARGO_PKG_NAME").to_lowercase(),
            identifier.to_lowercase(),
            "pop_out".to_owned(),
        ];
        ids.extend(exe_name.map(|name| name.to_lowercase()));
        ids.sort();
        ids.dedup();
        Self(ids)
    }

    fn contains(&self, id: &str) -> bool {
        self.0.iter().any(|own| own.eq_ignore_ascii_case(id))
    }
}

/// Turns a raw app ID or X11 class into the name shown in the picker, or None when it is
/// empty, malformed or pop_OUT itself.
fn clean_app_id(raw: &str, own: &OwnIds) -> Option<String> {
    let id = raw.trim();
    if id.is_empty() || id.chars().any(char::is_control) || own.contains(id) {
        None
    } else {
        Some(id.to_owned())
    }
}

/// WM_CLASS holds two NUL-terminated strings: the instance name, then the application class.
/// pop_OUT uses the class because it stays the same across windows of one app.
fn parse_wm_class(value: &[u8]) -> Option<String> {
    let class = value.split(|byte| *byte == 0).nth(1)?;
    Some(String::from_utf8_lossy(class).into_owned())
}

/// Picks the detector. XDG_SESSION_TYPE wins; without it, a Wayland socket means Wayland.
fn is_wayland_session(session_type: &str, has_wayland_socket: bool) -> bool {
    session_type == "wayland" || (session_type != "x11" && has_wayland_socket)
}

#[cfg(target_os = "linux")]
fn publish(app: &AppHandle, backend: Option<&'static str>, active: Option<String>) {
    let state = app.state::<FocusState>();
    let mut current = state.0.lock().unwrap();
    if !current.apply(backend, active) {
        return;
    }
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

    fn active_class(
        conn: &RustConnection,
        root: u32,
        atoms: &Atoms,
        own: &OwnIds,
    ) -> Option<String> {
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

    pub fn watch(app: &AppHandle, own: &OwnIds) -> Result<(), Box<dyn Error>> {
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
                    active_class(&conn, root, &atoms, own)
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
    {
        let exe_name = std::env::current_exe().ok().and_then(|path| {
            path.file_name()
                .map(|name| name.to_string_lossy().into_owned())
        });
        let own = OwnIds::new(&app.config().identifier, exe_name);
        std::thread::spawn(move || {
            let session = std::env::var("XDG_SESSION_TYPE").unwrap_or_default();
            let socket = std::env::var_os("WAYLAND_DISPLAY").is_some()
                || std::env::var_os("WAYLAND_SOCKET").is_some();
            let _ = if is_wayland_session(&session, socket) {
                wayland::watch(&app, &own)
            } else {
                x11::watch(&app, &own)
            };
            publish(&app, None, None);
        });
    }
    #[cfg(not(target_os = "linux"))]
    let _ = app;
}

#[cfg(test)]
mod tests {
    use super::*;

    fn own() -> OwnIds {
        OwnIds::new("io.github.adnanbkz.popout", Some("pop-out-desktop".into()))
    }

    #[test]
    fn own_window_is_never_an_app_under_any_name() {
        let own = own();
        for name in [
            "pop-out-desktop",
            "Pop-out-desktop",
            "io.github.adnanbkz.popout",
            "pop_OUT",
            "  pop-out-desktop  ",
        ] {
            assert_eq!(clean_app_id(name, &own), None, "{name}");
        }
        assert_eq!(clean_app_id(" editor ", &own), Some("editor".into()));
    }

    #[test]
    fn a_renamed_binary_is_still_recognized() {
        let own = OwnIds::new("io.github.adnanbkz.popout", Some("pop-out.AppImage".into()));
        assert_eq!(clean_app_id("POP-OUT.APPIMAGE", &own), None);
    }

    #[test]
    fn empty_or_control_character_ids_are_ignored() {
        let own = own();
        assert_eq!(clean_app_id("", &own), None);
        assert_eq!(clean_app_id("   ", &own), None);
        assert_eq!(clean_app_id("bad\nname", &own), None);
        assert_eq!(clean_app_id("tab\tname", &own), None);
    }

    #[test]
    fn wm_class_uses_the_application_class() {
        assert_eq!(parse_wm_class(b"code\0Code\0"), Some("Code".into()));
        assert_eq!(parse_wm_class(b"navigator\0firefox\0"), Some("firefox".into()));
        // A class with no instance part, or no class at all.
        assert_eq!(parse_wm_class(b"\0Term\0"), Some("Term".into()));
        assert_eq!(parse_wm_class(b"onlyinstance"), None);
        assert_eq!(parse_wm_class(b""), None);
    }

    #[test]
    fn session_type_picks_the_detector() {
        assert!(is_wayland_session("wayland", false));
        assert!(!is_wayland_session("x11", true));
        assert!(is_wayland_session("", true));
        assert!(is_wayland_session("tty", true));
        assert!(!is_wayland_session("", false));
    }

    #[test]
    fn identical_readings_do_not_send_an_event() {
        let mut snapshot = FocusSnapshot::default();
        assert!(snapshot.apply(Some("wayland"), Some("editor".into())));
        assert_eq!(snapshot.revision, 1);
        assert!(!snapshot.apply(Some("wayland"), Some("editor".into())));
        assert_eq!(snapshot.revision, 1);
    }

    #[test]
    fn last_external_survives_switching_back_to_pop_out() {
        let mut snapshot = FocusSnapshot::default();
        snapshot.apply(Some("x11"), Some("Code".into()));
        snapshot.apply(Some("x11"), None);
        assert!(snapshot.available);
        assert_eq!(snapshot.active, None);
        assert_eq!(snapshot.last_external.as_deref(), Some("Code"));
    }

    #[test]
    fn losing_the_detector_marks_detection_unavailable() {
        let mut snapshot = FocusSnapshot::default();
        snapshot.apply(Some("wayland"), Some("editor".into()));
        assert!(snapshot.apply(None, None));
        assert!(!snapshot.available);
        assert_eq!(snapshot.backend, None);
    }
}
