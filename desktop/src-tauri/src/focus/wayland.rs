use super::{
    clean_app_id, on_away_setting, open_app_list, publish, set_presence, OwnIds, Presence,
};
use std::{
    collections::HashMap,
    error::Error,
    hash::Hash,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex,
    },
};
use tauri::AppHandle;
use wayland_client::{
    backend::ObjectId,
    event_created_child,
    globals::{registry_queue_init, GlobalList, GlobalListContents},
    protocol::{wl_registry::WlRegistry, wl_seat::WlSeat},
    Connection, Dispatch, Proxy, QueueHandle,
};
use wayland_protocols::ext::idle_notify::v1::client::{
    ext_idle_notification_v1::{self as idle_notification, ExtIdleNotificationV1},
    ext_idle_notifier_v1::ExtIdleNotifierV1,
};
use wayland_protocols_wlr::foreign_toplevel::v1::client::{
    zwlr_foreign_toplevel_handle_v1::{self as handle, ZwlrForeignToplevelHandleV1},
    zwlr_foreign_toplevel_manager_v1::{self as manager, ZwlrForeignToplevelManagerV1},
};

#[derive(Debug, Default)]
struct Toplevel {
    app_id: Option<String>,
    pending_app_id: Option<String>,
    pending_active: Option<bool>,
    activation_order: Option<u64>,
}

/// The windows the compositor reports, keyed by protocol object. Changes arrive in pieces and
/// only take effect at "done", as the protocol requires. Kept free of Wayland types so it can be
/// unit tested.
struct Toplevels<K> {
    windows: HashMap<K, Toplevel>,
    order: u64,
}

impl<K> Default for Toplevels<K> {
    fn default() -> Self {
        Self {
            windows: HashMap::new(),
            order: 0,
        }
    }
}

impl<K: Eq + Hash> Toplevels<K> {
    fn added(&mut self, key: K) {
        self.windows.entry(key).or_default();
    }

    fn app_id(&mut self, key: &K, app_id: String) {
        if let Some(window) = self.windows.get_mut(key) {
            window.pending_app_id = Some(app_id);
        }
    }

    fn state(&mut self, key: &K, activated: bool) {
        if let Some(window) = self.windows.get_mut(key) {
            window.pending_active = Some(activated);
        }
    }

    fn done(&mut self, key: &K) {
        let Some(window) = self.windows.get_mut(key) else {
            return;
        };
        if let Some(id) = window.pending_app_id.take() {
            window.app_id = Some(id);
        }
        match (window.pending_active.take(), window.activation_order) {
            // Several windows can be "activated" at once (one per seat or output), so the most
            // recently activated one wins.
            (Some(true), None) => {
                self.order += 1;
                window.activation_order = Some(self.order);
            }
            (Some(false), _) => window.activation_order = None,
            _ => {}
        }
    }

    fn closed(&mut self, key: &K) {
        self.windows.remove(key);
    }

    /// Applies one event about a window. Returns true when the window is gone.
    fn event(&mut self, key: &K, event: handle::Event) -> bool {
        match event {
            handle::Event::AppId { app_id } => self.app_id(key, app_id),
            handle::Event::State { state } => self.state(key, is_activated(&state)),
            handle::Event::Done => self.done(key),
            handle::Event::Closed => {
                self.closed(key);
                return true;
            }
            // The protocol also sends every window's title. pop_OUT drops it here, unread and
            // unstored, together with the output and parent events it does not need.
            _ => {}
        }
        false
    }

    fn active_app(&self, own: &OwnIds) -> Option<String> {
        let window = self
            .windows
            .values()
            .filter_map(|window| window.activation_order.map(|order| (order, window)))
            .max_by_key(|(order, _)| *order)?
            .1;
        clean_app_id(window.app_id.as_deref()?, own)
    }

    /// The apps that have at least one window, for the picker.
    fn open_apps(&self, own: &OwnIds) -> Vec<String> {
        open_app_list(
            self.windows.values().filter_map(|window| window.app_id.clone()),
            own,
        )
    }
}

/// The state event is an array of native-endian u32 values; look for "activated".
fn is_activated(state: &[u8]) -> bool {
    state
        .as_chunks::<4>()
        .0
        .iter()
        .any(|value| u32::from_ne_bytes(*value) == handle::State::Activated as u32)
}

#[derive(Default)]
struct Monitor {
    toplevels: Toplevels<ObjectId>,
    finished: bool,
    /// Idle changes since the last publish, oldest first.
    idle_events: Vec<bool>,
    /// Bumped each time the away delay changes, so events from a replaced notification are ignored.
    idle_generation: Arc<AtomicU64>,
}

impl Dispatch<WlRegistry, GlobalListContents> for Monitor {
    fn event(
        _: &mut Self,
        _: &WlRegistry,
        _: wayland_client::protocol::wl_registry::Event,
        _: &GlobalListContents,
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
    }
}

