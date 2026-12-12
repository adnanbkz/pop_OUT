use super::{clean_app_id, publish, OwnIds};
use std::{collections::HashMap, error::Error, hash::Hash};
use tauri::AppHandle;
use wayland_client::{
    backend::ObjectId,
    event_created_child,
    globals::{registry_queue_init, GlobalListContents},
    protocol::wl_registry::WlRegistry,
    Connection, Dispatch, Proxy, QueueHandle,
};
use wayland_protocols_wlr::foreign_toplevel::v1::client::{
    zwlr_foreign_toplevel_handle_v1::{self as handle, ZwlrForeignToplevelHandleV1},
    zwlr_foreign_toplevel_manager_v1::{self as manager, ZwlrForeignToplevelManagerV1},
};

#[derive(Default)]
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

    fn active_app(&self, own: &OwnIds) -> Option<String> {
        let window = self
            .windows
            .values()
            .filter_map(|window| window.activation_order.map(|order| (order, window)))
            .max_by_key(|(order, _)| *order)?
            .1;
        clean_app_id(window.app_id.as_deref()?, own)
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
        let key = proxy.id();
        match event {
            handle::Event::AppId { app_id } => monitor.toplevels.app_id(&key, app_id),
            handle::Event::State { state } => monitor.toplevels.state(&key, is_activated(&state)),
            handle::Event::Done => monitor.toplevels.done(&key),
            handle::Event::Closed => {
                monitor.toplevels.closed(&key);
                proxy.destroy();
            }
            // The protocol also sends every window's title. pop_OUT drops it here, unread and
            // unstored, together with the output and parent events it does not need.
            _ => {}
        }
    }
}

pub fn watch(app: &AppHandle, own: &OwnIds) -> Result<(), Box<dyn Error>> {
    let conn = Connection::connect_to_env()?;
    let (globals, mut queue) = registry_queue_init::<Monitor>(&conn)?;
    let _manager: ZwlrForeignToplevelManagerV1 = globals.bind(&queue.handle(), 1..=1, ())?;
    let mut monitor = Monitor::default();
    queue.roundtrip(&mut monitor)?;
    while !monitor.finished {
        publish(app, Some("wayland"), monitor.toplevels.active_app(own));
        queue.blocking_dispatch(&mut monitor)?;
    }
    Ok(())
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
    fn events_for_unknown_windows_are_ignored() {
        let mut toplevels: Toplevels<u32> = Toplevels::default();
        toplevels.app_id(&9, "ghost".into());
        toplevels.state(&9, true);
        toplevels.done(&9);
        toplevels.closed(&9);
        assert_eq!(toplevels.active_app(&own()), None);
    }
}