impl Dispatch<ZwlrForeignToplevelManagerV1, ()> for Monitor {
    fn event(
        monitor: &mut Self,
        _: &ZwlrForeignToplevelManagerV1,
        event: manager::Event,
        _: &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        match event {
            manager::Event::Toplevel { toplevel } => monitor.toplevels.added(toplevel.id()),
            manager::Event::Finished => monitor.finished = true,
            _ => {}
        }
    }

    event_created_child!(Monitor, ZwlrForeignToplevelManagerV1, [
        manager::EVT_TOPLEVEL_OPCODE => (ZwlrForeignToplevelHandleV1, ())
    ]);
}

impl Dispatch<ZwlrForeignToplevelHandleV1, ()> for Monitor {
    fn event(
        monitor: &mut Self,
        proxy: &ZwlrForeignToplevelHandleV1,
        event: handle::Event,
        _: &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        if monitor.toplevels.event(&proxy.id(), event) {
            proxy.destroy();
        }
    }
}

impl Dispatch<WlSeat, ()> for Monitor {
    fn event(
        _: &mut Self,
        _: &WlSeat,
        _: wayland_client::protocol::wl_seat::Event,
        _: &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
    }
}

impl Dispatch<ExtIdleNotifierV1, ()> for Monitor {
    fn event(
        _: &mut Self,
        _: &ExtIdleNotifierV1,
        _: wayland_protocols::ext::idle_notify::v1::client::ext_idle_notifier_v1::Event,
        _: &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
    }
}

impl Dispatch<ExtIdleNotificationV1, u64> for Monitor {
    fn event(
        monitor: &mut Self,
        _: &ExtIdleNotificationV1,
        event: idle_notification::Event,
        generation: &u64,
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        if *generation != monitor.idle_generation.load(Ordering::SeqCst) {
            return;
        }
        match event {
            idle_notification::Event::Idled => monitor.idle_events.push(true),
            idle_notification::Event::Resumed => monitor.idle_events.push(false),
            _ => {}
        }
    }
}

/// Asks the compositor to say when the seat has had no input for the away delay
/// (ext-idle-notify: Sway, KDE Plasma, Hyprland and others). Returns false when it can't.
fn watch_idle(
    app: &AppHandle,
    conn: &Connection,
    globals: &GlobalList,
    qh: &QueueHandle<Monitor>,
    generation: Arc<AtomicU64>,
) -> bool {
    let Ok(notifier) = globals.bind::<ExtIdleNotifierV1, _, _>(qh, 1..=1, ()) else {
        return false;
    };
    let Ok(seat) = globals.bind::<WlSeat, _, _>(qh, 1..=1, ()) else {
        return false;
    };
    set_presence(app, Presence::IdleDetector(true));
    let current: Mutex<Option<ExtIdleNotificationV1>> = Mutex::new(None);
    let (conn, qh, handle) = (conn.clone(), qh.clone(), app.clone());
    // The delay is fixed per notification, so a new delay means a new notification.
    on_away_setting(app, move |timeout| {
        let mut current = current.lock().unwrap();
        if let Some(old) = current.take() {
            old.destroy();
        }
        let next = generation.fetch_add(1, Ordering::SeqCst) + 1;
        *current = Some(notifier.get_idle_notification(timeout, &seat, &qh, next));
        let _ = conn.flush();
        set_presence(&handle, Presence::Idle(false));
    });
    true
}

pub fn watch(app: &AppHandle, own: &OwnIds) -> Result<(), Box<dyn Error>> {
    let conn = Connection::connect_to_env()?;
    let (globals, mut queue) = registry_queue_init::<Monitor>(&conn)?;
    let qh = queue.handle();
    // GNOME and KDE don't offer the window list; KDE still offers idle detection.
    let manager = globals
        .bind::<ZwlrForeignToplevelManagerV1, _, _>(&qh, 1..=1, ())
        .ok();
    let mut monitor = Monitor {
        finished: manager.is_none(),
        ..Monitor::default()
    };
    let idle_watched = watch_idle(app, &conn, &globals, &qh, monitor.idle_generation.clone());
    if manager.is_none() && !idle_watched {
        return Ok(());
    }
    queue.roundtrip(&mut monitor)?;
    loop {
        let backend = (!monitor.finished).then_some("wayland");
        let active = backend.and_then(|_| monitor.toplevels.active_app(own));
        let open_apps = match backend {
            Some(_) => monitor.toplevels.open_apps(own),
            None => Vec::new(),
        };
        publish(app, backend, active, open_apps);
        for idle in monitor.idle_events.drain(..) {
            set_presence(app, Presence::Idle(idle));
        }
        if monitor.finished && !idle_watched {
            return Ok(());
        }
        queue.blocking_dispatch(&mut monitor)?;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn own() -> OwnIds {
        OwnIds::new("io.github.adnanbkz.popout", Some("pop-out-desktop".into()))
    }

    fn state(values: &[u32]) -> Vec<u8> {
        values.iter().flat_map(|value| value.to_ne_bytes()).collect()
    }

    fn open(toplevels: &mut Toplevels<u32>, key: u32, app_id: &str, active: bool) {
        toplevels.added(key);
        toplevels.app_id(&key, app_id.into());
        toplevels.state(&key, active);
        toplevels.done(&key);
    }

    #[test]
    fn activated_state_is_found_among_other_states() {
        let activated = handle::State::Activated as u32;
        let maximized = handle::State::Maximized as u32;
        assert!(is_activated(&state(&[maximized, activated])));
        assert!(!is_activated(&state(&[maximized])));
        assert!(!is_activated(&[]));
        // A truncated trailing value is ignored instead of panicking.
        let mut odd = state(&[maximized]);
        odd.push(2);
        assert!(!is_activated(&odd));
    }

    #[test]
    fn changes_only_apply_at_done() {
        let mut toplevels = Toplevels::default();
        toplevels.added(1);
        toplevels.app_id(&1, "editor".into());
        toplevels.state(&1, true);
        assert_eq!(toplevels.active_app(&own()), None);
        toplevels.done(&1);
        assert_eq!(toplevels.active_app(&own()), Some("editor".into()));
    }

    #[test]
    fn the_most_recently_activated_window_wins() {
        let mut toplevels = Toplevels::default();
        open(&mut toplevels, 1, "editor", true);
        open(&mut toplevels, 2, "browser", true);
        assert_eq!(toplevels.active_app(&own()), Some("browser".into()));
        toplevels.state(&2, false);
        toplevels.done(&2);
        assert_eq!(toplevels.active_app(&own()), Some("editor".into()));
    }

    #[test]
    fn staying_activated_keeps_the_original_order() {
        let mut toplevels = Toplevels::default();
        open(&mut toplevels, 1, "editor", true);
        open(&mut toplevels, 2, "browser", true);
        // A title change resends "activated" for the editor; it must not jump ahead.
        toplevels.state(&1, true);
        toplevels.done(&1);
        assert_eq!(toplevels.active_app(&own()), Some("browser".into()));
    }

    #[test]
    fn closing_the_active_window_falls_back_to_the_previous_one() {
        let mut toplevels = Toplevels::default();
        open(&mut toplevels, 1, "editor", true);
        open(&mut toplevels, 2, "browser", true);
        toplevels.closed(&2);
        assert_eq!(toplevels.active_app(&own()), Some("editor".into()));
        toplevels.closed(&1);
        assert_eq!(toplevels.active_app(&own()), None);
    }

    #[test]
    fn pop_out_itself_is_not_reported_even_through_xwayland() {
        for name in ["pop-out-desktop", "Pop-out-desktop", "io.github.adnanbkz.popout"] {
            let mut toplevels = Toplevels::default();
            open(&mut toplevels, 1, "editor", true);
            open(&mut toplevels, 2, name, true);
            assert_eq!(toplevels.active_app(&own()), None, "{name}");
        }
    }

    #[test]
    fn windows_without_a_usable_app_id_are_not_reported() {
        let mut toplevels = Toplevels::default();
        toplevels.added(1);
        toplevels.state(&1, true);
        toplevels.done(&1);
        assert_eq!(toplevels.active_app(&own()), None);
        open(&mut toplevels, 2, "bad\u{7}id", true);
        assert_eq!(toplevels.active_app(&own()), None);
    }

    #[test]
    fn window_titles_are_dropped_unread() {
        let mut toplevels = Toplevels::default();
        toplevels.added(1);
        let activated = state(&[handle::State::Activated as u32]);
        let title = "Secret plan.txt".to_owned();
        toplevels.event(&1, handle::Event::AppId { app_id: "editor".into() });
        toplevels.event(&1, handle::Event::Title { title });
        toplevels.event(&1, handle::Event::State { state: activated });
        toplevels.event(&1, handle::Event::Done);
        assert_eq!(toplevels.active_app(&own()), Some("editor".into()));
        // Nothing kept about the window mentions its title.
        assert!(!format!("{:?}", toplevels.windows).contains("Secret"));
        assert!(toplevels.event(&1, handle::Event::Closed));
        assert_eq!(toplevels.active_app(&own()), None);
    }

    #[test]
    fn open_apps_list_every_window_once_even_in_the_background() {
        let mut toplevels = Toplevels::default();
        open(&mut toplevels, 1, "foot", false);
        open(&mut toplevels, 2, "org.mozilla.firefox", true);
        open(&mut toplevels, 3, "foot", false);
        open(&mut toplevels, 4, "pop-out-desktop", false);
        // A window whose app ID hasn't arrived yet is left out until "done" brings one.
        toplevels.added(5);
        assert_eq!(toplevels.open_apps(&own()), ["foot", "org.mozilla.firefox"]);
        toplevels.closed(&1);
        assert_eq!(toplevels.open_apps(&own()), ["foot", "org.mozilla.firefox"]);
        toplevels.closed(&3);
        assert_eq!(toplevels.open_apps(&own()), ["org.mozilla.firefox"]);
    }

    #[test]
    fn events_for_unknown_windows_are_ignored() {
        let mut toplevels: Toplevels<u32> = Toplevels::default();
        toplevels.app_id(&9, "ghost".into());
        toplevels.state(&9, true);
        toplevels.done(&9);
        toplevels.closed(&9);
        assert_eq!(toplevels.active_app(&own()), None);
    }
}
